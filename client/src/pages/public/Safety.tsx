import { Link } from 'react-router-dom';
import { Lock, UserCheck, Flag, Ban, PhoneOff, FileText, ShieldAlert, Phone } from 'lucide-react';
import { PageHero } from '@/components/layout/PageHero';

const pillars = [
  {
    icon: Lock,
    title: 'What we store — and what we do not',
    points: [
      'Voice media flows directly between the two call participants; VOXA servers only relay connection signals.',
      'Calls are not recorded. We do not keep transcripts.',
      'Listeners see an anonymous display name — never your email or phone number.',
      'Session metadata (times, durations) is kept for your history and safety review, restricted to your account.',
    ],
  },
  {
    icon: UserCheck,
    title: 'Who is on the platform',
    points: [
      'Peer listeners complete onboarding and acknowledge listener guidelines before taking calls.',
      'Professionals submit licence and registration credentials that our team verifies before bookings open.',
      'No one can appear as a “verified therapist” without completing verification. Listeners are never labelled as clinicians.',
    ],
  },
  {
    icon: Flag,
    title: 'Your controls at all times',
    points: [
      'End any call instantly with one tap — no explanation needed.',
      'Block any user from contacting or matching with you again.',
      'Report harassment, clinical violations, fraud, or safety concerns from your session history.',
      'Reports are reviewed by humans; safety-critical reports are escalated and tracked as safety cases.',
    ],
  },
  {
    icon: ShieldAlert,
    title: 'Honest limits',
    points: [
      'VOXA is not an emergency service. If you may be in immediate danger, contact local emergency services (112 in India) or a crisis helpline.',
      'Anonymity has limits: we process account, technical, billing, and safety-related information, as described in our privacy policy.',
      'Peer support does not replace professional diagnosis or treatment.',
    ],
  },
];

export default function SafetyPage() {
  return (
    <>
      <PageHero
        eyebrow="Safety & privacy"
        title="Safety is designed in, not promised."
        subtitle="Everything below is how the platform actually behaves — not aspirational marketing."
      />
      <section className="container-voxa section-pad">
        <div className="grid gap-6 md:grid-cols-2">
          {pillars.map((p) => (
            <div key={p.title} className="rounded-2xl border border-ink-900/8 bg-white p-6 shadow-soft">
              <p.icon size={22} className="text-teal-600" aria-hidden />
              <h2 className="mt-3 font-display text-xl text-ink-900">{p.title}</h2>
              <ul className="mt-3 space-y-2.5">
                {p.points.map((pt) => (
                  <li key={pt} className="flex gap-2.5 text-sm leading-relaxed text-ink-500">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-teal-500" aria-hidden />
                    {pt}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          <div className="flex items-center gap-3 rounded-2xl bg-cream-50 p-4">
            <PhoneOff className="shrink-0 text-teal-600" size={20} aria-hidden />
            <p className="text-sm text-ink-700">One tap ends any call</p>
          </div>
          <div className="flex items-center gap-3 rounded-2xl bg-cream-50 p-4">
            <Ban className="shrink-0 text-teal-600" size={20} aria-hidden />
            <p className="text-sm text-ink-700">Blocking works in both directions</p>
          </div>
          <div className="flex items-center gap-3 rounded-2xl bg-cream-50 p-4">
            <FileText className="shrink-0 text-teal-600" size={20} aria-hidden />
            <p className="text-sm text-ink-700">Clear retention & deletion policies</p>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start gap-4 rounded-2xl bg-peach-100/70 p-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-start gap-2.5 text-sm text-ink-700">
            <Phone size={18} className="mt-0.5 shrink-0 text-peach-500" />
            <span>
              <strong>In an emergency, call 112 (India).</strong> Tele-MANAS 24/7 helpline: 14416. VOXA is not an emergency service.
            </span>
          </p>
          <Link to="/crisis-support" className="shrink-0 rounded-xl bg-ink-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-ink-700">
            Crisis resources
          </Link>
        </div>

        <div className="mt-6 text-sm text-ink-500">
          Read the full <Link to="/privacy" className="font-medium text-teal-700 hover:underline">privacy policy</Link> and{' '}
          <Link to="/community-guidelines" className="font-medium text-teal-700 hover:underline">community guidelines</Link>.
        </div>
      </section>
    </>
  );
}
