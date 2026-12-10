import React from 'react';
import Avatar from './Avatar';

export default function OrgTreeNode({ node, expandedMap, onToggle, searchTerm, depth = 0 }) {
  const hasChildren = Array.isArray(node.children) && node.children.length > 0;
  const isExpanded = expandedMap[node.id] !== undefined ? expandedMap[node.id] : depth < 2;
  const term = (searchTerm || '').trim().toLowerCase();
  const isMatch = term && (
    (node.name || '').toLowerCase().includes(term) ||
    (node.email || '').toLowerCase().includes(term) ||
    (node.department_name || '').toLowerCase().includes(term) ||
    (node.designation_title || '').toLowerCase().includes(term)
  );

  return (
    <div className="flex flex-col items-center">
      <div className={`w-60 bg-white rounded-2xl border p-4 shadow-sm transition text-center ${
        isMatch ? 'border-indigo-500 ring-2 ring-indigo-100' : 'border-slate-200/80 hover:border-indigo-200 hover:shadow-md'
      }`}>
        <div className="flex flex-col items-center">
          <Avatar name={node.name} src={node.profile_pic} sizeClass="w-11 h-11 text-xs" />
          <div className="mt-2 font-bold text-xs text-slate-900 truncate max-w-full">{node.name}</div>
          <div className="text-[11px] text-indigo-600 font-semibold truncate max-w-full mt-0.5">
            {node.designation_title || node.leadership_title || node.role}
          </div>
          <div className="mt-1 flex items-center justify-center gap-1.5 flex-wrap">
            <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold bg-slate-100 text-slate-700">
              {node.leadership_title || node.role}
            </span>
            {node.department_name && (
              <span className="text-[10px] text-slate-400 font-medium truncate">{node.department_name}</span>
            )}
          </div>
          <div className="text-[10px] text-slate-400 truncate max-w-full mt-1.5">{node.email}</div>
        </div>
        {hasChildren && (
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex justify-center">
            <button
              type="button"
              onClick={() => onToggle(node.id, !isExpanded)}
              className="px-3 py-1 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[10px] font-semibold inline-flex items-center gap-1.5 transition"
            >
              <span>{node.children.length} Report{node.children.length === 1 ? '' : 's'}</span>
              <span className="font-bold text-xs leading-none">{isExpanded ? '−' : '+'}</span>
            </button>
          </div>
        )}
      </div>

      {hasChildren && isExpanded && (
        <div className="flex flex-col items-center">
          <div className="w-0.5 h-6 bg-indigo-200" />
          <div className="flex items-start justify-center">
            {node.children.map((ch, idx) => (
              <div key={ch.id} className="relative flex flex-col items-center px-3 pt-6">
                {node.children.length > 1 && idx > 0 && (
                  <div className="absolute top-0 left-0 right-1/2 h-0.5 bg-indigo-200" />
                )}
                {node.children.length > 1 && idx < node.children.length - 1 && (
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
        </div>
      )}
    </div>
  );
}
