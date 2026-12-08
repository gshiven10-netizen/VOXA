import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { getSocket, socket } from '@/lib/socket';
import { api } from '@/lib/api';
import { createStreamLevelMonitor, playCallCue } from '@/lib/soundCues';
import { createMaskedVoiceStream } from '@/lib/voiceMask';
import { showDesktopPopup } from '@/lib/pushNotifications';
import { useAuth } from '@/hooks/useAuth';
import type { AnonymousPeerSummary, CallSession } from '@/types';

export type CallPhase =
  | 'idle'
  | 'ringing-outgoing'
  | 'ringing-incoming'
  | 'connecting'
  | 'active'
  | 'ended';

export interface ActiveCall {
  session: CallSession;
  phase: CallPhase;
  role: 'caller' | 'receiver';
  peerName: string;
  isDemo: boolean;
  isRandomMatch?: boolean;
  peerSummary?: AnonymousPeerSummary;
  error?: string;
}

export interface InCallMessage {
  id: string;
  sender: 'me' | 'peer';
  text: string;
  at: number;
}

export interface FloatingReaction {
  id: string;
  emoji: string;
  from: 'me' | 'peer';
}

interface StartCallInput {
  hostId: string;
  hostName: string;
  categoryId?: string;
  sessionType?: CallSession['sessionType'];
  bookingId?: string;
  existingSession?: CallSession;
  isRandomMatch?: boolean;
  peerSummary?: AnonymousPeerSummary;
}

interface EndedCallPrompt {
  id: string;
  peerName: string;
  isRandomMatch: boolean;
}

export type StayConnectedState =
  | { status: 'idle' }
  | { status: 'waiting' }
  | { status: 'peer-requested' }
  | { status: 'connected'; peer: { id: string; voxaId: string | null; displayName: string } };

export interface CallQualityMetrics {
  rttMs: number | null;
  jitterMs: number | null;
  packetLossPct: number | null;
  candidateType: string | null;
  rating: 'good' | 'fair' | 'poor';
}

interface CallContextValue {
  call: ActiveCall | null;
  startCall: (input: StartCallInput) => Promise<void>;
  acceptCall: () => Promise<void>;
  declineCall: () => void;
  skipCall: () => Promise<void>;
  endCall: () => void;
  toggleMute: () => void;
  isMuted: boolean;
  peerMuted: boolean;
  audioBlocked: boolean;
  resumeAudio: () => void;
  audioLevels: { local: number; remote: number };
  callQuality: CallQualityMetrics | null;
  lastEndedCall: EndedCallPrompt | null;
  dismissEndedPrompt: () => void;
  stayConnected: StayConnectedState;
  requestStayConnected: () => Promise<void>;
  chatMessages: InCallMessage[];
  sendChatMessage: (text: string) => void;
  reactions: FloatingReaction[];
  sendReaction: (emoji: string) => void;
  voiceMaskEnabled: boolean;
  setVoiceMaskEnabled: (enabled: boolean) => void;
  switchMicrophone: (deviceId?: string) => Promise<void>;
}

const CallContext = createContext<CallContextValue | null>(null);

function buildFallbackIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
  const turnUrl = import.meta.env.VITE_TURN_URL as string | undefined;
  if (turnUrl) {
    servers.push({
      urls: turnUrl.split(',').map((u) => u.trim()).filter(Boolean),
      username: (import.meta.env.VITE_TURN_USERNAME as string | undefined) || undefined,
      credential: (import.meta.env.VITE_TURN_CREDENTIAL as string | undefined) || undefined,
    });
  }
  return servers;
}

const FALLBACK_ICE_SERVERS = buildFallbackIceServers();
const RING_TIMEOUT_MS = 30_000;
const MASK_PREF_KEY = 'voxa_voice_mask';

const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

async function acquireMicrophone(): Promise<MediaStream | null> {
  if (!navigator.mediaDevices?.getUserMedia) return null;
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS, video: false });
  } catch {
    return null;
  }
}

async function probeMicrophone(): Promise<boolean> {
  const stream = await acquireMicrophone();
  if (!stream) return false;
  stream.getTracks().forEach((t) => t.stop());
  return true;
}

export function CallProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [call, setCall] = useState<ActiveCall | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [peerMuted, setPeerMuted] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [audioLevels, setAudioLevels] = useState({ local: 0, remote: 0 });
  const [callQuality, setCallQuality] = useState<CallQualityMetrics | null>(null);
  const [lastEndedCall, setLastEndedCall] = useState<EndedCallPrompt | null>(null);
  const [stayConnected, setStayConnected] = useState<StayConnectedState>({ status: 'idle' });
  const [chatMessages, setChatMessages] = useState<InCallMessage[]>([]);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [voiceMaskEnabled, setVoiceMaskState] = useState<boolean>(() => localStorage.getItem(MASK_PREF_KEY) === 'true');

  const setVoiceMaskEnabled = useCallback((enabled: boolean) => {
    setVoiceMaskState(enabled);
    localStorage.setItem(MASK_PREF_KEY, String(enabled));
  }, []);

  const voiceMaskRef = useRef(voiceMaskEnabled);
  voiceMaskRef.current = voiceMaskEnabled;

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dataChannelRef = useRef<RTCDataChannel | null>(null);
  const creatingPcRef = useRef<{ sessionId: string; promise: Promise<RTCPeerConnection | null> } | null>(null);
  const prewarmedStreamRef = useRef<MediaStream | null>(null);
  const rawStreamRef = useRef<MediaStream | null>(null);
  const maskCleanupRef = useRef<(() => void) | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const earlyCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const negotiatedForRef = useRef<string | null>(null);
  const acceptingForRef = useRef<string | null>(null);
  const endTimerRef = useRef<number | null>(null);
  const isMutedRef = useRef(false);
  isMutedRef.current = isMuted;
  const phaseRef = useRef<ActiveCall | null>(null);
  phaseRef.current = call;
  const lastEndedRef = useRef<EndedCallPrompt | null>(null);
  lastEndedRef.current = lastEndedCall;
  const callQualityRef = useRef<CallQualityMetrics | null>(null);
  callQualityRef.current = callQuality;
  const iceRestartTimerRef = useRef<number | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const localMonitorRef = useRef<{ sample: () => number; stop: () => void } | null>(null);
  const remoteMonitorRef = useRef<{ sample: () => number; stop: () => void } | null>(null);
  const iceServersCacheRef = useRef<{ fetchedAt: number; servers: RTCIceServer[] } | null>(null);

  const getIceServers = useCallback(async (): Promise<RTCIceServer[]> => {
    const cached = iceServersCacheRef.current;
    if (cached && Date.now() - cached.fetchedAt < 30 * 60_000) {
      return cached.servers;
    }
    try {
      const res = await api<{ iceServers: RTCIceServer[] }>('/api/v1/calls/ice-servers');
      if (Array.isArray(res.iceServers) && res.iceServers.length > 0) {
        iceServersCacheRef.current = { fetchedAt: Date.now(), servers: res.iceServers };
        return res.iceServers;
      }
    } catch {
      /* fallback to static STUN/TURN */
    }
    return FALLBACK_ICE_SERVERS;
  }, []);

  const pushReaction = useCallback((emoji: string, from: 'me' | 'peer') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setReactions((prev) => [...prev.slice(-8), { id, emoji, from }]);
    window.setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== id));
    }, 2400);
  }, []);

  const clearEndTimer = useCallback(() => {
    if (endTimerRef.current !== null) {
      window.clearTimeout(endTimerRef.current);
      endTimerRef.current = null;
    }
  }, []);

  const scheduleClearEndedCall = useCallback(
    (delayMs: number) => {
      clearEndTimer();
      endTimerRef.current = window.setTimeout(() => {
        endTimerRef.current = null;
        setCall((c) => (c?.phase === 'ended' ? null : c));
      }, delayMs);
    },
    [clearEndTimer]
  );

  const cleanupMedia = useCallback((resetMuteState = true) => {
    creatingPcRef.current = null;
    acceptingForRef.current = null;
    localMonitorRef.current?.stop();
    localMonitorRef.current = null;
    remoteMonitorRef.current?.stop();
    remoteMonitorRef.current = null;
    maskCleanupRef.current?.();
    maskCleanupRef.current = null;
    try {
      dataChannelRef.current?.close();
    } catch {
      /* ignore */
    }
    dataChannelRef.current = null;
    pcRef.current?.close();
    pcRef.current = null;
    prewarmedStreamRef.current?.getTracks().forEach((t) => t.stop());
    prewarmedStreamRef.current = null;
    rawStreamRef.current?.getTracks().forEach((t) => t.stop());
    rawStreamRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    pendingCandidatesRef.current = [];
    earlyCandidatesRef.current = [];
    negotiatedForRef.current = null;
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
      remoteAudioRef.current.remove();
      remoteAudioRef.current = null;
    }
    if (resetMuteState) {
      setIsMuted(false);
      setPeerMuted(false);
      setChatMessages([]);
      setReactions([]);
    }
    if (iceRestartTimerRef.current !== null) {
      window.clearTimeout(iceRestartTimerRef.current);
      iceRestartTimerRef.current = null;
    }
    if (wakeLockRef.current) {
      void wakeLockRef.current.release().catch(() => undefined);
      wakeLockRef.current = null;
    }
    setAudioBlocked(false);
    setAudioLevels({ local: 0, remote: 0 });
    setCallQuality(null);
  }, []);

  const replaceAudioStream = useCallback(async (deviceId?: string) => {
    const pc = pcRef.current;
    const current = phaseRef.current;
    if (!current || current.phase === 'ended' || current.isDemo || !navigator.mediaDevices?.getUserMedia) return;

    let replacementRaw: MediaStream | null = null;
    try {
      replacementRaw = await navigator.mediaDevices.getUserMedia({
        audio: deviceId ? { ...AUDIO_CONSTRAINTS, deviceId: { exact: deviceId } } : AUDIO_CONSTRAINTS,
        video: false,
      });
    } catch {
      replacementRaw = await acquireMicrophone();
    }
    if (!replacementRaw) return;

    const maskedNext = voiceMaskRef.current ? createMaskedVoiceStream(replacementRaw) : null;
    const nextOutbound = maskedNext ? maskedNext.stream : replacementRaw;
    const nextTrack = nextOutbound.getAudioTracks()[0];
    if (!nextTrack) {
      replacementRaw.getTracks().forEach((t) => t.stop());
      return;
    }

    nextOutbound.getAudioTracks().forEach((t) => (t.enabled = !isMutedRef.current));
    replacementRaw.getAudioTracks().forEach((t) => (t.enabled = !isMutedRef.current));

    if (pc && pc.connectionState !== 'closed') {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'audio' || !s.track);
      if (sender) {
        await sender.replaceTrack(nextTrack).catch(() => undefined);
      }
    }

    localMonitorRef.current?.stop();
    maskCleanupRef.current?.();
    maskCleanupRef.current = maskedNext ? maskedNext.stop : null;
    rawStreamRef.current?.getTracks().forEach((t) => t.stop());
    rawStreamRef.current = replacementRaw;
    localStreamRef.current = nextOutbound;
    localMonitorRef.current = createStreamLevelMonitor(replacementRaw);
    replacementRaw.getAudioTracks().forEach((t) => {
      t.onended = () => void replaceAudioStream();
    });
  }, []);

  const persistTelemetry = useCallback((sessionId: string, metrics: CallQualityMetrics | null) => {
    if (!metrics) return;
    void api(`/api/v1/calls/${sessionId}/telemetry`, { method: 'POST', body: metrics }).catch(() => undefined);
  }, []);

  const teardown = useCallback(
    (customError?: string) => {
      const prev = phaseRef.current;
      const latestQuality = callQualityRef.current;
      cleanupMedia();
      if (prev && prev.phase === 'active') {
        persistTelemetry(prev.session.id, latestQuality);
        playCallCue('ended');
        setStayConnected({ status: 'idle' });
        setLastEndedCall({
          id: prev.session.id,
          peerName: prev.peerName,
          isRandomMatch: !!prev.isRandomMatch,
        });
      }
      setCall((c) => (c ? { ...c, phase: 'ended', ...(customError ? { error: customError } : {}) } : null));
      scheduleClearEndedCall(prev?.phase === 'active' ? 12_000 : 2500);
    },
    [cleanupMedia, persistTelemetry, scheduleClearEndedCall]
  );

  const dismissEndedPrompt = useCallback(() => {
    setLastEndedCall(null);
    setStayConnected({ status: 'idle' });
    clearEndTimer();
    setCall((c) => (c?.phase === 'ended' ? null : c));
  }, [clearEndTimer]);

  const resumeAudio = useCallback(() => {
    const audio = remoteAudioRef.current;
    if (!audio) return;
    void audio
      .play()
      .then(() => setAudioBlocked(false))
      .catch(() => setAudioBlocked(true));
  }, []);

  const attachDataChannel = useCallback(
    (dc: RTCDataChannel) => {
      dataChannelRef.current = dc;
      dc.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as
            | { type: 'chat'; id: string; text: string; at: number }
            | { type: 'reaction'; emoji: string };
          if (parsed.type === 'chat' && parsed.text) {
            setChatMessages((prev) => [
              ...prev.slice(-99),
              { id: parsed.id, sender: 'peer', text: parsed.text, at: parsed.at || Date.now() },
            ]);
          } else if (parsed.type === 'reaction' && parsed.emoji) {
            pushReaction(parsed.emoji, 'peer');
          }
        } catch {
          /* ignore malformed channel payloads */
        }
      };
    },
    [pushReaction]
  );

  const createPeerConnection = useCallback(
    async (sessionId: string, isCaller: boolean): Promise<RTCPeerConnection | null> => {
      const existing = pcRef.current;
      if (existing && existing.connectionState !== 'closed' && existing.signalingState !== 'closed') {
        return existing;
      }
      if (creatingPcRef.current?.sessionId === sessionId) {
        return creatingPcRef.current.promise;
      }

      const promise = (async (): Promise<RTCPeerConnection | null> => {
        const prewarmed = prewarmedStreamRef.current;
        prewarmedStreamRef.current = null;
        cleanupMedia(false);

        let rawStream: MediaStream | null = null;
        if (prewarmed && prewarmed.getAudioTracks().some((t) => t.readyState === 'live')) {
          rawStream = prewarmed;
        } else {
          prewarmed?.getTracks().forEach((t) => t.stop());
          rawStream = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS, video: false });
        }

        const latest = phaseRef.current;
        if (!latest || latest.session.id !== sessionId || latest.phase === 'ended' || latest.isDemo) {
          rawStream.getTracks().forEach((t) => t.stop());
          return null;
        }
        if (pcRef.current && pcRef.current.connectionState !== 'closed') {
          rawStream.getTracks().forEach((t) => t.stop());
          return pcRef.current;
        }

        rawStreamRef.current = rawStream;

        let outboundStream = rawStream;
        if (voiceMaskRef.current) {
          const masked = createMaskedVoiceStream(rawStream);
          outboundStream = masked.stream;
          maskCleanupRef.current = masked.stop;
        }

        outboundStream.getAudioTracks().forEach((t) => {
          t.enabled = !isMutedRef.current;
        });
        rawStream.getAudioTracks().forEach((t) => {
          t.enabled = !isMutedRef.current;
        });
        localStreamRef.current = outboundStream;
        localMonitorRef.current = createStreamLevelMonitor(rawStream);

        const handleEnded = () => {
          void replaceAudioStream();
        };
        rawStream.getAudioTracks().forEach((t) => {
          t.onended = handleEnded;
        });

        const iceServers = await getIceServers();
        const latestAfterIce = phaseRef.current;
        if (!latestAfterIce || latestAfterIce.session.id !== sessionId || latestAfterIce.phase === 'ended') {
          rawStream.getTracks().forEach((t) => t.stop());
          maskCleanupRef.current?.();
          maskCleanupRef.current = null;
          return null;
        }

        const pc = new RTCPeerConnection({ iceServers });
        pcRef.current = pc;

        if (isCaller) {
          const dc = pc.createDataChannel('voxa-chat', { ordered: true });
          attachDataChannel(dc);
        } else {
          pc.ondatachannel = (ev) => {
            attachDataChannel(ev.channel);
          };
        }

        outboundStream.getTracks().forEach((track) => pc.addTrack(track, outboundStream));

        const audio = document.createElement('audio');
        audio.autoplay = true;
        audio.muted = false;
        audio.volume = 1;
        audio.setAttribute('playsinline', '');
        audio.style.display = 'none';
        document.body.appendChild(audio);
        remoteAudioRef.current = audio;

        pc.ontrack = (event) => {
          const remoteStream = event.streams[0] ?? new MediaStream([event.track]);
          if (audio.srcObject !== remoteStream) {
            audio.srcObject = remoteStream;
            remoteMonitorRef.current?.stop();
            remoteMonitorRef.current = createStreamLevelMonitor(remoteStream);
          }
          void audio
            .play()
            .then(() => setAudioBlocked(false))
            .catch(() => setAudioBlocked(true));
        };

        pc.onicecandidate = (event) => {
          if (event.candidate) {
            socket.emit('call:ice-candidate', { callSessionId: sessionId, candidate: event.candidate.toJSON() });
          }
        };

        let activeNotified = false;
        const markConnected = () => {
          if (phaseRef.current?.session.id !== sessionId || phaseRef.current?.phase === 'ended') return;
          if (!wakeLockRef.current && 'wakeLock' in navigator) {
            void navigator.wakeLock
              .request('screen')
              .then((sentinel) => {
                wakeLockRef.current = sentinel;
              })
              .catch(() => undefined);
          }
          setCall((c) => {
            if (!c || c.session.id !== sessionId || c.phase === 'ended') return c;
            if (c.phase !== 'active') playCallCue('connected');
            return c.phase !== 'active' ? { ...c, phase: 'active' } : c;
          });
          if (!activeNotified) {
            activeNotified = true;
            socket.emit('call:active', { callSessionId: sessionId });
          }
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'failed') {
            setCall((c) => (c && c.session.id === sessionId ? { ...c, error: 'Connection failed. Check your network and try again.' } : c));
          } else if (pc.connectionState === 'connected') {
            markConnected();
          }
        };

        pc.oniceconnectionstatechange = () => {
          if (pc.iceConnectionState === 'failed') {
            setCall((c) => (c && c.session.id === sessionId ? { ...c, error: 'Connection failed. Check your network and try again.' } : c));
          } else if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
            if (iceRestartTimerRef.current !== null) {
              window.clearTimeout(iceRestartTimerRef.current);
              iceRestartTimerRef.current = null;
            }
            markConnected();
          } else if (pc.iceConnectionState === 'disconnected' && phaseRef.current?.role === 'caller') {
            if (iceRestartTimerRef.current === null) {
              iceRestartTimerRef.current = window.setTimeout(() => {
                iceRestartTimerRef.current = null;
                if (pc.iceConnectionState !== 'disconnected' || pc.signalingState !== 'stable') return;
                void (async () => {
                  try {
                    pc.restartIce();
                    const offer = await pc.createOffer({ iceRestart: true });
                    await pc.setLocalDescription(offer);
                    const sdp = pc.localDescription?.sdp ?? offer.sdp;
                    if (sdp) {
                      socket.emit('call:offer', { callSessionId: sessionId, sdp, renegotiate: true });
                    }
                  } catch {
                    /* ignore */
                  }
                })();
              }, 1500);
            }
          }
        };

        return pc;
      })();

      creatingPcRef.current = { sessionId, promise };
      try {
        return await promise;
      } finally {
        if (creatingPcRef.current?.promise === promise) {
          creatingPcRef.current = null;
        }
      }
    },
    [attachDataChannel, cleanupMedia, getIceServers]
  );

  const startCall = useCallback(
    async (input: StartCallInput) => {
      if (phaseRef.current && phaseRef.current.phase !== 'ended') return;
      clearEndTimer();
      setLastEndedCall(null);
      setStayConnected({ status: 'idle' });
      cleanupMedia();

      const hasMic = await probeMicrophone();

      const session =
        input.existingSession ??
        (await api<CallSession>('/api/v1/calls/initiate', {
          method: 'POST',
          body: {
            hostId: input.hostId,
            categoryId: input.categoryId,
            sessionType: input.sessionType ?? 'PEER_SUPPORT',
            bookingId: input.bookingId,
          },
        }));

      setCall({
        session,
        phase: 'ringing-outgoing',
        role: 'caller',
        peerName: input.hostName,
        isDemo: !hasMic,
        isRandomMatch: input.isRandomMatch,
        peerSummary: input.peerSummary,
        error: hasMic ? undefined : 'Microphone unavailable — running a simulated demo call.',
      });
    },
    [clearEndTimer, cleanupMedia]
  );

  const acceptCall = useCallback(async () => {
    const current = phaseRef.current;
    if (!current || current.phase !== 'ringing-incoming') return;
    if (acceptingForRef.current === current.session.id) return;
    acceptingForRef.current = current.session.id;

    try {
      const stream = await acquireMicrophone();
      const latest = phaseRef.current;
      if (!latest || latest.session.id !== current.session.id || latest.phase === 'ended') {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }

      const hasMic = !!stream;
      prewarmedStreamRef.current?.getTracks().forEach((t) => t.stop());
      prewarmedStreamRef.current = stream;

      setCall((c) =>
        c && c.session.id === current.session.id
          ? {
              ...c,
              phase: 'connecting',
              isDemo: !hasMic,
              error: hasMic ? c.error : 'Microphone unavailable — running a simulated demo call.',
            }
          : c
      );

      socket.emit('call:accept', { callSessionId: current.session.id });

      if (!hasMic) {
        socket.emit('call:demo-mode', { callSessionId: current.session.id });
      }
    } finally {
      if (acceptingForRef.current === current.session.id) {
        acceptingForRef.current = null;
      }
    }
  }, []);

  const declineCall = useCallback(() => {
    const current = phaseRef.current;
    if (!current) return;
    clearEndTimer();
    socket.emit('call:decline', { callSessionId: current.session.id });
    cleanupMedia();
    setCall(null);
  }, [cleanupMedia, clearEndTimer]);

  const skipCall = useCallback(async () => {
    const current = phaseRef.current;
    if (!current) return;
    clearEndTimer();
    const skippedPeerId = current.role === 'caller' ? current.session.hostId : current.session.memberId;
    socket.emit('call:skip', { callSessionId: current.session.id });
    cleanupMedia();
    setCall(null);

    try {
      const result = await api<{
        status: 'MATCHED' | 'WAITING';
        isRandomMatch?: boolean;
        matchRequest: { id: string };
        peerSummary?: AnonymousPeerSummary;
        callSession?: CallSession & { host: { id: string; displayName: string } };
      }>('/api/v1/matching/request', {
        method: 'POST',
        body: {
          mode: 'RANDOM_PEER',
          preferredLanguage: current.peerSummary?.language ?? 'Any',
          excludeUserId: skippedPeerId,
        },
      });

      if (result.status === 'MATCHED' && result.callSession) {
        await startCall({
          hostId: result.callSession.host.id,
          hostName: result.peerSummary?.alias ?? result.callSession.host.displayName,
          sessionType: 'COMMUNITY_VOICE',
          existingSession: result.callSession,
          isRandomMatch: true,
          peerSummary: result.peerSummary,
        });
      } else {
        window.dispatchEvent(
          new CustomEvent('voxa:random-waiting', { detail: { requestId: result.matchRequest.id } })
        );
      }
    } catch {
      /* ignore */
    }
  }, [cleanupMedia, clearEndTimer, startCall]);

  const endCall = useCallback(() => {
    const current = phaseRef.current;
    if (!current) return;
    const wasActive = current.phase === 'active';
    const latestQuality = callQualityRef.current;
    socket.emit('call:end', { callSessionId: current.session.id });
    cleanupMedia();
    if (wasActive) {
      persistTelemetry(current.session.id, latestQuality);
      playCallCue('ended');
      setStayConnected({ status: 'idle' });
      setLastEndedCall({
        id: current.session.id,
        peerName: current.peerName,
        isRandomMatch: !!current.isRandomMatch,
      });
    }
    setCall((c) => (c ? { ...c, phase: 'ended' } : c));
    scheduleClearEndedCall(wasActive ? 12_000 : 2000);
  }, [cleanupMedia, persistTelemetry, scheduleClearEndedCall]);

  const requestStayConnected = useCallback(async () => {
    const targetId = lastEndedRef.current?.id;
    if (!targetId) return;
    clearEndTimer();
    try {
      const res = await api<{
        status: 'WAITING_FOR_PEER' | 'CONNECTED';
        peer?: { id: string; voxaId: string | null; displayName: string };
      }>(`/api/v1/calls/${targetId}/stay-connected`, { method: 'POST' });

      if (res.status === 'CONNECTED' && res.peer) {
        setStayConnected({ status: 'connected', peer: res.peer });
      } else {
        setStayConnected({ status: 'waiting' });
      }
    } catch {
      /* ignore */
    }
  }, [clearEndTimer]);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMutedRef.current;
    rawStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !nextMuted));
    localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !nextMuted));
    setIsMuted(nextMuted);
    socket.emit('call:mute-state', { callSessionId: phaseRef.current?.session.id, isMuted: nextMuted });
  }, []);

  const switchMicrophone = useCallback(
    async (deviceId?: string) => {
      await replaceAudioStream(deviceId);
    },
    [replaceAudioStream]
  );

  const sendChatMessage = useCallback((rawText: string) => {
    const current = phaseRef.current;
    const text = rawText.trim().slice(0, 500);
    if (!current || !text) return;

    const msg = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text, at: Date.now() };
    setChatMessages((prev) => [...prev.slice(-99), { ...msg, sender: 'me' }]);

    const dc = dataChannelRef.current;
    if (dc && dc.readyState === 'open') {
      try {
        dc.send(JSON.stringify({ type: 'chat', ...msg }));
        return;
      } catch {
        /* fallback to socket */
      }
    }
    socket.emit('call:chat', { callSessionId: current.session.id, ...msg });
  }, []);

  const sendReaction = useCallback(
    (emoji: string) => {
      const current = phaseRef.current;
      if (!current || !emoji) return;
      pushReaction(emoji, 'me');

      const dc = dataChannelRef.current;
      if (dc && dc.readyState === 'open') {
        try {
          dc.send(JSON.stringify({ type: 'reaction', emoji }));
          return;
        } catch {
          /* fallback to socket */
        }
      }
      socket.emit('call:reaction', { callSessionId: current.session.id, emoji });
    },
    [pushReaction]
  );

  // ---------- Signaling listeners ----------
  useEffect(() => {
    if (!user) return;

    const onIncoming = (payload: unknown) => {
      const data = payload as {
        session: CallSession;
        fromName: string;
        isRandomMatch?: boolean;
        peerSummary?: AnonymousPeerSummary;
      };
      if (phaseRef.current && !['idle', 'ended'].includes(phaseRef.current.phase)) return;
      clearEndTimer();
      setLastEndedCall(null);
      setStayConnected({ status: 'idle' });
      cleanupMedia();
      playCallCue('incoming');
      if (typeof document !== 'undefined' && document.hidden) {
        showDesktopPopup(
          'Incoming VOXA Voice Call',
          `${data.fromName} is calling you right now.`,
          '/dashboard',
          `call-${data.session.id}`,
        );
      }
      setCall({
        session: data.session,
        phase: 'ringing-incoming',
        role: 'receiver',
        peerName: data.fromName,
        isDemo: false,
        isRandomMatch: data.isRandomMatch,
        peerSummary: data.peerSummary,
      });
    };

    const onAccepted = async (payload: unknown) => {
      const data = (payload as { callSessionId?: string } | undefined) ?? {};
      const current = phaseRef.current;
      if (!current || current.role !== 'caller' || current.phase === 'ended') return;
      if (data.callSessionId && current.session.id !== data.callSessionId) return;

      setCall((c) => (c && c.session.id === current.session.id ? { ...c, phase: 'connecting' } : c));

      if (current.isDemo) {
        socket.emit('call:demo-mode', { callSessionId: current.session.id });
        return;
      }
      if (negotiatedForRef.current === current.session.id) return;

      try {
        const pc = await createPeerConnection(current.session.id, true);
        const latest = phaseRef.current;
        if (!pc || !latest || latest.session.id !== current.session.id || latest.isDemo || latest.phase === 'ended') {
          return;
        }
        if (pc.signalingState !== 'stable') return;

        negotiatedForRef.current = current.session.id;
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        const sdp = pc.localDescription?.sdp ?? offer.sdp;
        if (!sdp) throw new Error('Failed to generate SDP offer');
        socket.emit('call:offer', { callSessionId: current.session.id, sdp });
      } catch {
        if (!localStreamRef.current) {
          cleanupMedia();
          setCall((c) =>
            c && c.session.id === current.session.id
              ? { ...c, isDemo: true, error: 'Could not access microphone — running a simulated demo call.' }
              : c
          );
          socket.emit('call:demo-mode', { callSessionId: current.session.id });
        } else {
          setCall((c) => (c && c.session.id === current.session.id ? { ...c, error: 'Could not establish the audio connection.' } : c));
        }
      }
    };

    const onDemoMode = (payload: unknown) => {
      const data = payload as { callSessionId: string };
      const current = phaseRef.current;
      if (!current || current.session.id !== data.callSessionId) return;
      cleanupMedia();
      setCall((c) =>
        c && c.session.id === data.callSessionId
          ? {
              ...c,
              isDemo: true,
              error:
                c.error ??
                'One side could not access a microphone — running a simulated demo call with no live audio.',
            }
          : c
      );
    };

    const onOffer = async (payload: unknown) => {
      const data = payload as { callSessionId: string; sdp: string; renegotiate?: boolean };
      const current = phaseRef.current;
      if (!current || current.session.id !== data.callSessionId || current.phase === 'ended') return;
      if (current.isDemo) {
        socket.emit('call:demo-mode', { callSessionId: current.session.id });
        return;
      }
      if (!data.renegotiate && negotiatedForRef.current === current.session.id) return;

      try {
        const pc = await createPeerConnection(current.session.id, false);
        const latest = phaseRef.current;
        if (!pc || !latest || latest.session.id !== current.session.id || latest.isDemo || latest.phase === 'ended') {
          return;
        }
        if (pc.signalingState !== 'stable') return;
        await pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
        negotiatedForRef.current = current.session.id;

        for (const cand of earlyCandidatesRef.current.splice(0)) {
          await pc.addIceCandidate(cand).catch(() => undefined);
        }
        for (const cand of pendingCandidatesRef.current.splice(0)) {
          await pc.addIceCandidate(cand).catch(() => undefined);
        }

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        const sdp = pc.localDescription?.sdp ?? answer.sdp;
        if (!sdp) throw new Error('Failed to generate SDP answer');
        socket.emit('call:answer', { callSessionId: current.session.id, sdp });
      } catch {
        if (!localStreamRef.current) {
          cleanupMedia();
          setCall((c) =>
            c && c.session.id === current.session.id
              ? { ...c, isDemo: true, error: 'Could not access microphone — running a simulated demo call.' }
              : c
          );
          socket.emit('call:demo-mode', { callSessionId: current.session.id });
        } else {
          setCall((c) => (c && c.session.id === current.session.id ? { ...c, error: 'Could not establish the audio connection.' } : c));
        }
      }
    };

    const onAnswer = async (payload: unknown) => {
      const data = payload as { callSessionId: string; sdp: string };
      const current = phaseRef.current;
      if (!current || current.session.id !== data.callSessionId || current.phase === 'ended') return;
      const pc = pcRef.current;
      if (!pc || current.isDemo) return;
      if (pc.signalingState !== 'have-local-offer') return;
      try {
        await pc.setRemoteDescription({ type: 'answer', sdp: data.sdp });
        for (const cand of pendingCandidatesRef.current.splice(0)) {
          await pc.addIceCandidate(cand).catch(() => undefined);
        }
      } catch {
        setCall((c) => (c ? { ...c, error: 'Could not establish the audio connection.' } : c));
      }
    };

    const onIce = (payload: unknown) => {
      const data = payload as { callSessionId: string; candidate: RTCIceCandidateInit };
      const current = phaseRef.current;
      if (!current || current.session.id !== data.callSessionId || current.isDemo || current.phase === 'ended') return;
      const pc = pcRef.current;
      if (!pc) {
        earlyCandidatesRef.current.push(data.candidate);
        return;
      }
      if (pc.remoteDescription) {
        void pc.addIceCandidate(data.candidate).catch(() => undefined);
      } else {
        pendingCandidatesRef.current.push(data.candidate);
      }
    };

    const onPeerActive = () => {
      const current = phaseRef.current;
      if (!current) return;
      const wasConnecting = current.phase === 'connecting' || current.phase === 'ringing-outgoing';
      if (wasConnecting) {
        playCallCue('connected');
        setCall((c) => (c ? { ...c, phase: 'active' } : c));
        socket.emit('call:active', { callSessionId: current.session.id });
      }
    };

    const onPeerMute = (payload: unknown) => {
      const data = payload as { isMuted: boolean };
      setPeerMuted(data.isMuted);
    };

    const onEnded = (payload: unknown) => {
      const data = (payload as { reason?: string } | undefined) ?? {};
      if (data.reason === 'timeout') {
        teardown('No answer — call timed out.');
      } else if (data.reason === 'disconnected') {
        teardown('The other person disconnected.');
      } else {
        teardown();
      }
    };

    const onDeclined = (payload: unknown) => {
      const data = (payload as { skipped?: boolean } | undefined) ?? {};
      const current = phaseRef.current;
      if (!current) return;
      const wasRandom = !!current.isRandomMatch;
      const peerId = current.role === 'caller' ? current.session.hostId : current.session.memberId;
      cleanupMedia();
      setCall((c) =>
        c
          ? {
              ...c,
              phase: 'ended',
              error: data.skipped ? `${c.peerName} skipped to another match.` : `${c.peerName} declined the call.`,
            }
          : c
      );
      scheduleClearEndedCall(2500);
      if (wasRandom && data.skipped) {
        window.dispatchEvent(new CustomEvent('voxa:peer-skipped', { detail: { excludeUserId: peerId } }));
      }
    };

    const onStayPending = (payload: unknown) => {
      const data = payload as { callSessionId: string };
      if (lastEndedRef.current?.id === data.callSessionId) {
        setStayConnected((prev) => (prev.status === 'idle' ? { status: 'peer-requested' } : prev));
      }
    };

    const onStayMatched = (payload: unknown) => {
      const data = payload as {
        callSessionId: string;
        peer: { id: string; voxaId: string | null; displayName: string };
      };
      if (lastEndedRef.current?.id === data.callSessionId) {
        setStayConnected({ status: 'connected', peer: data.peer });
      }
    };

    const onSocketChat = (payload: unknown) => {
      const data = payload as { callSessionId: string; id: string; text: string; at: number };
      if (phaseRef.current?.session.id !== data.callSessionId || !data.text) return;
      setChatMessages((prev) => [...prev.slice(-99), { id: data.id, sender: 'peer', text: data.text, at: data.at }]);
    };

    const onSocketReaction = (payload: unknown) => {
      const data = payload as { callSessionId: string; emoji: string };
      if (phaseRef.current?.session.id !== data.callSessionId || !data.emoji) return;
      pushReaction(data.emoji, 'peer');
    };

    socket.on('call:incoming', onIncoming as never);
    socket.on('call:accepted', onAccepted as never);
    socket.on('call:demo-mode', onDemoMode as never);
    socket.on('call:offer', onOffer as never);
    socket.on('call:answer', onAnswer as never);
    socket.on('call:ice-candidate', onIce as never);
    socket.on('call:peer-active', onPeerActive as never);
    socket.on('call:peer-mute-state', onPeerMute as never);
    socket.on('call:ended', onEnded as never);
    socket.on('call:declined', onDeclined as never);
    socket.on('call:stay-connected-pending', onStayPending as never);
    socket.on('call:stay-connected-matched', onStayMatched as never);
    socket.on('call:chat', onSocketChat as never);
    socket.on('call:reaction', onSocketReaction as never);

    const onSyntheticIncoming = (event: Event) => {
      const detail = (event as CustomEvent<{ session: CallSession; fromName: string }>).detail;
      if (!detail?.session) return;
      if (phaseRef.current && !['idle', 'ended'].includes(phaseRef.current.phase)) return;
      clearEndTimer();
      cleanupMedia();
      setCall({
        session: detail.session,
        phase: 'ringing-incoming',
        role: 'receiver',
        peerName: detail.fromName,
        isDemo: false,
      });
    };
    window.addEventListener('voxa:incoming-call', onSyntheticIncoming);

    return () => {
      socket.off('call:incoming', onIncoming as never);
      socket.off('call:accepted', onAccepted as never);
      socket.off('call:demo-mode', onDemoMode as never);
      socket.off('call:offer', onOffer as never);
      socket.off('call:answer', onAnswer as never);
      socket.off('call:ice-candidate', onIce as never);
      socket.off('call:peer-active', onPeerActive as never);
      socket.off('call:peer-mute-state', onPeerMute as never);
      socket.off('call:ended', onEnded as never);
      socket.off('call:declined', onDeclined as never);
      socket.off('call:stay-connected-pending', onStayPending as never);
      socket.off('call:stay-connected-matched', onStayMatched as never);
      socket.off('call:chat', onSocketChat as never);
      socket.off('call:reaction', onSocketReaction as never);
      window.removeEventListener('voxa:incoming-call', onSyntheticIncoming);
    };
  }, [user, createPeerConnection, teardown, cleanupMedia, clearEndTimer, scheduleClearEndedCall, pushReaction]);

  // 30-second ring timeout for unanswered calls.
  useEffect(() => {
    if (!call || (call.phase !== 'ringing-outgoing' && call.phase !== 'ringing-incoming')) return;
    const sessionId = call.session.id;
    const wasRandom = !!call.isRandomMatch;
    const peerId = call.role === 'caller' ? call.session.hostId : call.session.memberId;

    const timer = window.setTimeout(() => {
      if (phaseRef.current?.session.id !== sessionId) return;
      socket.emit('call:timeout', { callSessionId: sessionId });
      cleanupMedia();
      setCall((c) => (c?.session.id === sessionId ? { ...c, phase: 'ended', error: 'No answer — call timed out.' } : c));
      scheduleClearEndedCall(2500);
      if (wasRandom) {
        window.dispatchEvent(new CustomEvent('voxa:peer-skipped', { detail: { excludeUserId: peerId } }));
      }
    }, RING_TIMEOUT_MS);

    return () => window.clearTimeout(timer);
  }, [call?.session.id, call?.phase, call?.isRandomMatch, call?.role, cleanupMedia, scheduleClearEndedCall]);

  // Sample real-time local & remote audio levels + WebRTC getStats() quality during an active call.
  useEffect(() => {
    if (call?.phase !== 'active') return;
    const levelTimer = window.setInterval(() => {
      const local = isMutedRef.current ? 0 : (localMonitorRef.current?.sample() ?? 0);
      const remote = remoteMonitorRef.current?.sample() ?? 0;
      setAudioLevels({ local, remote });
    }, 90);

    const sampleStats = async () => {
      const pc = pcRef.current;
      if (!pc || pc.connectionState !== 'connected') return;
      try {
        const stats = await pc.getStats();
        let rttMs: number | null = null;
        let jitterMs: number | null = null;
        let packetLossPct: number | null = null;
        let selectedLocalCandId: string | null = null;
        const localCandTypes = new Map<string, string>();

        stats.forEach((report) => {
          if (report.type === 'local-candidate') {
            const r = report as unknown as { id: string; candidateType?: string };
            if (r.candidateType) localCandTypes.set(r.id, r.candidateType);
          } else if (report.type === 'candidate-pair') {
            const r = report as unknown as {
              nominated?: boolean;
              state?: string;
              currentRoundTripTime?: number;
              localCandidateId?: string;
            };
            if (r.nominated || r.state === 'succeeded') {
              if (typeof r.currentRoundTripTime === 'number') {
                rttMs = Math.round(r.currentRoundTripTime * 1000);
              }
              if (r.localCandidateId) selectedLocalCandId = r.localCandidateId;
            }
          } else if (report.type === 'inbound-rtp') {
            const r = report as unknown as {
              kind?: string;
              jitter?: number;
              packetsLost?: number;
              packetsReceived?: number;
            };
            if (r.kind === 'audio') {
              if (typeof r.jitter === 'number') jitterMs = Math.round(r.jitter * 1000);
              const lost = r.packetsLost ?? 0;
              const rec = r.packetsReceived ?? 0;
              if (lost + rec > 0) {
                packetLossPct = Number(((lost / (lost + rec)) * 100).toFixed(1));
              }
            }
          }
        });

        const candidateType = selectedLocalCandId ? (localCandTypes.get(selectedLocalCandId) ?? null) : null;
        const rating: 'good' | 'fair' | 'poor' =
          (rttMs !== null && rttMs > 300) || (packetLossPct !== null && packetLossPct > 5)
            ? 'poor'
            : (rttMs !== null && rttMs > 140) || (packetLossPct !== null && packetLossPct > 1.5)
              ? 'fair'
              : 'good';

        setCallQuality({ rttMs, jitterMs, packetLossPct, candidateType, rating });
      } catch {
        /* ignore */
      }
    };

    void sampleStats();
    const statsTimer = window.setInterval(() => void sampleStats(), 3000);

    return () => {
      window.clearInterval(levelTimer);
      window.clearInterval(statsTimer);
    };
  }, [call?.phase]);

  // Browser Notification + document.title alert when an incoming call arrives while in another tab.
  useEffect(() => {
    if (call?.phase !== 'ringing-incoming') return;
    const prevTitle = document.title;
    document.title = `Incoming call: ${call.peerName} — VOXA`;

    let notif: Notification | null = null;
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try {
        notif = new Notification('VOXA — Incoming voice call', {
          body: `${call.peerName} is waiting for you to accept or skip.`,
          tag: `voxa-call-${call.session.id}`,
        });
        notif.onclick = () => window.focus();
      } catch {
        /* ignore */
      }
    }

    return () => {
      document.title = prevTitle;
      notif?.close();
    };
  }, [call?.phase, call?.peerName, call?.session.id]);

  useEffect(() => {
    if (!audioBlocked) return;
    const retry = () => resumeAudio();
    window.addEventListener('pointerdown', retry, { once: true });
    window.addEventListener('keydown', retry, { once: true });
    return () => {
      window.removeEventListener('pointerdown', retry);
      window.removeEventListener('keydown', retry);
    };
  }, [audioBlocked, resumeAudio]);

  useEffect(() => {
    if (user) getSocket();
  }, [user]);

  useEffect(() => {
    if (call?.phase === 'connecting' && call.isDemo) {
      const t = window.setTimeout(() => {
        setCall((c) => {
          if (!c || c.phase !== 'connecting') return c;
          playCallCue('connected');
          return { ...c, phase: 'active' };
        });
      }, 1800);
      return () => window.clearTimeout(t);
    }
  }, [call?.phase, call?.isDemo]);

  const value: CallContextValue = {
    call,
    startCall,
    acceptCall,
    declineCall,
    skipCall,
    endCall,
    toggleMute,
    isMuted,
    peerMuted,
    audioBlocked,
    resumeAudio,
    audioLevels,
    callQuality,
    lastEndedCall,
    dismissEndedPrompt,
    stayConnected,
    requestStayConnected,
    chatMessages,
    sendChatMessage,
    reactions,
    sendReaction,
    voiceMaskEnabled,
    setVoiceMaskEnabled,
    switchMicrophone,
  };

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}

export function useCall(): CallContextValue {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error('useCall must be used within CallProvider');
  return ctx;
}
