import React from 'react';

export default function RequestRoutingBadges({ item }) {
  if (!item) return null;
  if (item.leadership_status && item.leadership_status !== 'skipped') {
    return (
      <div className="flex flex-wrap gap-1">
        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold">
          Leadership
        </span>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-1">
      {item.manager_status !== 'skipped' && (
        <span title={item.manager_name || 'Reporting Manager'} className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
          Manager
        </span>
      )}
      {item.hr_status !== 'skipped' && (
        <span title={item.hr_name || 'HR'} className="px-2 py-0.5 rounded-md bg-violet-50 text-violet-700 text-[10px] font-semibold">
          HR
        </span>
      )}
    </div>
  );
}
