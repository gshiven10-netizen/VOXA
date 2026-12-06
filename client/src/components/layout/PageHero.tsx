import type { ReactNode } from 'react';

export function PageHero({ eyebrow, title, subtitle }: { eyebrow?: string; title: string; subtitle?: string }) {
  return (
    <section className="border-b border-ink-900/8 bg-white">
      <div className="container-voxa py-14 sm:py-20">
        {eyebrow && <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">{eyebrow}</p>}
        <h1 className="mt-2 max-w-2xl font-display text-3xl font-medium tracking-tight text-ink-900 sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-4 max-w-2xl text-ink-500">{subtitle}</p>}
      </div>
    </section>
  );
}

export function ProseSection({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="container-voxa py-10">
      {title && <h2 className="font-display text-2xl text-ink-900">{title}</h2>}
      <div className="mt-4 max-w-3xl space-y-4 text-[15px] leading-relaxed text-ink-700">{children}</div>
    </section>
  );
}

export function LastUpdated({ date }: { date: string }) {
  return <p className="container-voxa pt-6 text-xs text-ink-300">Last updated: {date} · This document is provided for demonstration purposes and requires legal review before commercial launch.</p>;
}
