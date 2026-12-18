import React from 'react';
import Avatar from './Avatar';

function OrgCard({ node, searchTerm, hasToggleChildren, isExpanded, onToggle, countLabel }) {
  const nodeType = node.node_type || (node.is_company_root || node.role === 'Company' ? 'organization' : 'employee');
  const isCompanyRoot = nodeType === 'organization';
  const isExecutive = nodeType === 'executive';
  const isDepartment = nodeType === 'department';
  const term = (searchTerm || '').trim().toLowerCase();
  const isMatch = term && (
    (node.name || '').toLowerCase().includes(term) ||
    (node.department_name || '').toLowerCase().includes(term) ||
    (node.designation_title || '').toLowerCase().includes(term)
  );

  let cardStyle = 'bg-white border-slate-200/90 hover:border-indigo-300 hover:shadow-md';
  if (isCompanyRoot) {
    cardStyle = isMatch
      ? 'bg-slate-900 text-white border-amber-400 ring-2 ring-amber-200'
      : 'bg-gradient-to-br from-indigo-600 to-slate-900 text-white border-indigo-500 shadow-md';
  } else if (isExecutive) {
    cardStyle = isMatch
      ? 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-200'
      : 'bg-white border-indigo-200 hover:border-indigo-400 shadow-sm';
  } else if (isDepartment) {
    cardStyle = isMatch
      ? 'bg-emerald-50 border-indigo-500 ring-2 ring-indigo-200'
      : 'bg-gradient-to-br from-slate-50 to-indigo-50/50 border-slate-300 hover:border-indigo-300 shadow-sm';
  } else if (isMatch) {
    cardStyle = 'bg-white border-indigo-500 ring-2 ring-indigo-100';
  }

  const initials = (node.name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p[0])
    .join('')
    .toUpperCase();

  return (
    <div className={`w-56 rounded-2xl border p-4 shadow-sm transition text-center ${cardStyle}`}>
      <div className="flex flex-col items-center">
        {isCompanyRoot ? (
          <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 text-white font-extrabold flex items-center justify-center text-xs">
            LBX
          </div>
        ) : isDepartment ? (
          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white font-bold flex items-center justify-center text-xs">
            {initials || 'DP'}
          </div>
        ) : (
          <Avatar name={node.name} src={node.profile_pic} sizeClass="w-11 h-11 text-xs" />
        )}

        <div className={`mt-2.5 font-bold truncate max-w-full ${isCompanyRoot ? 'text-white text-sm' : 'text-xs text-slate-900'}`}>
          {node.name}
        </div>

        {(isExecutive || (!isCompanyRoot && !isDepartment)) && (
          <div className="text-[11px] font-medium text-indigo-600 truncate max-w-full mt-0.5">
            {node.designation_title || node.leadership_title || node.role}
          </div>
        )}
      </div>

      {hasToggleChildren && (
        <div className={`mt-3 pt-2.5 border-t flex justify-center ${
          isCompanyRoot ? 'border-white/15' : 'border-slate-100'
        }`}>
          <button
            type="button"
            onClick={() => onToggle(node.id, !isExpanded)}
            className={`px-3 py-1 rounded-full text-[10px] font-semibold inline-flex items-center gap-1.5 transition ${
              isCompanyRoot
                ? 'bg-white/15 hover:bg-white/25 text-white'
                : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700'
            }`}
          >
            <span>{countLabel}</span>
            <span className="font-bold text-xs leading-none">{isExpanded ? '−' : '+'}</span>
          </button>
        </div>
      )}
    </div>
  );
}

export default function OrgTreeNode({ node, expandedMap, onToggle, searchTerm, depth = 0 }) {
  const allChildren = Array.isArray(node.children) ? node.children : [];
  const nodeType = node.node_type || (node.is_company_root || node.role === 'Company' ? 'organization' : 'employee');
  const isCompanyRoot = nodeType === 'organization';
  const isDepartment = nodeType === 'department';
  const isExpanded = expandedMap[node.id] !== undefined ? expandedMap[node.id] : depth < 5;

  // For Organization root: render Executive Leadership (CEO & CGO) tier first, then Departments tier below
  const execChildren = isCompanyRoot ? allChildren.filter(c => c.node_type === 'executive') : [];
  const otherChildren = isCompanyRoot ? allChildren.filter(c => c.node_type !== 'executive') : allChildren;
  const hasChildren = allChildren.length > 0;

  let countLabel = `${otherChildren.length} Report${otherChildren.length === 1 ? '' : 's'}`;
  if (isCompanyRoot) {
    const deptCnt = otherChildren.length;
    countLabel = `${deptCnt} Department${deptCnt === 1 ? '' : 's'}`;
  } else if (isDepartment) {
    const cnt = node.direct_reports_count ?? otherChildren.length;
    countLabel = `${cnt} Member${cnt === 1 ? '' : 's'}`;
  }

  return (
    <div className="flex flex-col items-center">
      <OrgCard
        node={node}
        searchTerm={searchTerm}
        hasToggleChildren={hasChildren}
        isExpanded={isExpanded}
        onToggle={onToggle}
        countLabel={countLabel}
      />

      {hasChildren && isExpanded && (
        <div className="flex flex-col items-center">
          {/* Executive Leadership Tier (CEO & CGO) directly below Organization */}
          {execChildren.length > 0 && (
            <>
              <div className="w-0.5 h-6 bg-indigo-200" />
              <div className="flex items-start justify-center">
                {execChildren.map((ex, idx) => (
                  <div key={ex.id} className="relative flex flex-col items-center px-4 pt-6">
                    {execChildren.length > 1 && idx > 0 && (
                      <div className="absolute top-0 left-0 right-1/2 h-0.5 bg-indigo-200" />
                    )}
                    {execChildren.length > 1 && idx < execChildren.length - 1 && (
                      <div className="absolute top-0 left-1/2 right-0 h-0.5 bg-indigo-200" />
                    )}
                    <div className="absolute top-0 left-1/2 -translate-x-1/2 w-0.5 h-6 bg-indigo-200" />
                    <OrgCard
                      node={ex}
                      searchTerm={searchTerm}
                      hasToggleChildren={false}
                      isExpanded={true}
                      onToggle={onToggle}
                      countLabel=""
                    />
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Departments / Team Hierarchy Tier */}
          {otherChildren.length > 0 && (
            <>
              <div className="w-0.5 h-6 bg-indigo-200" />
              <div className="flex items-start justify-center">
                {otherChildren.map((ch, idx) => (
                  <div key={ch.id} className="relative flex flex-col items-center px-3 pt-6">
                    {otherChildren.length > 1 && idx > 0 && (
                      <div className="absolute top-0 left-0 right-1/2 h-0.5 bg-indigo-200" />
                    )}
                    {otherChildren.length > 1 && idx < otherChildren.length - 1 && (
                      <div className="absolute top-0 left-1/2 right-0 h-0.5 bg-indigo-200" />
                    )}
                    <div className="absolute top-0 left-1/2 -translate-x-1/2 w-0.5 h-6 bg-indigo-200" />
                    <OrgTreeNode
                      node={ch}
                      expandedMap={expandedMap}
                      onToggle={onToggle}
                      searchTerm={searchTerm}
                      depth={depth + 1}
                    />
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
