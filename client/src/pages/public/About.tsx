import { Link } from 'react-router-dom';
import { HeartHandshake, ShieldCheck, Ear, Languages, Sparkles } from 'lucide-react';
import { PageHero } from '@/components/layout/PageHero';

const values = [
  { icon: HeartHandshake, title: 'Human first', body: 'Technology is the bridge, not the destination. Every design choice optimizes for genuine human connection.' },
  { icon: ShieldCheck, title: 'Trust over growth', body: 'We would rather grow slowly with verified, safe connections than fast with risky ones.' },
  { icon: Ear, title: 'Listening is powerful', body: 'Being truly heard — without judgment — is therapeutic in itself. Peer support is real support.' },
  { icon: Languages, title: 'Built for India', body: 'English and Hindi today, with an architecture ready for more Indian languages. Pricing in rupees.' },
  { icon: Sparkles, title: 'Calm by default', body: 'No dark patterns, no engagement streaks, no notification spam. You come when you need us.' },
];

export default function AboutPage() {
  return (
    <>
      <PageHero
        eyebrow="About"
        title="VOXA exists because everyone deserves to be heard."
        subtitle="We are building the simplest possible path between “I need to talk to someone” and an actual human conversation — with the trust, safety, and clinical rigor that moment deserves."
      />
      <section className="container-voxa section-pad">
        <div className="max-w-3xl space-y-5 text-[15px] leading-relaxed text-ink-700">
          <p>
            VOXA started with a simple observation: the hardest part of getting support is not the conversation —
            it is everything before it. Finding someone trustworthy, working up the courage to book an
            appointment two weeks out, wondering whether you are “serious enough” to need help.
          </p>
          <p>
            We are changing that. VOXA is a voice-first platform where you can talk to a trained peer listener
            in minutes, free — or book a verified, licensed professional when you need clinical care. Voice, not
            text, because tone carries what typing cannot. Privacy by default, because vulnerability needs safety.
          </p>
          <p>
            We are deliberately honest about what we are: peer listeners are not therapists, VOXA is not an
            emergency service, and no algorithm replaces human judgment. What we promise is real people,
            real conversations, and a product that respects you.
          </p>
        </div>
      </section>
      <section className="border-t border-ink-900/8 bg-white">
        <div className="container-voxa section-pad">
          <h2 className="font-display text-2xl text-ink-900">What we believe</h2>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {values.map((v) => (
              <div key={v.title} className="rounded-2xl border border-ink-900/8 bg-cream-50 p-6">
                <v.icon size={22} className="text-teal-600" aria-hidden />
                <h3 className="mt-3 font-display text-lg text-ink-900">{v.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-500">{v.body}</p>
              </div>
            ))}
          </div>
          <div className="mt-10 rounded-2xl bg-ink-900 p-8 text-center">
            <p className="mx-auto max-w-xl text-white/80">
              Whether you stay for one conversation or a hundred — we are glad you reached out.
            </p>
            <Link to="/register" className="mt-5 inline-flex h-11 items-center rounded-xl bg-teal-600 px-6 font-medium text-white hover:bg-teal-700">
              Get started
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
