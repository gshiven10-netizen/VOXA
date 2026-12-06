import { Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, CalendarCheck, Search, Star, Stethoscope } from 'lucide-react';
import { api } from '@/lib/api';
import { Avatar, Badge, Button, Card, EmptyState, Input, Select, Spinner } from '@/components/ui';
import { formatINR } from '@/lib/utils';
import type { PersonCard } from '@/types';

export default function ProfessionalDiscoveryPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [language, setLanguage] = useState('');
  const [maxFee, setMaxFee] = useState('');
  const [specialization, setSpecialization] = useState('');

  const query = new URLSearchParams();
  if (search) query.set('search', search);
  if (language) query.set('language', language);
  if (maxFee) query.set('maxFee', maxFee);
  if (specialization) query.set('specialization', specialization);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['professionals', query.toString()],
    queryFn: () => api<{ items: PersonCard[] }>(`/api/v1/professionals?${query.toString()}`),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl text-ink-900">Professional directory</h1>
        <p className="mt-1.5 text-ink-500">
          Every professional here is licence-verified by our team. Book a scheduled consultation, or see their profile for availability.
        </p>
      </div>

      <Card className="grid gap-3 p-4 sm:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" aria-hidden />
          <Input className="pl-9" placeholder="Search name, title, bio…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search professionals" />
        </div>
        <Select value={specialization} onChange={(e) => setSpecialization(e.target.value)} aria-label="Specialization filter">
          <option value="">Any specialization</option>
          <option>CBT</option>
          <option>Anxiety</option>
          <option>Depression</option>
          <option>Student Counselling</option>
          <option>Relationships</option>
        </Select>
        <Select value={maxFee} onChange={(e) => setMaxFee(e.target.value)} aria-label="Maximum fee filter">
          <option value="">Any fee</option>
          <option value="1000">Under ₹1,000</option>
          <option value="1500">Under ₹1,500</option>
          <option value="2000">Under ₹2,000</option>
          <option value="3000">Under ₹3,000</option>
        </Select>
      </Card>

      {isLoading && <div className="flex justify-center py-12"><Spinner className="h-7 w-7" /></div>}
      {isError && <EmptyState title="Could not load professionals" description="Please try again shortly." />}
      {!isLoading && !isError && (data?.items.length ?? 0) === 0 && (
        <EmptyState
          icon={<Stethoscope size={28} />}
          title="No professionals match those filters"
          description="Try widening the fee range or clearing the search."
          action={<Button variant="outline" onClick={() => { setSearch(''); setMaxFee(''); setSpecialization(''); }}>Clear filters</Button>}
        />
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {(data?.items ?? []).map((p) => (
          <Card key={p.id} className="p-5">
            <div className="flex items-start gap-4">
              <Avatar name={p.displayName} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={`/professionals/${p.id}`} className="truncate font-medium text-ink-900 hover:text-teal-700">
                    {p.displayName}
                  </Link>
                  {p.isVerified ? (
                    <Badge tone="teal"><BadgeCheck size={12} /> Verified</Badge>
                  ) : (
                    <Badge tone="amber">Verification pending</Badge>
                  )}
                </div>
                <p className="text-xs text-ink-500">{p.title} · {p.experienceYears} yrs experience</p>
                <p className="mt-1.5 line-clamp-2 text-sm text-ink-500">{p.bio}</p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {(p.specializations ?? []).slice(0, 3).map((t) => (
                    <span key={t} className="rounded-full bg-cream-100 px-2 py-0.5 text-[11px] text-ink-500">{t}</span>
                  ))}
                </div>
                <div className="mt-2.5 flex items-center gap-3 text-xs text-ink-300">
                  <span>{p.languages.join(', ')}</span>
                  {p.rating !== null && p.ratingCount > 0 && (
                    <span className="flex items-center gap-1"><Star size={11} className="text-amber-500" /> {p.rating} ({p.ratingCount})</span>
                  )}
                  <span>{p.totalSessions} consultations</span>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-display text-lg text-teal-700">{formatINR(p.price ?? 0, p.currency)}</p>
                <p className="text-[11px] text-ink-300">per {p.sessionDurationMins}m session</p>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2 border-t border-ink-900/6 pt-4">
              <Link to={`/professionals/${p.id}`}>
                <Button variant="ghost" size="sm">View profile</Button>
              </Link>
              <Button size="sm" icon={<CalendarCheck size={14} />} onClick={() => navigate(`/professionals/${p.id}`)}>
                Book a session
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
