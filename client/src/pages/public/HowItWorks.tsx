import { Link } from 'react-router-dom';
import { MessageCircle, PhoneCall, CalendarCheck, ArrowRight, Ear, Stethoscope, Clock, ShieldCheck } from 'lucide-react';
import { PageHero } from '@/components/layout/PageHero';

const steps = [
  {
    icon: MessageCircle,
    title: '1 · Choose your conversation',
    body: 'After a quick sign-up, pick what would help most right now: someone who listens, support with college or career stress, relationships and loneliness, shared experiences, or professional mental-health support.',
    detail: 'These categories help us match you with the right people. They are not diagnoses and you never have to explain your history to get peer support.',
  },
  {
    icon: PhoneCall,
    title: '2 · Pick a person, connect by voice',
    body: 'Browse available listeners — with languages, topics they cover, and live availability — or request an instant match. For professional care, book a verified therapist at a time that works for you.',
    detail: 'Calls connect inside the app. Your phone number is never shared with the other person, and calls are not recorded.',
  },
  {
    icon: CalendarCheck,
    title: '3 · Talk, wrap up, and follow up',
    body: 'When the conversation has run its course, either person can end the call. Leave private feedback, book a follow-up session, or just close the app — no pressure, no streaks, no notifications nagging you.',
    detail: 'Your session history stays private to your account.',
  },
];

const faqs = [
  {
    q: 'Is peer support the same as therapy?',
    a: 'No. Peer listeners are trained, empathetic people — they are not clinicians. They cannot diagnose, prescribe medication, or provide treatment. If you need clinical care, use our professional directory of verified therapists.',
  },
  {
    q: 'What does it cost?',
    a: 'Peer support conversations on VOXA are free. Professional consultations are priced by each therapist and shown up front before you book — typically ₹800–₹2,500 per session.',
  },
  {
    q: 'Who knows my identity?',
    a: 'Listeners see a first name or an anonymous display name — never your email or phone number. Professionals see only what is needed for your session. Read our privacy policy for the full picture.',
  },
  {
    q: 'What if a call goes badly?',
    a: 'You can end any call instantly, block the person, and file a report from your session history. Safety-critical reports are escalated to human reviewers, and serious cases can lead to removal.',
  },
];

export default function HowItWorksPage() {
  return (
    <>
      <PageHero
        eyebrow="How it works"
        title="From “I need to talk” to a real conversation in under two minutes."
        subtitle="VOXA is built around one simple loop: choose the kind of conversation you need, connect with the right person over voice, and move on with your day feeling a little lighter."
      />

      <section className="container-voxa section-pad">
        <div className="grid gap-6 md:grid-cols-3">
          {steps.map((s) => (
            <div key={s.title} className="rounded-2xl border border-ink-900/8 bg-white p-6 shadow-soft">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                <s.icon size={20} />
              </span>
              <h2 className="mt-4 font-display text-lg text-ink-900">{s.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-500">{s.body}</p>
              <p className="mt-3 border-t border-ink-900/6 pt-3 text-xs leading-relaxed text-ink-300">{s.detail}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-ink-900/8 bg-white">
        <div className="container-voxa section-pad grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl bg-cream-50 p-8">
            <Ear size={26} className="text-teal-600" aria-hidden />
            <h2 className="mt-3 font-display text-2xl text-ink-900">Peer support path</h2>
            <ul className="mt-4 space-y-2.5 text-sm text-ink-500">
              <li className="flex gap-2"><Clock size={16} className="mt-0.5 shrink-0 text-teal-600" /> Available whenever listeners are online — often within minutes</li>
              <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-teal-600" /> Free, anonymous-friendly, non-clinical</li>
              <li className="flex gap-2"><PhoneCall size={16} className="mt-0.5 shrink-0 text-teal-600" /> Voice-first, up to ~30–45 minutes</li>
            </ul>
            <Link to="/register" className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-teal-700">
              Find a listener <ArrowRight size={15} />
            </Link>
          </div>
          <div className="rounded-2xl bg-ink-900 p-8 text-white">
            <Stethoscope size={26} className="text-teal-300" aria-hidden />
            <h2 className="mt-3 font-display text-2xl">Professional path</h2>
            <ul className="mt-4 space-y-2.5 text-sm text-white/70">
              <li className="flex gap-2"><Clock size={16} className="mt-0.5 shrink-0 text-teal-300" /> Scheduled appointments, typically 45 minutes</li>
              <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-teal-300" /> Licence-verified therapists and clinical psychologists</li>
              <li className="flex gap-2"><CalendarCheck size={16} className="mt-0.5 shrink-0 text-teal-300" /> Transparent per-session pricing in INR</li>
            </ul>
            <Link to="/professionals" className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-teal-300">
              Browse professionals <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </section>

      <section className="container-voxa section-pad">
        <h2 className="font-display text-2xl text-ink-900">Common questions</h2>
        <div className="mt-6 max-w-3xl space-y-3">
          {faqs.map((f) => (
            <details key={f.q} className="group rounded-2xl border border-ink-900/8 bg-white px-5 py-4 shadow-soft">
              <summary className="cursor-pointer list-none font-medium text-ink-900 marker:hidden">
                <span className="flex items-center justify-between gap-4">
                  {f.q}
                  <span className="text-ink-300 transition-transform group-open:rotate-45">+</span>
                </span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-ink-500">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
