import React from 'react';

export default function WorkModeBadge({ mode }) {
  const clean = !mode || mode === 'WFO' ? 'On-site' : mode;
  const cls = clean === 'Remote'
    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
    : clean === 'Hybrid'
    ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
    : 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200';
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${cls}`}>
      {clean}
    </span>
  );
}
