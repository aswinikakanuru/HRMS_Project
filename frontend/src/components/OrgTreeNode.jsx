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

  let cardStyle = 'bg-white border-slate-200 hover:border-indigo-300 hover:shadow-md';
  if (isCompanyRoot) {
    cardStyle = isMatch
      ? 'bg-slate-900 text-white border-amber-400 ring-2 ring-amber-200'
      : 'bg-slate-900 text-white border-slate-800 shadow-md';
  } else if (isExecutive) {
    cardStyle = isMatch
      ? 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-200 border-t-2 border-t-indigo-600'
      : 'bg-white border-slate-200 border-t-2 border-t-indigo-600 hover:border-indigo-300 shadow-sm';
  } else if (isDepartment) {
    cardStyle = isMatch
      ? 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-200 border-t-2 border-t-indigo-500'
      : 'bg-white border-slate-200 border-t-2 border-t-indigo-500 hover:border-indigo-300 shadow-sm';
  } else if (isMatch) {
    cardStyle = 'bg-white border-indigo-500 ring-2 ring-indigo-100';
  }

  return (
    <div className={`${isCompanyRoot ? 'w-60' : 'w-52'} rounded-xl border p-3.5 shadow-sm transition text-center ${cardStyle}`}>
      <div className="flex flex-col items-center">
        {!isCompanyRoot && !isDepartment && (
          <Avatar name={node.name} src={node.profile_pic} sizeClass="w-10 h-10 text-xs" />
        )}

        <div className={`font-bold truncate max-w-full ${
          isCompanyRoot
            ? 'text-white text-sm tracking-wide'
            : isDepartment
              ? 'text-slate-900 text-xs uppercase tracking-wider'
              : 'mt-2 text-xs text-slate-900'
        }`}>
          {node.name}
        </div>

        {(isExecutive || (!isCompanyRoot && !isDepartment)) && (
          <div className="text-[11px] font-medium text-indigo-600 truncate max-w-full mt-0.5">
            {node.designation_title || node.leadership_title || node.role}
          </div>
        )}
      </div>

      {hasToggleChildren && (
        <div className={`mt-2.5 pt-2 border-t flex justify-center ${
          isCompanyRoot ? 'border-white/15' : 'border-slate-100'
        }`}>
          <button
            type="button"
            onClick={() => onToggle(node.id, !isExpanded)}
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1.5 transition ${
              isCompanyRoot
                ? 'bg-white/10 hover:bg-white/20 text-slate-100'
                : 'bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700'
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
              <div className="w-px h-5 bg-slate-300" />
              <div className="flex items-start justify-center">
                {execChildren.map((ex, idx) => (
                  <div key={ex.id} className="relative flex flex-col items-center px-3.5 pt-5">
                    {execChildren.length > 1 && idx > 0 && (
                      <div className="absolute top-0 left-0 right-1/2 h-px bg-slate-300" />
                    )}
                    {execChildren.length > 1 && idx < execChildren.length - 1 && (
                      <div className="absolute top-0 left-1/2 right-0 h-px bg-slate-300" />
                    )}
                    <div className="absolute top-0 left-1/2 -translate-x-1/2 w-px h-5 bg-slate-300" />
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
              <div className="w-px h-5 bg-slate-300" />
              <div className="flex items-start justify-center">
                {otherChildren.map((ch, idx) => (
                  <div key={ch.id} className="relative flex flex-col items-center px-2.5 pt-5">
                    {otherChildren.length > 1 && idx > 0 && (
                      <div className="absolute top-0 left-0 right-1/2 h-px bg-slate-300" />
                    )}
                    {otherChildren.length > 1 && idx < otherChildren.length - 1 && (
                      <div className="absolute top-0 left-1/2 right-0 h-px bg-slate-300" />
                    )}
                    <div className="absolute top-0 left-1/2 -translate-x-1/2 w-px h-5 bg-slate-300" />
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
