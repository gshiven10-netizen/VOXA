import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Copy,
  Flag,
  Hand,
  Headphones,
  MessageSquare,
  Mic,
  MicOff,
  Music,
  PhoneOff,
  Plus,
  Radio,
  Search,
  Send,
  Shield,
  ShieldCheck,
  UserX,
  Users,
  Volume2,
} from 'lucide-react';
import { Badge, Button, Card, Input, Modal, Textarea } from '@/components/ui';
import { MicTestWidget } from '@/components/call/MicTestWidget';
import { useAuth } from '@/hooks/useAuth';
import { useCall } from '@/hooks/useCall';
import { useToast } from '@/hooks/useToast';
import { api } from '@/lib/api';
import { AmbientSoundPlayer, type AmbientPreset } from '@/lib/ambientSound';
import { containsCrisisSignal } from '@/lib/crisisSafety';
import { createStreamLevelMonitor } from '@/lib/soundCues';
import { getSocket, socket } from '@/lib/socket';
import { createMaskedVoiceStream } from '@/lib/voiceMask';

interface AudioCircleSummary {
  id: string;
  title: string;
  topic: string;
  isStanding: boolean;
  maxParticipants: number;
  hostUserId?: string | null;
  participantCount: number;
}

interface CirclePeer {
  socketId: string;
  userId: string;
  alias: string;
  isMuted: boolean;
  handRaised: boolean;
}

interface CircleChatMessage {
  id: string;
  roomId: string;
  senderSocketId: string;
  alias: string;
  text: string;
  at: number;
}

const FALLBACK_ICE: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export default function AudioCirclesPage() {
  const { user } = useAuth();
  const { call, voiceMaskEnabled, setVoiceMaskEnabled } = useCall();
  const { toast } = useToast();
  const [rooms, setRooms] = useState<AudioCircleSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [aliasInput, setAliasInput] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [searchParams] = useSearchParams();
  const invitedRoomId = searchParams.get('room');
  const [roomQuery, setRoomQuery] = useState('');

  const [activeRoom, setActiveRoom] = useState<AudioCircleSummary | null>(null);
  const [selfSocketId, setSelfSocketId] = useState<string | null>(null);
  const [peers, setPeers] = useState<CirclePeer[]>([]);
  const [isMuted, setIsMuted] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [speakingMap, setSpeakingMap] = useState<Record<string, boolean>>({});
  const [ambientPreset, setAmbientPreset] = useState<AmbientPreset>('off');
  const [reportPeer, setReportPeer] = useState<CirclePeer | null>(null);
  const [reportText, setReportText] = useState('');

  const [chatMessages, setChatMessages] = useState<CircleChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');

  const activeRoomRef = useRef<AudioCircleSummary | null>(null);
  const rawStreamRef = useRef<MediaStream | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const maskCleanupRef = useRef<(() => void) | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const monitorsRef = useRef<Map<string, { sample: () => number; stop: () => void }>>(new Map());
  const ambientPlayerRef = useRef<AmbientSoundPlayer | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>(FALLBACK_ICE);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    activeRoomRef.current = activeRoom;
  }, [activeRoom]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const loadIceServers = useCallback(async (): Promise<RTCIceServer[]> => {
    try {
      const res = await api<{ iceServers: RTCIceServer[] }>('/api/v1/calls/ice-servers');
      if (Array.isArray(res.iceServers) && res.iceServers.length > 0) {
        iceServersRef.current = res.iceServers;
        return res.iceServers;
      }
    } catch {
      // Fallback to default STUN
    }
    return iceServersRef.current;
  }, []);

  useEffect(() => {
    if (!activeRoom) {
      setSpeakingMap({});
      return;
    }
    const timer = window.setInterval(() => {
      const next: Record<string, boolean> = {};
      monitorsRef.current.forEach((m, key) => {
        next[key] = m.sample() > 0.08;
      });
      setSpeakingMap(next);
    }, 150);
    return () => window.clearInterval(timer);
  }, [activeRoom]);

  const changeAmbient = (preset: AmbientPreset) => {
    setAmbientPreset(preset);
    if (!ambientPlayerRef.current) {
      ambientPlayerRef.current = new AmbientSoundPlayer();
    }
    if (preset === 'off') {
      ambientPlayerRef.current.stop();
    } else {
      ambientPlayerRef.current.start(preset);
    }
  };

  const cleanupPeerConnection = useCallback((socketId: string) => {
    const pc = pcsRef.current.get(socketId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.close();
      pcsRef.current.delete(socketId);
    }
    monitorsRef.current.get(socketId)?.stop();
    monitorsRef.current.delete(socketId);
    pendingIceRef.current.delete(socketId);
    const audioEl = audioElsRef.current.get(socketId);
    if (audioEl) {
      audioEl.pause();
      audioEl.srcObject = null;
      audioEl.remove();
      audioElsRef.current.delete(socketId);
    }
  }, []);

  const cleanupAllMedia = useCallback(() => {
    Array.from(pcsRef.current.keys()).forEach((sid) => cleanupPeerConnection(sid));
    monitorsRef.current.forEach((m) => m.stop());
    monitorsRef.current.clear();
    ambientPlayerRef.current?.stop();
    setAmbientPreset('off');
    maskCleanupRef.current?.();
    maskCleanupRef.current = null;
    rawStreamRef.current?.getTracks().forEach((t) => t.stop());
    rawStreamRef.current = null;
    localStreamRef.current = null;
  }, [cleanupPeerConnection]);

  const attachRemoteStream = useCallback((peerSocketId: string, stream: MediaStream) => {
    let audio = audioElsRef.current.get(peerSocketId);
    if (!audio) {
      audio = document.createElement('audio');
      audio.autoplay = true;
      audio.setAttribute('playsinline', 'true');
      audio.style.display = 'none';
      document.body.appendChild(audio);
      audioElsRef.current.set(peerSocketId, audio);
    }
    audio.srcObject = stream;
    audio.play().catch(() => setAudioBlocked(true));
    monitorsRef.current.get(peerSocketId)?.stop();
    monitorsRef.current.set(peerSocketId, createStreamLevelMonitor(stream));
  }, []);

  const createPeerConnection = useCallback(
    (peerSocketId: string, roomId: string) => {
      const existing = pcsRef.current.get(peerSocketId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      pcsRef.current.set(peerSocketId, pc);

      const localStream = localStreamRef.current;
      if (localStream) {
        localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
      }

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        getSocket()?.emit('circle:signal', {
          toSocketId: peerSocketId,
          roomId,
          candidate: event.candidate.toJSON(),
        });
      };

      pc.ontrack = (event) => {
        const stream = event.streams[0] || new MediaStream([event.track]);
        attachRemoteStream(peerSocketId, stream);
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'disconnected' && pc.signalingState === 'stable') {
          window.setTimeout(() => {
            if (pc.iceConnectionState !== 'disconnected' || pc.signalingState !== 'stable') return;
            void (async () => {
              try {
                pc.restartIce();
                const offer = await pc.createOffer({ iceRestart: true });
                await pc.setLocalDescription(offer);
                getSocket()?.emit('circle:signal', {
                  toSocketId: peerSocketId,
                  roomId,
                  description: pc.localDescription?.toJSON(),
                });
              } catch {
                /* ignore transient renegotiation failure */
              }
            })();
          }, 2000);
        }
      };

      return pc;
    },
    [attachRemoteStream],
  );

  const flushPendingIce = useCallback(async (peerSocketId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.get(peerSocketId);
    if (!queued || queued.length === 0) return;
    pendingIceRef.current.delete(peerSocketId);
    for (const cand of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // Ignore stale candidate
      }
    }
  }, []);

  useEffect(() => {
    api<{ items: AudioCircleSummary[] }>('/api/v1/calls/circles')
      .then((res) => setRooms(res.items))
      .catch(() => setError('Could not load Audio Circles right now.'))
      .finally(() => setLoading(false));

    const s = getSocket() ?? socket;
    if (!s) return;

    const onCirclesUpdated = (items: AudioCircleSummary[]) => {
      setRooms(items);
      if (activeRoomRef.current) {
        const updated = items.find((r) => r.id === activeRoomRef.current?.id);
        if (updated) setActiveRoom(updated);
      }
    };

    const onCircleJoined = async (payload: {
      room: AudioCircleSummary;
      selfSocketId: string;
      peers: CirclePeer[];
    }) => {
      setJoining(false);
      setActiveRoom(payload.room);
      setSelfSocketId(payload.selfSocketId);
      setPeers(payload.peers);
      setChatMessages([]);
      setError('');

      for (const peer of payload.peers) {
        const pc = createPeerConnection(peer.socketId, payload.room.id);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          s.emit('circle:signal', {
            toSocketId: peer.socketId,
            roomId: payload.room.id,
            description: pc.localDescription?.toJSON(),
          });
        } catch {
          // Ignore individual peer failure
        }
      }
    };

    const onPeerJoined = ({ roomId, peer }: { roomId: string; peer: CirclePeer }) => {
      if (activeRoomRef.current?.id !== roomId) return;
      setPeers((prev) => (prev.some((p) => p.socketId === peer.socketId) ? prev : [...prev, peer]));
    };

    const onPeerLeft = ({ socketId, roomId }: { socketId: string; roomId: string }) => {
      if (activeRoomRef.current?.id !== roomId) return;
      cleanupPeerConnection(socketId);
      setPeers((prev) => prev.filter((p) => p.socketId !== socketId));
    };

    const onSignal = async (payload: {
      fromSocketId: string;
      roomId: string;
      description?: RTCSessionDescriptionInit;
      candidate?: RTCIceCandidateInit;
    }) => {
      if (activeRoomRef.current?.id !== payload.roomId) return;
      const pc = createPeerConnection(payload.fromSocketId, payload.roomId);

      if (payload.description) {
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.description));
          await flushPendingIce(payload.fromSocketId, pc);
          if (payload.description.type === 'offer') {
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            s.emit('circle:signal', {
              toSocketId: payload.fromSocketId,
              roomId: payload.roomId,
              description: pc.localDescription?.toJSON(),
            });
          }
        } catch {
          // Ignore signaling mismatch
        }
      }

      if (payload.candidate) {
        if (pc.remoteDescription) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
          } catch {
            // Ignore bad candidate
          }
        } else {
          const list = pendingIceRef.current.get(payload.fromSocketId) ?? [];
          list.push(payload.candidate);
          pendingIceRef.current.set(payload.fromSocketId, list);
        }
      }
    };

    const onPeerState = ({
      socketId,
      isMuted: remoteMuted,
      handRaised: remoteHand,
    }: {
      socketId: string;
      isMuted: boolean;
      handRaised: boolean;
    }) => {
      setPeers((prev) =>
        prev.map((p) => (p.socketId === socketId ? { ...p, isMuted: remoteMuted, handRaised: remoteHand } : p)),
      );
    };

    const onChat = (msg: CircleChatMessage) => {
      if (activeRoomRef.current?.id !== msg.roomId) return;
      setChatMessages((prev) => [...prev.slice(-80), msg]);
    };

    const onCircleError = ({ message }: { message: string }) => {
      setJoining(false);
      setError(message);
      cleanupAllMedia();
    };

    const onForceMute = () => {
      localStreamRef.current?.getAudioTracks().forEach((t) => {
        t.enabled = false;
      });
      rawStreamRef.current?.getAudioTracks().forEach((t) => {
        t.enabled = false;
      });
      setIsMuted(true);
      toast('The room host muted your microphone.', 'info');
    };

    const onKicked = ({ message }: { message?: string }) => {
      cleanupAllMedia();
      setActiveRoom(null);
      setSelfSocketId(null);
      setPeers([]);
      setChatMessages([]);
      setError(message || 'You were removed from the Audio Circle.');
    };

    s.on('circles:updated', onCirclesUpdated);
    s.on('circle:joined', onCircleJoined);
    s.on('circle:peer-joined', onPeerJoined);
    s.on('circle:peer-left', onPeerLeft);
    s.on('circle:signal', onSignal);
    s.on('circle:peer-state', onPeerState);
    s.on('circle:chat', onChat);
    s.on('circle:error', onCircleError);
    s.on('circle:force-mute', onForceMute);
    s.on('circle:kicked', onKicked);

    return () => {
      s.off('circles:updated', onCirclesUpdated);
      s.off('circle:joined', onCircleJoined);
      s.off('circle:peer-joined', onPeerJoined);
      s.off('circle:peer-left', onPeerLeft);
      s.off('circle:signal', onSignal);
      s.off('circle:peer-state', onPeerState);
      s.off('circle:chat', onChat);
      s.off('circle:error', onCircleError);
      s.off('circle:force-mute', onForceMute);
      s.off('circle:kicked', onKicked);
      if (activeRoomRef.current) {
        s.emit('circle:leave');
      }
      cleanupAllMedia();
    };
  }, [cleanupAllMedia, cleanupPeerConnection, createPeerConnection, flushPendingIce, toast]);

  const joinRoom = async (opts: { roomId?: string; title?: string; topic?: string }) => {
    if (call && call.phase !== 'ended') {
      setError('End your active 1-on-1 call before joining an Audio Circle.');
      return;
    }
    const s = getSocket() ?? socket;
    if (!s) {
      setError('Realtime connection unavailable. Please refresh.');
      return;
    }

    setError('');
    setJoining(true);
    try {
      await loadIceServers();
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone access is not supported in this browser.');
      }
      const rawStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      rawStreamRef.current = rawStream;

      if (voiceMaskEnabled) {
        const masked = createMaskedVoiceStream(rawStream);
        if (masked) {
          localStreamRef.current = masked.stream;
          maskCleanupRef.current = masked.stop;
        } else {
          localStreamRef.current = rawStream;
        }
      } else {
        localStreamRef.current = rawStream;
      }

      monitorsRef.current.get('self')?.stop();
      monitorsRef.current.set('self', createStreamLevelMonitor(rawStream));

      setIsMuted(false);
      setHandRaised(false);
      s.emit('circle:join', {
        roomId: opts.roomId,
        title: opts.title,
        topic: opts.topic,
        alias: aliasInput.trim() || undefined,
      });
    } catch (err) {
      setJoining(false);
      cleanupAllMedia();
      setError(err instanceof Error ? err.message : 'Allow microphone access to join an Audio Circle.');
    }
  };

  const leaveRoom = () => {
    const s = getSocket() ?? socket;
    s?.emit('circle:leave');
    cleanupAllMedia();
    setActiveRoom(null);
    setSelfSocketId(null);
    setPeers([]);
    setChatMessages([]);
    setIsMuted(false);
    setHandRaised(false);
    setAudioBlocked(false);
  };

  const toggleMute = () => {
    if (!activeRoom) return;
    const next = !isMuted;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    rawStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setIsMuted(next);
    (getSocket() ?? socket)?.emit('circle:mute-state', { roomId: activeRoom.id, isMuted: next });
  };

  const toggleHand = () => {
    if (!activeRoom) return;
    const next = !handRaised;
    setHandRaised(next);
    (getSocket() ?? socket)?.emit('circle:hand-raise', { roomId: activeRoom.id, handRaised: next });
  };

  const sendRoomChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom || !chatDraft.trim()) return;
    (getSocket() ?? socket)?.emit('circle:chat', { roomId: activeRoom.id, text: chatDraft.trim() });
    setChatDraft('');
  };

  const resumeBlockedAudio = () => {
    audioElsRef.current.forEach((audio) => {
      audio.play().catch(() => {});
    });
    setAudioBlocked(false);
  };

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setShowCreate(false);
    void joinRoom({ title: newTitle.trim(), topic: newTopic.trim() || 'Open support circle' });
    setNewTitle('');
    setNewTopic('');
  };

  const submitPeerReport = async () => {
    if (!reportPeer || reportText.trim().length < 5) return;
    try {
      await api('/api/v1/reports', {
        method: 'POST',
        body: {
          reportedUserId: reportPeer.userId,
          category: 'HARASSMENT',
          description: reportText.trim(),
        },
      });
      toast('Report submitted to our safety team.', 'success');
      setReportPeer(null);
      setReportText('');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not submit report.', 'error');
    }
  };

  const isHost = !!activeRoom?.hostUserId && activeRoom.hostUserId === user?.id;
  const copyInviteLink = async () => {
    if (!activeRoom) return;
    const url = `${window.location.origin}/circles?room=${encodeURIComponent(activeRoom.id)}`;
    await navigator.clipboard.writeText(url).catch(() => undefined);
    toast('Circle invite link copied!', 'success');
  };
  const filteredRooms = rooms.filter((r) => {
    const q = roomQuery.trim().toLowerCase();
    if (!q) return true;
    return r.title.toLowerCase().includes(q) || r.topic.toLowerCase().includes(q);
  });
  const invitedRoom = invitedRoomId ? rooms.find((r) => r.id === invitedRoomId) : undefined;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">Drop-in Voice Rooms</p>
          <h1 className="mt-1 font-display text-3xl text-ink-900">Audio Circles</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-500">
            Small, anonymous 3–6 person voice rooms for calm company, late-night study, or gentle conversation — no camera, no permanent recordings.
          </p>
        </div>
        {!activeRoom && (
          <Button icon={<Plus size={16} />} onClick={() => setShowCreate((v) => !v)}>
            Start a room
          </Button>
        )}
      </div>

      {error && (
        <Card className="border-red-500/30 bg-red-50 p-4 text-sm text-red-700">{error}</Card>
      )}

      {activeRoom ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="space-y-5 p-6 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Badge tone="green">Live Circle</Badge>
                  {voiceMaskEnabled && (
                    <Badge tone="teal">
                      <Shield size={12} className="mr-1" /> Voice masked
                    </Badge>
                  )}
                </div>
                <h2 className="mt-2 font-display text-2xl text-ink-900">{activeRoom.title}</h2>
                <p className="text-sm text-ink-500">{activeRoom.topic}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" icon={<Copy size={13} />} onClick={() => void copyInviteLink()}>
                  Invite link
                </Button>
                <Badge tone="neutral">
                  {peers.length + 1} / {activeRoom.maxParticipants} present
                </Badge>
              </div>
            </div>

            {audioBlocked && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                <span>Browser paused room audio. Tap to enable speakers.</span>
                <Button size="sm" icon={<Volume2 size={14} />} onClick={resumeBlockedAudio}>
                  Enable sound
                </Button>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
              <div
                className={`flex items-center justify-between rounded-2xl border bg-teal-50/60 p-4 transition-shadow ${
                  speakingMap.self && !isMuted ? 'border-emerald-500 ring-2 ring-emerald-400/50' : 'border-teal-600/30'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-full bg-teal-600 text-white">
                    <Headphones size={18} />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-ink-900">
                      {aliasInput.trim() || 'You'} {isHost && <span className="text-[10px] font-semibold text-teal-700">(Host)</span>}
                    </p>
                    <p className="text-xs text-ink-500">
                      {isMuted ? 'Muted' : speakingMap.self ? 'Speaking…' : 'Mic live'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {handRaised && <Hand size={16} className="text-amber-600" />}
                  {isMuted ? (
                    <MicOff size={16} className="text-ink-400" />
                  ) : (
                    <Mic size={16} className="text-teal-600" />
                  )}
                </div>
              </div>

              {peers.map((peer) => {
                const speaking = !!speakingMap[peer.socketId] && !peer.isMuted;
                return (
                  <div
                    key={peer.socketId}
                    className={`flex items-center justify-between rounded-2xl border bg-cream-50 p-4 transition-shadow ${
                      speaking ? 'border-emerald-500 ring-2 ring-emerald-400/50' : 'border-ink-900/10'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink-900/10 text-ink-700">
                        <Users size={17} />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink-900">{peer.alias}</p>
                        <p className="text-xs text-ink-500">
                          {peer.isMuted ? 'Muted' : speaking ? 'Speaking…' : 'Listening'}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {peer.handRaised && <Hand size={15} className="text-amber-600" />}
                      {peer.isMuted ? (
                        <MicOff size={15} className="text-ink-400" />
                      ) : (
                        <Mic size={15} className="text-emerald-600" />
                      )}
                      {isHost && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              (getSocket() ?? socket)?.emit('circle:mute-peer', {
                                roomId: activeRoom.id,
                                targetSocketId: peer.socketId,
                              })
                            }
                            title="Mute participant"
                            className="rounded-md p-1 text-ink-400 hover:bg-ink-900/10 hover:text-ink-700"
                          >
                            <MicOff size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              (getSocket() ?? socket)?.emit('circle:kick', {
                                roomId: activeRoom.id,
                                targetSocketId: peer.socketId,
                              })
                            }
                            title="Remove from room"
                            className="rounded-md p-1 text-red-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <UserX size={13} />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setReportPeer(peer)}
                        title={`Report ${peer.alias}`}
                        className="rounded-md p-1 text-ink-400 hover:bg-ink-900/10 hover:text-red-600"
                      >
                        <Flag size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-ink-900/10 pt-4">
              <Button
                variant={isMuted ? 'outline' : 'secondary'}
                icon={isMuted ? <MicOff size={16} /> : <Mic size={16} />}
                onClick={toggleMute}
              >
                {isMuted ? 'Unmute mic' : 'Mute mic'}
              </Button>
              <Button
                variant={handRaised ? 'primary' : 'outline'}
                icon={<Hand size={16} />}
                onClick={toggleHand}
              >
                {handRaised ? 'Lower hand' : 'Raise hand'}
              </Button>
              <label className="flex items-center gap-1.5 rounded-xl border border-ink-900/10 bg-cream-50 px-3 py-1.5 text-xs text-ink-700">
                <Music size={14} className="text-teal-600" />
                <span>Ambient:</span>
                <select
                  value={ambientPreset}
                  onChange={(e) => changeAmbient(e.target.value as AmbientPreset)}
                  className="bg-transparent font-medium text-ink-900 focus:outline-none"
                  aria-label="Background ambient sound"
                >
                  <option value="off">Off</option>
                  <option value="rain">Soft Rain</option>
                  <option value="brown">Brown Noise</option>
                  <option value="warm">Warm Pad</option>
                </select>
              </label>
              <Button variant="danger" icon={<PhoneOff size={16} />} onClick={leaveRoom} className="ml-auto">
                Leave circle
              </Button>
            </div>
          </Card>

          <Card className="flex h-[420px] flex-col p-4">
            <div className="flex items-center gap-2 border-b border-ink-900/10 pb-3">
              <MessageSquare size={16} className="text-teal-600" />
              <h3 className="text-sm font-semibold text-ink-900">Circle Chat</h3>
              <span className="ml-auto text-xs text-ink-400">Ephemeral</span>
            </div>
            <div className="flex-1 space-y-2.5 overflow-y-auto py-3 pr-1">
              {chatMessages.length === 0 ? (
                <p className="py-8 text-center text-xs text-ink-400">
                  Say hi in text if you aren&apos;t ready to unmute yet.
                </p>
              ) : (
                chatMessages.map((m) => {
                  const mine = m.senderSocketId === selfSocketId;
                  return (
                    <div key={m.id} className={mine ? 'text-right' : 'text-left'}>
                      <p className="text-[11px] font-medium text-ink-500">{mine ? 'You' : m.alias}</p>
                      <div
                        className={`mt-0.5 inline-block max-w-[85%] rounded-2xl px-3 py-1.5 text-sm ${
                          mine ? 'bg-teal-600 text-white' : 'bg-cream-100 text-ink-800'
                        }`}
                      >
                        {m.text}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>
            {(containsCrisisSignal(chatDraft) || chatMessages.slice(-5).some((m) => containsCrisisSignal(m.text))) && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                <span className="flex items-center gap-1">
                  <ShieldCheck size={13} className="shrink-0 text-amber-700" />
                  Need urgent help?
                </span>
                <Link to="/crisis-support" className="font-semibold underline">24/7 helplines</Link>
              </div>
            )}
            <form onSubmit={sendRoomChat} className="flex gap-2 border-t border-ink-900/10 pt-3">
              <Input
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                placeholder="Type a message…"
                maxLength={500}
              />
              <Button type="submit" size="sm" icon={<Send size={14} />} disabled={!chatDraft.trim()} aria-label="Send" />
            </form>
          </Card>
        </div>
      ) : (
        <div className="space-y-6">
          <Card className="space-y-4 p-5">
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-ink-600">Your anonymous alias (optional)</span>
                <Input
                  placeholder="e.g. Quiet Comet"
                  value={aliasInput}
                  onChange={(e) => setAliasInput(e.target.value)}
                  maxLength={28}
                />
              </label>
              <div className="flex items-end">
                <label className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-ink-900/10 bg-cream-50 px-4 py-2.5 text-sm text-ink-800">
                  <span className="flex items-center gap-2 font-medium">
                    <Shield size={16} className="text-teal-600" />
                    Mask my voice (tone shift)
                  </span>
                  <input
                    type="checkbox"
                    checked={voiceMaskEnabled}
                    onChange={(e) => setVoiceMaskEnabled(e.target.checked)}
                    className="h-4 w-4 accent-teal-600"
                  />
                </label>
              </div>
            </div>
            <MicTestWidget />
          </Card>

          {showCreate && (
            <Card className="p-5">
              <form onSubmit={handleCreateRoom} className="grid gap-4 md:grid-cols-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-ink-600">Room title</span>
                  <Input
                    placeholder="e.g. Midnight book & chill"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    required
                    maxLength={60}
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-ink-600">Topic / vibe</span>
                  <Input
                    placeholder="Silent focus or quiet chats"
                    value={newTopic}
                    onChange={(e) => setNewTopic(e.target.value)}
                    maxLength={100}
                  />
                </label>
                <div className="flex items-end gap-2">
                  <Button type="submit" loading={joining} className="w-full">
                    Create &amp; Join
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {invitedRoom ? (
            <Card className="flex flex-wrap items-center justify-between gap-3 border-teal-600/30 bg-teal-50/70 p-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">Invited Circle</p>
                <p className="font-display text-lg text-ink-900">{invitedRoom.title}</p>
                <p className="text-xs text-ink-600">{invitedRoom.topic} · {invitedRoom.participantCount}/{invitedRoom.maxParticipants} listening</p>
              </div>
              <Button loading={joining} onClick={() => void joinRoom({ roomId: invitedRoom.id })}>
                Join invited room
              </Button>
            </Card>
          ) : invitedRoomId && !loading ? (
            <Card className="border-amber-500/30 bg-amber-50 p-4 text-sm text-amber-800">
              This Audio Circle invite link has ended or is no longer active. Pick another open circle below or start a new one.
            </Card>
          ) : null}

          {!loading && rooms.length > 0 && (
            <div className="relative">
              <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <Input
                value={roomQuery}
                onChange={(e) => setRoomQuery(e.target.value)}
                placeholder="Search circles by title or topic (e.g. study, music, career)…"
                className="pl-9"
              />
            </div>
          )}

          {loading ? (
            <Card className="p-8 text-center text-sm text-ink-500">Loading open circles…</Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredRooms.map((room) => (
                <Card key={room.id} className="flex flex-col justify-between gap-4 p-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone={room.participantCount > 0 ? 'green' : 'neutral'}>
                        <Radio size={12} className="mr-1" />
                        {room.participantCount} / {room.maxParticipants} listening
                      </Badge>
                      {room.isStanding && <span className="text-xs text-ink-400">Standing room</span>}
                    </div>
                    <h3 className="mt-3 font-display text-xl text-ink-900">{room.title}</h3>
                    <p className="mt-1 text-sm text-ink-600">{room.topic}</p>
                  </div>
                  <Button
                    loading={joining}
                    disabled={room.participantCount >= room.maxParticipants}
                    onClick={() => void joinRoom({ roomId: room.id })}
                  >
                    {room.participantCount >= room.maxParticipants ? 'Room full' : 'Join circle'}
                  </Button>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      <Modal open={!!reportPeer} onClose={() => setReportPeer(null)} title={`Report ${reportPeer?.alias ?? 'participant'}`}>
        <div className="space-y-4">
          <p className="text-sm text-ink-600">
            Let our safety team know what happened. We never expose your identity to the reported participant.
          </p>
          <Textarea
            rows={3}
            value={reportText}
            onChange={(e) => setReportText(e.target.value)}
            placeholder="Describe the concern (min 5 characters)…"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReportPeer(null)}>Cancel</Button>
            <Button variant="danger" disabled={reportText.trim().length < 5} onClick={() => void submitPeerReport()}>
              Submit report
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
