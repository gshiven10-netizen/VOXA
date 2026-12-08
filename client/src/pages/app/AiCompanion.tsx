import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Bot,
  HeartHandshake,
  Mic,
  MicOff,
  PhoneCall,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/useToast';
import { Badge, Button, Card, Input, PageLoader } from '@/components/ui';
import { BreathingWidget } from '@/components/ui/BreathingWidget';

type AiProviderMode = 'gemini' | 'openai' | 'fallback';

type AiAction =
  | { type: 'NAVIGATE'; label: string; to: string; subtitle?: string }
  | { type: 'BREATHING'; label: string; mode: '478' | 'box' }
  | {
      type: 'HELPLINES';
      label: string;
      resources: Array<{
        id: string;
        organization: string;
        helplineNumber: string;
        operatingHours: string;
        region: string;
      }>;
    }
  | { type: 'MOOD_LOGGED'; label: string; mood: string; score: number; phase: string };

interface AiMessageItem {
  id: string;
  role: 'user' | 'assistant' | string;
  content: string;
  actions?: AiAction[] | null;
  createdAt: string;
}

interface CompanionGetResponse {
  providerMode: AiProviderMode;
  model: string;
  messages: AiMessageItem[];
}

interface CompanionPostResponse {
  reply: string;
  toolCalls: Array<{ tool: string; summary: string }>;
  actions: AiAction[];
  providerMode: AiProviderMode;
  model: string;
  crisisDetected: boolean;
  userMessage: AiMessageItem;
  assistantMessage: AiMessageItem;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

const STARTER_PROMPTS = [
  "I'm feeling anxious right now and want to calm down",
  'Find an open Audio Circle I can join tonight',
  'Log my mood as stressed (2/5) before talking',
  'Show me peer listeners or crisis support options',
];

const modeBadgeLabel: Record<AiProviderMode, { label: string; tone: 'teal' | 'lavender' | 'neutral' }> = {
  gemini: { label: 'Gemini Agentic LLM', tone: 'teal' },
  openai: { label: 'OpenAI Agentic LLM', tone: 'teal' },
  fallback: { label: 'VOXA Agentic Engine', tone: 'lavender' },
};

export default function AiCompanionPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [voiceSpeak, setVoiceSpeak] = useState(false);
  const [listeningMic, setListeningMic] = useState(false);
  const [openBreathingIds, setOpenBreathingIds] = useState<Record<string, boolean>>({});
  const [lastToolRuns, setLastToolRuns] = useState<Array<{ tool: string; summary: string }>>([]);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['ai', 'companion'],
    queryFn: () => api<CompanionGetResponse>('/api/v1/ai/companion'),
  });

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [data?.messages?.length, sending]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speakText = (text: string) => {
    if (!voiceSpeak || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.96;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  };

  const toggleMic = () => {
    if (listeningMic) {
      recognitionRef.current?.stop();
      setListeningMic(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      toast('Voice dictation is not supported in this browser. Type your message below.', 'info');
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setDraft((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => {
      setListeningMic(false);
    };
    rec.onend = () => {
      setListeningMic(false);
    };
    recognitionRef.current = rec;
    setListeningMic(true);
    rec.start();
  };

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? draft).trim();
    if (!content || sending) return;
    setSending(true);
    if (!textOverride) setDraft('');

    try {
      const res = await api<CompanionPostResponse>('/api/v1/ai/companion', {
        method: 'POST',
        body: { message: content },
      });
      setLastToolRuns(res.toolCalls || []);
      if (res.actions?.some((a) => a.type === 'BREATHING') && res.assistantMessage?.id) {
        setOpenBreathingIds((prev) => ({ ...prev, [res.assistantMessage.id]: true }));
      }
      if (res.actions?.some((a) => a.type === 'MOOD_LOGGED')) {
        void queryClient.invalidateQueries({ queryKey: ['user', 'moods'] });
        void queryClient.invalidateQueries({ queryKey: ['ai', 'mood-insights'] });
      }
      void queryClient.invalidateQueries({ queryKey: ['ai', 'companion'] });
      speakText(res.reply);
    } catch (err) {
      if (!textOverride) setDraft(content);
      toast(err instanceof Error ? err.message : 'Could not reach VOXA AI Companion.', 'error');
    } finally {
      setSending(false);
    }
  };

  const clearHistory = async () => {
    try {
      await api('/api/v1/ai/companion', { method: 'DELETE' });
      setLastToolRuns([]);
      void queryClient.invalidateQueries({ queryKey: ['ai', 'companion'] });
      toast('Conversation cleared.', 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not clear chat.', 'error');
    }
  };

  if (isLoading) return <PageLoader />;

  const messages = data?.messages ?? [];
  const providerMeta = modeBadgeLabel[data?.providerMode || 'fallback'];

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="flex items-center gap-2 font-display text-3xl text-ink-900">
              <Sparkles size={24} className="text-teal-600" /> VOXA AI Companion
            </h1>
            <Badge tone={providerMeta.tone}>{providerMeta.label}</Badge>
          </div>
          <p className="mt-1 text-sm text-ink-500">
            24/7 empathetic check-ins that can log your mood, launch breathing resets, and connect you to live VOXA support.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={voiceSpeak ? 'primary' : 'outline'}
            icon={voiceSpeak ? <Volume2 size={14} /> : <VolumeX size={14} />}
            onClick={() => {
              const next = !voiceSpeak;
              setVoiceSpeak(next);
              if (!next && 'speechSynthesis' in window) window.speechSynthesis.cancel();
            }}
            title="Read assistant replies aloud"
          >
            {voiceSpeak ? 'Voice on' : 'Voice off'}
          </Button>
          {messages.length > 0 && (
            <Button
              size="sm"
              variant="ghost"
              icon={<Trash2 size={14} />}
              onClick={() => void clearHistory()}
            >
              Clear
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
        <ShieldAlert size={16} className="mt-0.5 shrink-0 text-amber-700" />
        <p>
          <strong>AI Peer-Support Disclosure:</strong> VOXA Companion is an automated AI helper, not a licensed therapist or emergency service. In immediate crisis, visit{' '}
          <Link to="/crisis-support" className="font-semibold underline">
            Crisis Support
          </Link>{' '}
          or call your local emergency helpline.
        </p>
      </div>

      <Card className="flex min-h-[460px] flex-col overflow-hidden">
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.length === 0 ? (
            <div className="mx-auto max-w-xl py-8 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
                <Bot size={28} />
              </div>
              <h2 className="mt-4 font-display text-xl text-ink-900">
                What&apos;s on your mind right now?
              </h2>
              <p className="mt-1.5 text-sm text-ink-500">
                You can talk openly, speak via microphone, or ask me to log your mood, open a breathing exercise, or check live Audio Circles.
              </p>
              <div className="mt-5 grid gap-2 sm:grid-cols-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="rounded-xl border border-ink-900/10 bg-cream-50 px-3.5 py-2.5 text-left text-xs font-medium text-ink-700 transition hover:border-teal-500/40 hover:bg-teal-50/60"
                  >
                    “{prompt}”
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => {
              const isUser = m.role === 'user';
              const actions = Array.isArray(m.actions) ? m.actions : [];

              return (
                <div key={m.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      isUser
                        ? 'bg-teal-700 text-white'
                        : 'border border-ink-900/10 bg-cream-50 text-ink-800'
                    }`}
                  >
                    {m.content}
                  </div>

                  {!isUser && actions.length > 0 && (
                    <div className="mt-2.5 w-full max-w-[90%] space-y-2.5">
                      {actions.map((action, idx) => {
                        if (action.type === 'HELPLINES') {
                          return (
                            <div
                              key={`${m.id}-hl-${idx}`}
                              className="rounded-xl border border-red-200 bg-red-50/70 p-3.5 text-xs text-red-950"
                            >
                              <p className="mb-2 flex items-center gap-1.5 font-semibold text-red-800">
                                <PhoneCall size={14} /> Immediate Support Helplines
                              </p>
                              <div className="grid gap-2 sm:grid-cols-2">
                                {action.resources.map((r) => (
                                  <div
                                    key={r.id}
                                    className="rounded-lg border border-red-200/80 bg-white px-3 py-2"
                                  >
                                    <p className="font-semibold text-ink-900">{r.organization}</p>
                                    <a
                                      href={`tel:${r.helplineNumber.replace(/[^+\d]/g, '')}`}
                                      className="mt-0.5 inline-block font-mono text-sm font-bold text-red-700 underline"
                                    >
                                      {r.helplineNumber}
                                    </a>
                                    <p className="text-[11px] text-ink-500">
                                      {r.operatingHours} · {r.region}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        }

                        if (action.type === 'BREATHING') {
                          const isOpen = !!openBreathingIds[m.id];
                          return (
                            <div key={`${m.id}-br-${idx}`} className="space-y-2">
                              <Button
                                size="sm"
                                variant="outline"
                                icon={<Wind size={14} />}
                                onClick={() =>
                                  setOpenBreathingIds((prev) => ({ ...prev, [m.id]: !isOpen }))
                                }
                              >
                                {isOpen ? 'Hide breathing guide' : action.label}
                              </Button>
                              {isOpen && (
                                <div className="max-w-md">
                                  <BreathingWidget compact />
                                </div>
                              )}
                            </div>
                          );
                        }

                        if (action.type === 'MOOD_LOGGED') {
                          return (
                            <Link
                              key={`${m.id}-md-${idx}`}
                              to="/history"
                              className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100"
                            >
                              <HeartHandshake size={13} /> {action.label} · View mood timeline
                            </Link>
                          );
                        }

                        if (action.type === 'NAVIGATE') {
                          return (
                            <Link
                              key={`${m.id}-nav-${idx}`}
                              to={action.to}
                              className="mr-2 inline-flex items-center gap-1.5 rounded-xl border border-ink-900/12 bg-white px-3 py-2 text-xs font-semibold text-ink-800 transition hover:border-teal-500 hover:text-teal-800"
                            >
                              <span>{action.label}</span>
                              {action.subtitle && (
                                <span className="font-normal text-ink-400">· {action.subtitle}</span>
                              )}
                              <ArrowUpRight size={13} />
                            </Link>
                          );
                        }

                        return null;
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex items-start">
              <div className="rounded-2xl border border-ink-900/10 bg-cream-50 px-4 py-2.5 text-xs text-ink-500">
                VOXA Companion is thinking and checking live support tools…
              </div>
            </div>
          )}
          <div ref={threadEndRef} />
        </div>

        {lastToolRuns.length > 0 && (
          <div className="border-t border-ink-900/8 bg-cream-50/80 px-4 py-2 text-[11px] text-ink-500">
            <span className="font-semibold text-ink-700">Agent actions taken:</span>{' '}
            {lastToolRuns.map((t) => `${t.tool} (${t.summary})`).join(' · ')}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="flex items-center gap-2 border-t border-ink-900/10 bg-white p-3"
        >
          <Button
            type="button"
            size="sm"
            variant={listeningMic ? 'primary' : 'outline'}
            icon={listeningMic ? <MicOff size={15} /> : <Mic size={15} />}
            onClick={toggleMic}
            aria-label={listeningMic ? 'Stop voice dictation' : 'Start voice dictation'}
            title={listeningMic ? 'Listening… click to stop' : 'Speak your message'}
          />
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Share how you're feeling, ask for a circle, or say log my mood..."
            disabled={sending}
            aria-label="Message VOXA AI Companion"
          />
          <Button type="submit" icon={<Send size={15} />} disabled={sending || !draft.trim()}>
            Send
          </Button>
        </form>
      </Card>
    </div>
  );
}
