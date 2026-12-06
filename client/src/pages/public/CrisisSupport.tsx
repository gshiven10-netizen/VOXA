import { useQuery } from '@tanstack/react-query';
import { Phone, ExternalLink, Clock, AlertTriangle } from 'lucide-react';
import { PageHero } from '@/components/layout/PageHero';
import { api } from '@/lib/api';
import type { SupportResource } from '@/types';
import { Card, EmptyState, PageLoader } from '@/components/ui';

export default function CrisisSupportPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['public', 'crisis-resources'],
    queryFn: () => api<{ items: SupportResource[] }>('/api/v1/support-resources?region=India'),
  });

  return (
    <>
      <PageHero
        eyebrow="Crisis support"
        title="If you are in crisis right now, please reach out immediately."
        subtitle="VOXA is not an emergency service. These independent, verified Indian helplines are free, confidential, and staffed by trained responders."
      />

      <div className="bg-red-50/70 border-b border-red-100">
        <div className="container-voxa flex items-start gap-3 py-4">
          <AlertTriangle size={20} className="mt-0.5 shrink-0 text-red-600" aria-hidden />
          <p className="text-sm text-red-800">
            <strong>If someone may be in immediate danger, call 112 (India's emergency number) right now.</strong> A peer
            listener or therapist on VOXA cannot guarantee emergency intervention.
          </p>
        </div>
      </div>

      <section className="container-voxa section-pad">
        {isLoading && <PageLoader />}
        {data && data.items.length === 0 && (
          <EmptyState icon={<Phone size={28} />} title="No resources listed yet" description="Crisis resources are being curated. In an emergency always call 112." />
        )}
        <div className="grid gap-5 md:grid-cols-2">
          {(data?.items ?? []).map((r) => (
            <Card key={r.id} className="p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg text-ink-900">{r.title}</h2>
                  <p className="mt-0.5 text-xs text-ink-300">{r.organization}</p>
                </div>
                {r.isCrisisService && (
                  <span className="shrink-0 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">24/7 crisis line</span>
                )}
              </div>
              <a
                href={`tel:${r.helplineNumber.replace(/[^\d+]/g, '')}`}
                className="mt-4 flex items-center gap-2 font-display text-2xl text-teal-700 hover:text-teal-600"
              >
                <Phone size={22} /> {r.helplineNumber}
              </a>
              <p className="mt-3 text-sm leading-relaxed text-ink-500">{r.description}</p>
              <div className="mt-4 flex items-center gap-4 text-xs text-ink-300">
                <span className="flex items-center gap-1"><Clock size={12} /> {r.operatingHours}</span>
                {r.websiteUrl && (
                  <a href={r.websiteUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 font-medium text-teal-700 hover:underline">
                    Website <ExternalLink size={11} />
                  </a>
                )}
              </div>
            </Card>
          ))}
        </div>

        <div className="mt-10 rounded-2xl bg-cream-50 p-6 text-sm leading-relaxed text-ink-500">
          <p className="font-medium text-ink-900">About this page</p>
          <p className="mt-2">
            These listings are provided for information only. VOXA is not affiliated with these organizations and does
            not control their services. If you are unsure whether a situation is an emergency, treat it as one and call
            112. Region-aware resources are managed by our team and updated regularly.
          </p>
        </div>
      </section>
    </>
  );
}
