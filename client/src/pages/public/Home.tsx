import { Link, Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import {
  ArrowRight,
  Ear,
  GraduationCap,
  HeartHandshake,
  Stethoscope,
  ShieldCheck,
  Lock,
  Flag,
  Phone,
  BadgeCheck,
  Users,
  MessageCircle,
  CalendarCheck,
  PhoneCall,
  Languages,
  Star,
} from 'lucide-react';
import { api } from '@/lib/api';
import type { PersonCard, SupportCategory } from '@/types';
import { Avatar, Badge, Card } from '@/components/ui';
import { formatINR } from '@/lib/utils';

function HeroVisual() {
  return (
    <div className="relative mx-auto w-full max-w-sm" aria-hidden>
      {/* Call card */}
      <div className="relative z-10 rounded-3xl bg-ink-900 p-6 shadow-lift">
        <div className="flex items-center gap-3">
          <Avatar name="Tanvi D" size="lg" />
          <div className="flex-1">
            <p className="font-medium text-white">Tanvi D.</p>
            <p className="text-xs text-teal-300">Peer listener · Hindi, English</p>
          </div>
          <div className="flex h-8 items-end gap-1 px-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <span key={i} className="w-1 origin-bottom rounded-full bg-teal-400 animate-voice-bounce" style={{ height: '100%', animationDelay: `${i * 0.15}s` }} />
            ))}
          </div>
        </div>
        <div className="mt-6 flex items-center justify-between rounded-2xl bg-white/8 px-4 py-3">
          <span className="text-sm text-white/70">Session · 12:47</span>
          <span className="flex items-center gap-2 text-xs text-teal-300">
            <Lock size={12} /> End-to-end media
          </span>
        </div>
      </div>

      {/* Floating accent cards */}
      <div className="absolute -left-10 top-16 z-0 rounded-2xl border border-ink-900/8 bg-white px-4 py-3 shadow-soft">
        <div className="flex items-center gap-2">
          <BadgeCheck size={16} className="text-teal-600" />
          <div>
            <p className="text-xs font-semibold text-ink-900">Verified professional</p>
            <p className="text-[10px] text-ink-300">RCI licence checked</p>
          </div>
        </div>
      </div>
      <div className="absolute -right-8 bottom-20 z-20 rounded-2xl border border-ink-900/8 bg-white px-4 py-3 shadow-soft">
        <p className="text-xs font-semibold text-ink-900">Anonymity by default</p>
        <p className="text-[10px] text-ink-300">Your name stays yours</p>
      </div>

      {/* Background blob */}
      <div className="absolute inset-x-8 -bottom-6 h-40 rounded-[3rem] bg-gradient-to-br from-lavender-100 via-teal-50 to-peach-100 blur-2xl opacity-80" />
    </div>
  );
}

const categoryCards = [
  {
    icon: Ear,
    title: 'Peer Support',
    desc: 'Talk with a trained listener who gets it. Free, human, non-judgmental conversations whenever you need to be heard.',
    href: '/explore',
    accent: 'bg-teal-50 text-teal-700',
  },
  {
    icon: Users,
    title: 'Community Conversations',
    desc: 'Consent-based conversations with people navigating similar things — loneliness, college stress, big transitions.',
    href: '/explore',
    accent: 'bg-lavender-100 text-lavender-500',
  },
  {
    icon: Stethoscope,
    title: 'Professional Therapy',
    desc: 'Book verified, licensed therapists and clinical psychologists for structured, confidential consultations.',
    href: '/professionals',
    accent: 'bg-peach-100 text-peach-500',
  },
];

const steps = [
  {
    icon: MessageCircle,
    title: 'Choose your conversation',
    desc: 'Tell us what kind of support you are looking for — no forms about your history, no diagnosis, no labels.',
  },
  {
    icon: PhoneCall,
    title: 'Match and connect over voice',
    desc: 'Pick an available listener or book a professional. Connect in a private voice call in a couple of taps.',
  },
  {
    icon: CalendarCheck,
    title: 'Feel heard, on your terms',
    desc: 'End the call whenever you are ready. Leave feedback, book follow-ups, or simply close the app.',
  },
];

const trustPoints = [
  {
    icon: Lock,
    title: 'Private by design',
    desc: 'Voice media flows directly between the two people on the call. We do not record calls, and your phone number is never shared.',
  },
  {
    icon: ShieldCheck,
    title: 'Verified professionals',
    desc: 'Every therapist is licence-checked and verified by our team before they can accept a single booking.',
  },
  {
    icon: Flag,
    title: 'Report and block, always',
    desc: 'One tap to end a call, report misconduct, or block someone. Safety cases are reviewed by humans, not bots.',
  },
  {
    icon: Ear,
    title: 'What peer support is not',
    desc: 'Listeners are caring humans, not clinicians. They do not diagnose, prescribe, or replace professional care.',
  },
];

function FeaturedPersonCard({ person, kind }: { person: PersonCard; kind: 'listener' | 'pro' }) {
  return (
    <Card className="p-5">
      <div className="flex items-start gap-4">
        <Avatar name={person.displayName} online={person.isOnline} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate font-medium text-ink-900">{person.displayName}</p>
            {kind === 'pro' ? (
              person.isVerified ? (
                <Badge tone="teal">
                  <BadgeCheck size={12} /> Verified
                </Badge>
              ) : (
                <Badge tone="amber">Verification pending</Badge>
              )
            ) : person.isApproved ? (
              <Badge tone="teal">Trained listener</Badge>
            ) : null}
          </div>
          {kind === 'pro' && <p className="text-xs text-ink-500">{person.title}</p>}
          <p className="mt-1.5 line-clamp-2 text-sm text-ink-500">{person.bio}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-300">
            <span className="flex items-center gap-1">
              <Languages size={12} /> {person.languages.slice(0, 2).join(', ')}
            </span>
            {person.rating !== null && person.ratingCount > 0 && (
              <span className="flex items-center gap-1">
                <Star size={12} className="text-amber-500" /> {person.rating.toFixed(1)} ({person.ratingCount})
              </span>
            )}
            {person.price !== null && (
              <span className="font-medium text-teal-700">
                {formatINR(person.price, person.currency)} / {person.sessionDurationMins}m
              </span>
            )}
            {person.price === null && <span className="font-medium text-teal-700">Free</span>}
          </div>
        </div>
      </div>
    </Card>
  );
}

export default function HomePage() {
  const { user, loading } = useAuth();
  const { data: listeners } = useQuery({
    queryKey: ['public', 'featured-listeners'],
    queryFn: () => api<{ items: PersonCard[] }>('/api/v1/listeners?pageSize=2'),
  });
  const { data: professionals } = useQuery({
    queryKey: ['public', 'featured-professionals'],
    queryFn: () => api<{ items: PersonCard[] }>('/api/v1/professionals?pageSize=2'),
  });
  const { data: categories } = useQuery({
    queryKey: ['public', 'categories'],
    queryFn: () => api<SupportCategory[]>('/api/v1/categories'),
  });

  if (!loading && user) {
    return <Navigate to={user.role === 'ADMIN' ? '/admin' : '/dashboard'} replace />;
  }

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(60% 50% at 80% 0%, rgba(155,133,196,0.14), transparent), radial-gradient(50% 45% at 10% 10%, rgba(53,145,135,0.12), transparent)',
          }}
        />
        <div className="container-voxa section-pad relative">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div className="animate-fade-up">
              <Badge tone="teal" className="mb-5">
                <Phone size={12} /> Voice-first support, designed for India
              </Badge>
              <h1 className="font-display text-4xl font-medium leading-[1.1] tracking-tight text-ink-900 sm:text-5xl lg:text-[3.4rem]">
                A conversation can <span className="italic text-teal-700">change</span> how you feel.
              </h1>
              <p className="mt-5 max-w-lg text-base leading-relaxed text-ink-500 sm:text-lg">
                Sometimes you just need a person. Connect with a trained peer listener for free, or book a
                verified therapist — privately, over a voice call, in your language.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link
                  to="/register"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-teal-600 px-7 text-base font-medium text-white shadow-soft transition-colors hover:bg-teal-700"
                >
                  Find someone to talk to <ArrowRight size={18} />
                </Link>
                <Link
                  to="/how-it-works"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-ink-900/15 bg-white px-7 text-base font-medium text-ink-900 transition-colors hover:border-teal-500/50 hover:text-teal-700"
                >
                  Explore how it works
                </Link>
              </div>
              <p className="mt-5 text-xs text-ink-300">
                No diagnosis required. No long forms. Your identity stays private.
              </p>
            </div>
            <div className="animate-fade-up" style={{ animationDelay: '120ms' }}>
              <HeroVisual />
            </div>
          </div>
        </div>
      </section>

      {/* Categories */}
      <section className="border-t border-ink-900/8 bg-white" aria-labelledby="categories-heading">
        <div className="container-voxa section-pad">
          <h2 id="categories-heading" className="text-center font-display text-3xl text-ink-900">
            Three ways to be heard
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-ink-500">
            Different moments need different kinds of support. Pick what fits yours — you can always change later.
          </p>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {categoryCards.map((c) => (
              <Link
                key={c.title}
                to={c.href}
                className="group rounded-2xl border border-ink-900/8 bg-cream-50 p-6 shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lift"
              >
                <span className={`inline-flex h-12 w-12 items-center justify-center rounded-xl ${c.accent}`}>
                  <c.icon size={22} />
                </span>
                <h3 className="mt-4 font-display text-xl text-ink-900">{c.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-500">{c.desc}</p>
                <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-teal-700">
                  Learn more <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="border-t border-ink-900/8" aria-labelledby="how-heading">
        <div className="container-voxa section-pad">
          <h2 id="how-heading" className="text-center font-display text-3xl text-ink-900">
            Simple from the first hello
          </h2>
          <div className="mt-12 grid gap-8 md:grid-cols-3">
            {steps.map((s, i) => (
              <div key={s.title} className="relative">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-teal-600 font-display text-lg text-white">
                    {i + 1}
                  </span>
                  <s.icon size={20} className="text-teal-600" aria-hidden />
                </div>
                <h3 className="mt-4 font-display text-xl text-ink-900">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-500">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Trust & safety */}
      <section className="border-t border-ink-900/8 bg-ink-900" aria-labelledby="trust-heading">
        <div className="container-voxa section-pad">
          <h2 id="trust-heading" className="text-center font-display text-3xl text-white">
            Trust is the product
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-white/60">
            Connection only helps when it is safe. These commitments are built into the platform, not bolted on.
          </p>
          <div className="mt-12 grid gap-5 sm:grid-cols-2">
            {trustPoints.map((t) => (
              <div key={t.title} className="rounded-2xl bg-white/6 p-6 ring-1 ring-white/10">
                <t.icon size={22} className="text-teal-300" aria-hidden />
                <h3 className="mt-3 font-display text-lg text-white">{t.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/60">{t.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Featured people (live DB data) */}
      <section className="border-t border-ink-900/8 bg-white" aria-labelledby="featured-heading">
        <div className="container-voxa section-pad">
          <h2 id="featured-heading" className="text-center font-display text-3xl text-ink-900">
            People you could talk to today
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-ink-500">
            Real listeners and professionals currently on the platform.
          </p>

          {(listeners?.items ?? []).length > 0 && (
            <div className="mt-10">
              <div className="mb-4 flex items-center gap-3">
                <h3 className="font-display text-xl text-ink-900">Peer listeners</h3>
                <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-700">Free · non-clinical support</span>
              </div>
              <div className="grid gap-5 lg:grid-cols-2">
                {(listeners?.items ?? []).map((l) => (
                  <FeaturedPersonCard key={l.id} person={l} kind="listener" />
                ))}
              </div>
            </div>
          )}

          {(professionals?.items ?? []).length > 0 && (
            <div className="mt-12">
              <div className="mb-4 flex items-center gap-3">
                <h3 className="font-display text-xl text-ink-900">Verified professionals</h3>
                <span className="rounded-full bg-peach-100 px-3 py-1 text-xs font-medium text-peach-500">Clinical care · paid sessions</span>
              </div>
              <div className="grid gap-5 lg:grid-cols-2">
                {(professionals?.items ?? []).map((p) => (
                  <FeaturedPersonCard key={p.id} person={p} kind="pro" />
                ))}
              </div>
            </div>
          )}

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link to="/explore" className="inline-flex items-center gap-2 text-sm font-medium text-teal-700 hover:text-teal-600">
              Browse all listeners <ArrowRight size={15} />
            </Link>
            <Link to="/professionals" className="inline-flex items-center gap-2 text-sm font-medium text-teal-700 hover:text-teal-600">
              Browse all professionals <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </section>

      {/* Categories strip */}
      {categories && categories.length > 0 && (
        <section className="border-t border-ink-900/8" aria-label="Support categories">
          <div className="container-voxa py-12">
            <div className="flex flex-wrap justify-center gap-2.5">
              {categories.map((c) => {
                const icons: Record<string, typeof Ear> = {
                  Ear,
                  GraduationCap,
                  HeartHandshake,
                  Users,
                  Stethoscope,
                };
                const Icon = icons[c.iconName] ?? Ear;
                return (
                  <Link
                    key={c.id}
                    to="/register"
                    className="inline-flex items-center gap-2 rounded-full border border-ink-900/10 bg-white px-4 py-2 text-sm text-ink-700 transition-colors hover:border-teal-500/50 hover:text-teal-700"
                  >
                    <Icon size={15} className="text-teal-600" />
                    {c.name}
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Crisis strip */}
      <section className="border-t border-ink-900/8 bg-peach-100/60" aria-label="Crisis support">
        <div className="container-voxa flex flex-col items-start gap-3 py-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-ink-700">
            <strong className="font-semibold">In immediate distress?</strong> Tele-MANAS (Govt of India): 14416 — free, 24/7, 20+ languages.
          </p>
          <Link to="/crisis-support" className="shrink-0 text-sm font-medium text-teal-700 hover:text-teal-600">
            View crisis resources →
          </Link>
        </div>
      </section>

      {/* CTA */}
      <section className="bg-white">
        <div className="container-voxa section-pad text-center">
          <h2 className="mx-auto max-w-2xl font-display text-3xl text-ink-900 sm:text-4xl">
            You do not have to carry it alone.
          </h2>
          <p className="mx-auto mt-4 max-w-lg text-ink-500">
            A voice on the other side is a few taps away. Free peer support, always. Professional help, when you want it.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link
              to="/register"
              className="inline-flex h-12 items-center justify-center rounded-xl bg-teal-600 px-8 text-base font-medium text-white shadow-soft hover:bg-teal-700"
            >
              Get started — it is free
            </Link>
            <Link
              to="/professionals"
              className="inline-flex h-12 items-center justify-center rounded-xl border border-ink-900/15 px-8 text-base font-medium text-ink-900 hover:border-teal-500/50 hover:text-teal-700"
            >
              Browse professionals
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
