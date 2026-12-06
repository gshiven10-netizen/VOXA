import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Phone, LifeBuoy, MessageSquareWarning, FileText, ShieldAlert, ExternalLink } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, Badge } from '@/components/ui';
import type { SupportResource } from '@/types';

export default function HelpPage() {
  const { data } = useQuery({
    queryKey: ['public', 'crisis-resources'],
    queryFn: () => api<{ items: SupportResource[] }>('/api/v1/support-resources?region=India'),
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-3xl text-ink-900">Help & report an issue</h1>
        <p className="mt-1 text-ink-500">Support, safety tools, and crisis resources — always one tap away.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Link to="/history" className="group rounded-2xl border border-ink-900/8 bg-white p-5 shadow-soft hover:shadow-lift">
          <MessageSquareWarning size={22} className="text-teal-600" aria-hidden />
          <p className="mt-2.5 font-medium text-ink-900">Report a session</p>
          <p className="mt-1 text-sm text-ink-500">Open your session history and use Report on the conversation.</p>
        </Link>
        <Link to="/contact" className="group rounded-2xl border border-ink-900/8 bg-white p-5 shadow-soft hover:shadow-lift">
          <LifeBuoy size={22} className="text-teal-600" aria-hidden />
          <p className="mt-2.5 font-medium text-ink-900">Contact support</p>
          <p className="mt-1 text-sm text-ink-500">Billing, account, verification, or product questions.</p>
        </Link>
        <Link to="/safety" className="group rounded-2xl border border-ink-900/8 bg-white p-5 shadow-soft hover:shadow-lift">
          <ShieldAlert size={22} className="text-teal-600" aria-hidden />
          <p className="mt-2.5 font-medium text-ink-900">Safety & privacy</p>
          <p className="mt-1 text-sm text-ink-500">How we protect calls, identity, and your data.</p>
        </Link>
        <Link to="/faq" className="group rounded-2xl border border-ink-900/8 bg-white p-5 shadow-soft hover:shadow-lift">
          <FileText size={22} className="text-teal-600" aria-hidden />
          <p className="mt-2.5 font-medium text-ink-900">FAQ</p>
          <p className="mt-1 text-sm text-ink-500">Answers to common questions.</p>
        </Link>
      </div>

      <Card className="border-red-100 bg-red-50/50 p-6">
        <h2 className="flex items-center gap-2 font-display text-lg text-red-800">
          <Phone size={18} /> Crisis support (VOXA is not an emergency service)
        </h2>
        <p className="mt-2 text-sm text-red-800/80">
          If you or someone else may be in immediate danger, call <strong>112</strong> now. These verified helplines are
          free and available 24/7:
        </p>
        <ul className="mt-4 space-y-2.5">
          {(data?.items ?? []).slice(0, 3).map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-4 py-3">
              <div>
                <p className="text-sm font-medium text-ink-900">{r.title}</p>
                <p className="text-xs text-ink-500">{r.description}</p>
              </div>
              <div className="flex items-center gap-2">
                <a href={`tel:${r.helplineNumber.replace(/[^\d+]/g, '')}`} className="font-display text-lg text-teal-700 hover:text-teal-600">
                  {r.helplineNumber}
                </a>
                {r.websiteUrl && (
                  <a href={r.websiteUrl} target="_blank" rel="noopener noreferrer" className="text-ink-300 hover:text-teal-700" aria-label={`${r.title} website`}>
                    <ExternalLink size={14} />
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
        <Link to="/crisis-support" className="mt-4 inline-block text-sm font-medium text-red-800 underline">
          View all crisis resources
        </Link>
      </Card>
    </div>
  );
}
