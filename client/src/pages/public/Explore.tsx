import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Ear, GraduationCap, HeartHandshake, Users, Stethoscope, ArrowRight, Phone } from 'lucide-react';
import { PageHero } from '@/components/layout/PageHero';
import { api } from '@/lib/api';
import type { SupportCategory } from '@/types';
import { Badge } from '@/components/ui';

const iconMap: Record<string, typeof Ear> = {
  Ear,
  GraduationCap,
  HeartHandshake,
  Users,
  Stethoscope,
};

const toneMap: Record<string, { bg: string; text: string; label: string }> = {
  PEER: { bg: 'bg-teal-50', text: 'text-teal-700', label: 'Peer support · Free' },
  COMMUNITY: { bg: 'bg-lavender-100', text: 'text-lavender-500', label: 'Community · Free' },
  CLINICAL: { bg: 'bg-peach-100', text: 'text-peach-500', label: 'Professional · Paid' },
};

export default function ExplorePage() {
  const { data: categories, isLoading, error } = useQuery({
    queryKey: ['public', 'categories'],
    queryFn: () => api<SupportCategory[]>('/api/v1/categories'),
  });

  return (
    <>
      <PageHero
        eyebrow="Explore support options"
        title="What kind of conversation would help today?"
        subtitle="Every category is a starting point, not a label. You can switch anytime — and you never have to explain your history to get peer support."
      />
      <section className="container-voxa section-pad">
        {isLoading && <p className="text-center text-ink-300">Loading categories…</p>}
        {error && <p className="text-center text-red-600">Could not load categories. Please refresh.</p>}
        <div className="grid gap-5 md:grid-cols-2">
          {(categories ?? []).map((c) => {
            const Icon = iconMap[c.iconName] ?? Ear;
            const tone = toneMap[c.categoryType] ?? toneMap.PEER;
            return (
              <Link
                key={c.id}
                to="/register"
                className="group rounded-2xl border border-ink-900/8 bg-white p-6 shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lift"
              >
                <div className="flex items-start justify-between">
                  <span className={`inline-flex h-12 w-12 items-center justify-center rounded-xl ${tone.bg} ${tone.text}`}>
                    <Icon size={22} />
                  </span>
                  <Badge tone={c.categoryType === 'CLINICAL' ? 'amber' : 'teal'}>{tone.label}</Badge>
                </div>
                <h2 className="mt-4 font-display text-xl text-ink-900">{c.name}</h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-500">{c.description}</p>
                <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-teal-700">
                  Find someone <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            );
          })}
        </div>

        <div className="mt-12 rounded-2xl bg-ink-900 p-8 text-center">
          <Phone size={24} className="mx-auto text-teal-300" aria-hidden />
          <p className="mt-3 text-white/80">Not sure where to start? The “Someone who listens” category is always a good first step.</p>
          <Link to="/register" className="mt-5 inline-flex h-11 items-center rounded-xl bg-teal-600 px-6 font-medium text-white hover:bg-teal-700">
            Start a conversation
          </Link>
        </div>
      </section>
    </>
  );
}
