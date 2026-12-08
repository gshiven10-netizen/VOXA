import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Mic,
  MicOff,
  PhoneOff,
  Phone,
  AudioWaveform,
  ShieldAlert,
  WifiOff,
  Volume2,
  SkipForward,
  Star,
  MessageCircle,
  MessageSquare,
  Sparkles,
  Award,
  UserPlus,
  CheckCircle2,
  Lightbulb,
  Wifi,
  Send,
  Shield,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useCall } from '@/hooks/useCall';
import { Avatar, Badge, Button } from '@/components/ui';
import { containsCrisisSignal } from '@/lib/crisisSafety';
import { cn } from '@/lib/utils';
import type { AnonymousPeerSummary } from '@/types';

const QUICK_REACTIONS = ['❤️', '👏', '🙌', '😊', '🫂'];

function useCallTimer(startedAt: number | null) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!startedAt) return;
    const t = window.setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(t);
  }, [startedAt]);
  return seconds;
}

function formatClock(total: number) {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

function VoiceBars({ level }: { level: number }) {
  const weights = [0.55, 0.85, 1.0, 0.85, 0.55];
  return (
    <div className="flex h-7 items-end justify-center gap-1" aria-hidden>
      {weights.map((w, i) => {
        const pct = Math.round(Math.min(100, Math.max(22, 22 + level * 78 * w)));
        return (
          <span
            key={i}
            className="w-1.5 rounded-full bg-teal-400 transition-[height] duration-100"
            style={{ height: `${pct}%` }}
          />
        );
      })}
    </div>
  );
}

function PeerSummaryCard({ summary, dark = false }: { summary: AnonymousPeerSummary; dark?: boolean }) {
  const sharedSet = new Set((summary.sharedLikes ?? []).map((s) => s.toLowerCase()));

  return (
    <div
      className={cn(
        'mt-4 w-full max-w-sm rounded-2xl border p-4 text-left',
        dark ? 'border-white/15 bg-white/8 text-white' : 'border-ink-900/10 bg-cream-50 text-ink-900'
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className={cn('inline-flex items-center gap-1.5 font-medium', dark ? 'text-teal-300' : 'text-teal-700')}>
          <MessageCircle size={13} /> {summary.experienceLabel}
        </span>
        <span className={cn('inline-flex items-center gap-1 font-medium', dark ? 'text-amber-300' : 'text-amber-600')}>
          <Star size={13} className="fill-current" />
          {summary.averageRating !== null ? `${summary.averageRating} (${summary.ratingCount})` : 'No ratings yet'}
        </span>
      </div>

      {(summary.badges?.length ?? 0) > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {summary.badges!.map((badge) => (
            <span
              key={badge}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                dark ? 'bg-amber-400/20 text-amber-200' : 'bg-amber-50 text-amber-800 ring-1 ring-amber-500/20'
              )}
            >
              <Award size={10} /> {badge}
            </span>
          ))}
        </div>
      )}

      {summary.topTags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {summary.topTags.map((tag) => (
            <span
              key={tag}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium',
                dark ? 'bg-teal-500/20 text-teal-200' : 'bg-teal-50 text-teal-800'
              )}
            >
              <Sparkles size={10} /> {tag}
            </span>
          ))}
        </div>
      )}

      <div className="mt-2.5">
        <p className={cn('text-[11px] font-semibold uppercase tracking-wider', dark ? 'text-white/50' : 'text-ink-300')}>
          Likes & interests
        </p>
        {summary.likes.length > 0 ? (
          <div className="mt-1 flex flex-wrap gap-1.5">
            {summary.likes.map((like) => {
              const isShared = sharedSet.has(like.toLowerCase());
              return (
                <span
                  key={like}
                  className={cn(
                    'rounded-full px-2.5 py-0.5 text-[11px]',
                    isShared
                      ? dark
                        ? 'bg-teal-400/25 font-medium text-teal-100 ring-1 ring-teal-300/40'
                        : 'bg-teal-600 font-medium text-white'
                      : dark
                        ? 'bg-white/10 text-white/85'
                        : 'bg-white text-ink-700 ring-1 ring-ink-900/8'
                  )}
                >
                  {isShared ? `★ ${like}` : like}
                </span>
              );
            })}
          </div>
        ) : (
          <p className={cn('mt-1 text-xs', dark ? 'text-white/60' : 'text-ink-500')}>
            Open to chatting · prefers {summary.language}
          </p>
        )}
      </div>
    </div>
  );
}

export function IncomingCallListener() {
  const { call, acceptCall, declineCall, skipCall } = useCall();

  if (!call || call.phase !== 'ringing-incoming') return null;

  const isRandom = !!call.isRandomMatch;
  const modeLabel =
    call.session.sessionType === 'PROFESSIONAL_CONSULTATION'
      ? 'Verified Professional'
      : isRandom
        ? 'Random Anonymous'
        : call.session.sessionType === 'COMMUNITY_VOICE'
          ? 'Direct Contact'
          : 'Trained Listener';

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink-900/70 p-4 backdrop-blur-sm" role="alertdialog" aria-label="Incoming voice call">
      <div className="w-full max-w-md rounded-3xl bg-white p-7 text-center shadow-lift animate-fade-up">
        <span className="inline-block rounded-full bg-teal-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-widest text-teal-700">
          {modeLabel}
        </span>
        <div className="relative mx-auto mt-4 h-20 w-20">
          <span className="absolute inset-0 rounded-full bg-teal-500/40 animate-pulse-ring" />
          <Avatar name={call.peerName} size="xl" />
        </div>
        <h2 className="mt-4 font-display text-2xl text-ink-900">{call.peerName}</h2>
        <p className="mt-1 text-sm text-ink-500">
          {call.session.sessionType === 'PROFESSIONAL_CONSULTATION'
            ? 'Consultation request'
            : isRandom
              ? 'Anonymous peer voice chat'
              : call.session.sessionType === 'COMMUNITY_VOICE'
                ? 'Direct voice call'
                : 'Peer support request'}
        </p>

        {call.peerSummary && <PeerSummaryCard summary={call.peerSummary} />}

        <p className="mt-3 text-xs text-ink-300">
          {isRandom
            ? 'Identities stay hidden. Accept to start talking, or Skip to match with someone else.'
            : 'Calls connect only when you accept. Your number is never shared.'}
        </p>

        <div className="mt-6 flex gap-3">
          {isRandom ? (
            <Button variant="outline" size="lg" className="flex-1" icon={<SkipForward size={18} />} onClick={() => void skipCall()}>
              Skip
            </Button>
          ) : (
            <Button variant="danger" size="lg" className="flex-1" icon={<PhoneOff size={18} />} onClick={() => void declineCall()}>
              Decline
            </Button>
          )}
          <Button size="lg" className="flex-1" icon={<Phone size={18} />} onClick={() => void acceptCall()}>
            Accept
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ActiveCallOverlay() {
  const navigate = useNavigate();
  const {
    call,
    endCall,
    skipCall,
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
    switchMicrophone,
  } = useCall();
  const isActive = call && ['ringing-outgoing', 'connecting', 'active', 'ended'].includes(call.phase);
  const [startAt, setStartAt] = useState<number | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [seenCount, setSeenCount] = useState(0);
  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [micMenuOpen, setMicMenuOpen] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const seconds = useCallTimer(startAt);

  useEffect(() => {
    if (call?.phase === 'active' && startAt === null) setStartAt(Date.now());
    if (!call || call.phase === 'idle' || call.phase === 'ringing-outgoing' || call.phase === 'connecting') {
      setStartAt(null);
      setChatOpen(false);
      setSeenCount(0);
    }
  }, [call?.phase, startAt]);

  useEffect(() => {
    if (chatOpen) {
      setSeenCount(chatMessages.length);
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatOpen, chatMessages.length]);

  if (!call || !isActive) return null;

  const unreadChat = Math.max(0, chatMessages.length - seenCount);
  const combinedLevel = Math.max(audioLevels.remote, audioLevels.local * 0.7);
  const modeLabel =
    call.session.sessionType === 'PROFESSIONAL_CONSULTATION'
      ? 'Verified Professional'
      : call.isRandomMatch
        ? 'Random Anonymous'
        : call.session.sessionType === 'COMMUNITY_VOICE'
          ? 'Direct Contact'
          : 'Trained Listener';

  const label =
    call.phase === 'ringing-outgoing'
      ? call.isRandomMatch
        ? 'Waiting for them to accept…'
        : 'Ringing…'
      : call.phase === 'connecting'
        ? 'Connecting…'
        : call.phase === 'ended'
          ? 'Call ended'
          : formatClock(seconds);

  const submitChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    sendChatMessage(chatInput);
    setChatInput('');
  };

  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-gradient-to-b from-ink-900 via-[#13202e] to-black text-white" role="region" aria-label="Active voice call">
      {/* Floating reactions */}
      {reactions.length > 0 && (
        <div className="pointer-events-none fixed right-6 top-6 z-[80] flex flex-col items-end gap-2">
          {reactions.map((r) => (
            <span key={r.id} className="animate-fade-up rounded-full bg-white/15 px-3 py-1.5 text-xl backdrop-blur">
              {r.emoji}
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-6 text-center">
        {call.phase === 'active' ? (
          <div className="relative mb-5">
            <span
              className="absolute inset-0 rounded-full bg-teal-400/35 transition-transform duration-100"
              style={{ transform: `scale(${1 + combinedLevel * 0.35})` }}
            />
            <Avatar name={call.peerName} size="xl" />
          </div>
        ) : (
          <div className="mb-5 opacity-90">
            <Avatar name={call.peerName} size="xl" />
          </div>
        )}

        <div className="mb-2 flex flex-wrap items-center justify-center gap-2">
          <span className="rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-teal-300">
            {modeLabel}
          </span>
          {voiceMaskEnabled && !call.isDemo && call.phase !== 'ended' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/20 px-2.5 py-1 text-[11px] font-medium text-teal-200">
              <Shield size={11} /> Voice masked
            </span>
          )}
        </div>

        <h2 className="font-display text-3xl">{call.peerName}</h2>
        <p className="mt-2 flex items-center gap-2.5 text-teal-300">
          {call.phase === 'active' ? <VoiceBars level={combinedLevel} /> : <AudioWaveform size={18} className="animate-pulse" />}
          <span className="tabular-nums text-lg">{label}</span>
        </p>

        {call.phase === 'active' && callQuality && !call.isDemo && (
          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] text-white/80">
            <Wifi
              size={12}
              className={
                callQuality.rating === 'good'
                  ? 'text-emerald-400'
                  : callQuality.rating === 'fair'
                    ? 'text-amber-300'
                    : 'text-red-400'
              }
            />
            <span className="capitalize">{callQuality.rating}</span>
            {callQuality.rttMs !== null && <span>· {callQuality.rttMs} ms</span>}
            {callQuality.packetLossPct !== null && callQuality.packetLossPct > 0 && (
              <span>· {callQuality.packetLossPct}% loss</span>
            )}
          </div>
        )}

        {call.peerSummary && call.phase !== 'ended' && !chatOpen && <PeerSummaryCard summary={call.peerSummary} dark />}

        {call.phase === 'active' && call.peerSummary?.icebreaker && !chatOpen && (
          <div className="mt-3 flex max-w-sm items-start gap-2 rounded-2xl border border-teal-400/25 bg-teal-500/10 px-3.5 py-2.5 text-left text-xs text-teal-100">
            <Lightbulb size={15} className="mt-0.5 shrink-0 text-teal-300" />
            <span>{call.peerSummary.icebreaker}</span>
          </div>
        )}

        {/* Ephemeral P2P in-call chat panel */}
        {call.phase === 'active' && chatOpen && (
          <div className="mt-4 flex h-64 w-full max-w-sm flex-col rounded-2xl border border-white/15 bg-black/40 p-3 text-left backdrop-blur">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-xs font-semibold text-teal-300">Ephemeral P2P chat (not saved)</span>
              <button onClick={() => setChatOpen(false)} className="text-white/60 hover:text-white" aria-label="Close chat">
                <X size={15} />
              </button>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto py-2 text-xs">
              {chatMessages.length === 0 && (
                <p className="text-center text-white/40">Say hi or share a link — disappears when the call ends.</p>
              )}
              {chatMessages.map((m) => (
                <div key={m.id} className={cn('flex', m.sender === 'me' ? 'justify-end' : 'justify-start')}>
                  <span
                    className={cn(
                      'max-w-[80%] rounded-xl px-3 py-1.5',
                      m.sender === 'me' ? 'bg-teal-600 text-white' : 'bg-white/15 text-white/90'
                    )}
                  >
                    {m.text}
                  </span>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
            {(containsCrisisSignal(chatInput) || chatMessages.slice(-5).some((m) => containsCrisisSignal(m.text))) && (
              <div className="mb-1.5 flex items-center justify-between gap-2 rounded-lg border border-amber-400/35 bg-amber-500/20 px-2.5 py-1.5 text-[11px] text-amber-200">
                <span>Need urgent support? Free 24/7 helplines:</span>
                <button
                  type="button"
                  onClick={() => navigate('/crisis-support')}
                  className="font-semibold underline"
                >
                  Open
                </button>
              </div>
            )}
            <form onSubmit={submitChat} className="mt-1 flex gap-1.5">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type an ephemeral message…"
                className="flex-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-teal-400"
              />
              <button
                type="submit"
                disabled={!chatInput.trim()}
                aria-label="Send message"
                className="rounded-xl bg-teal-600 px-3 py-1.5 text-white disabled:opacity-40"
              >
                <Send size={13} />
              </button>
            </form>
          </div>
        )}

        {peerMuted && call.phase === 'active' && (
          <Badge tone="neutral" className="mt-3 bg-white/10 text-white/80">
            <MicOff size={12} /> Peer muted
          </Badge>
        )}

        {audioBlocked && !call.isDemo && call.phase !== 'ended' && (
          <button
            onClick={resumeAudio}
            className="mt-4 inline-flex items-center gap-2 rounded-full bg-teal-500 px-4 py-2 text-sm font-medium text-white shadow-lift transition-colors hover:bg-teal-400"
          >
            <Volume2 size={16} /> Tap to enable audio
          </button>
        )}

        {call.isDemo && (
          <div className="mt-4 max-w-sm rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
            <p className="flex items-center justify-center gap-2 font-medium">
              <ShieldAlert size={16} /> Demo call mode
            </p>
            <p className="mt-1 text-xs leading-relaxed text-amber-200/80">
              {call.error ?? 'Microphone unavailable.'} This is a simulated session for trying the flow — no live audio is being exchanged.
            </p>
          </div>
        )}

        {call.error && !call.isDemo && (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-red-500/15 px-4 py-2 text-sm text-red-300">
            <WifiOff size={14} /> {call.error}
          </div>
        )}

        {call.phase === 'ended' && lastEndedCall && (
          <div className="mt-6 w-full max-w-sm space-y-3">
            {lastEndedCall.isRandomMatch && (
              <div className="rounded-2xl border border-white/15 bg-white/8 p-4 text-sm">
                {stayConnected.status === 'connected' ? (
                  <p className="flex items-center justify-center gap-2 font-medium text-emerald-300">
                    <CheckCircle2 size={16} />
                    Added {stayConnected.peer.displayName} ({stayConnected.peer.voxaId}) to Contacts!
                  </p>
                ) : stayConnected.status === 'waiting' ? (
                  <p className="text-xs text-white/75">
                    Stay-connected request sent. Your identity is only revealed if {lastEndedCall.peerName} also taps Stay connected.
                  </p>
                ) : (
                  <>
                    {stayConnected.status === 'peer-requested' && (
                      <p className="mb-2 text-xs font-medium text-teal-300">
                        {lastEndedCall.peerName} would like to stay connected!
                      </p>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full border-white/25 bg-white/10 text-white hover:bg-white/20"
                      icon={<UserPlus size={15} />}
                      onClick={() => void requestStayConnected()}
                    >
                      Stay connected (mutual reveal)
                    </Button>
                  </>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                size="lg"
                icon={<Star size={16} />}
                onClick={() => {
                  const id = lastEndedCall.id;
                  dismissEndedPrompt();
                  navigate(`/sessions/${id}/feedback`);
                }}
              >
                Rate how it went
              </Button>
              <Button variant="ghost" className="text-white/70 hover:bg-white/10 hover:text-white" onClick={dismissEndedPrompt}>
                Dismiss
              </Button>
            </div>
          </div>
        )}
      </div>

      {call.phase !== 'ended' && (
        <div className="pb-10 pt-3">
          {call.phase === 'active' && (
            <div className="mb-4 flex items-center justify-center gap-2">
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => sendReaction(emoji)}
                  className="rounded-full bg-white/10 px-2.5 py-1 text-base transition-transform hover:scale-110 hover:bg-white/20"
                  aria-label={`Send ${emoji} reaction`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center justify-center gap-4">
            <button
              onClick={toggleMute}
              aria-pressed={isMuted}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={cn(
                'flex h-14 w-14 items-center justify-center rounded-full transition-colors',
                isMuted ? 'bg-white text-ink-900' : 'bg-white/10 text-white hover:bg-white/20'
              )}
            >
              {isMuted ? <MicOff size={22} /> : <Mic size={22} />}
            </button>
            <button
              onClick={() => void endCall()}
              aria-label="End call"
              className="flex h-16 w-16 items-center justify-center rounded-full bg-red-500 text-white shadow-lift transition-colors hover:bg-red-600"
            >
              <PhoneOff size={26} />
            </button>
            {call.phase === 'active' && (
              <>
                <button
                  onClick={() => setChatOpen((o) => !o)}
                  aria-label="Toggle in-call chat"
                  className={cn(
                    'relative flex h-14 w-14 items-center justify-center rounded-full transition-colors',
                    chatOpen ? 'bg-teal-600 text-white' : 'bg-white/10 text-white hover:bg-white/20'
                  )}
                >
                  <MessageSquare size={20} />
                  {unreadChat > 0 && !chatOpen && (
                    <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-amber-400" />
                  )}
                </button>
                {!call.isDemo && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!micMenuOpen && navigator.mediaDevices?.enumerateDevices) {
                          const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
                          const inputs = all.filter((d) => d.kind === 'audioinput');
                          setMicDevices(inputs);
                          if (inputs.length <= 1) {
                            await switchMicrophone();
                            return;
                          }
                        }
                        setMicMenuOpen((v) => !v);
                      }}
                      aria-label="Switch microphone or retry audio"
                      title="Switch mic / reconnect audio"
                      className="flex h-14 w-14 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                    >
                      <SlidersHorizontal size={19} />
                    </button>
                    {micMenuOpen && micDevices.length > 0 && (
                      <div className="absolute bottom-16 right-0 z-50 w-56 rounded-2xl border border-white/15 bg-ink-900 p-2 text-left shadow-lift">
                        <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/50">
                          Microphone Input
                        </p>
                        {micDevices.map((d, idx) => (
                          <button
                            key={d.deviceId || idx}
                            type="button"
                            onClick={() => {
                              setMicMenuOpen(false);
                              void switchMicrophone(d.deviceId || undefined);
                            }}
                            className="block w-full truncate rounded-xl px-2.5 py-2 text-xs text-white/90 hover:bg-white/10"
                          >
                            {d.label || `Microphone ${idx + 1}`}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
            {call.isRandomMatch && call.phase === 'ringing-outgoing' && (
              <button
                onClick={() => void skipCall()}
                aria-label="Skip and find next match"
                className="flex h-14 items-center gap-1.5 rounded-full bg-white/15 px-4 text-sm font-medium text-white transition-colors hover:bg-white/25"
              >
                <SkipForward size={18} /> Skip
              </button>
            )}
          </div>
          <p className="mt-4 text-center text-xs text-white/40">Calls are not recorded. Never share financial or identity documents.</p>
        </div>
      )}
    </div>
  );
}
