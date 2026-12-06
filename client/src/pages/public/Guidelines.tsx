import { PageHero, ProseSection } from '@/components/layout/PageHero';
import { HeartHandshake, ShieldCheck, Ear, Ban, Lock } from 'lucide-react';

const rules = [
  {
    icon: HeartHandshake,
    title: 'Respect the person on the other side',
    body: 'Listen without judgment. No harassment, hate speech, bullying, sexual advances, or discriminatory behaviour — toward listeners, members, or professionals.',
  },
  {
    icon: Ear,
    title: 'Listen, do not diagnose',
    body: 'Peer listeners never diagnose conditions, recommend or discourage medication, or present themselves as clinicians. “Have you considered speaking to a professional?” is always within scope. “You have anxiety” is not.',
  },
  {
    icon: Lock,
    title: 'Keep conversations private',
    body: 'What is said on a call stays on the call. Do not record sessions, share identifying details you hear, or discuss another person’s story elsewhere. Breaking this is a serious violation.',
  },
  {
    icon: Ban,
    title: 'No exploitation',
    body: 'No soliciting money, services, contact details, or relationships; no marketing, recruiting, or pushing ideology. No impersonation of professionals you are not.',
  },
  {
    icon: ShieldCheck,
    title: 'Escalate danger',
    body: 'If someone may be in immediate danger, encourage them to contact emergency services (112) or a crisis helpline (Tele-MANAS 14416), and report the session. Do not promise intervention you cannot deliver.',
  },
];

export default function GuidelinesPage() {
  return (
    <>
      <PageHero
        eyebrow="Community guidelines"
        title="How we treat each other here."
        subtitle="These rules apply to everyone on VOXA — members, listeners, and professionals. They are enforced by human review."
      />
      <section className="container-voxa section-pad">
        <div className="grid gap-5 md:grid-cols-2">
          {rules.map((r) => (
            <div key={r.title} className="rounded-2xl border border-ink-900/8 bg-white p-6 shadow-soft">
              <r.icon size={22} className="text-teal-600" aria-hidden />
              <h2 className="mt-3 font-display text-lg text-ink-900">{r.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-500">{r.body}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 max-w-3xl space-y-4 text-[15px] leading-relaxed text-ink-700">
          <h2 className="font-display text-2xl text-ink-900">What happens when rules are broken</h2>
          <p>
            Reports are reviewed by our safety team with the session context. Outcomes range from a warning, to
            suspension of listener or professional privileges, to permanent removal. Urgent safety cases are
            prioritised. Decisions on professional verification can be appealed through support.
          </p>
          <p>
            We act on patterns as well as single incidents — a series of smaller violations is treated as seriously
            as a single grave one.
          </p>
        </div>
      </section>
    </>
  );
}
