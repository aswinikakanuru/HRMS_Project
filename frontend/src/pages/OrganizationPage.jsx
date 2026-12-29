import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import Avatar from '../components/Avatar';
import OrgTreeNode from '../components/OrgTreeNode';
import WorkModeBadge from '../components/WorkModeBadge';

export default function OrganizationPage({ showToast }) {
  const [orgSubTab, setOrgSubTab] = useState('directory');
  const [departments, setDepartments] = useState([]);

  // Employee Directory states
  const [dirItems, setDirItems] = useState([]);
  const [dirSearch, setDirSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [workModeFilter, setWorkModeFilter] = useState('');
  const [loadingDir, setLoadingDir] = useState(true);

  // Organization Tree states
  const [treeData, setTreeData] = useState({ total_employees: 0, roots: [] });
  const [treeDeptFilter, setTreeDeptFilter] = useState('');
  const [treeSearch, setTreeSearch] = useState('');
  const [expandedMap, setExpandedMap] = useState({});
  const [loadingTree, setLoadingTree] = useState(false);

  const loadDepartments = useCallback(async () => {
    try {
      const depts = await api('/departments/');
      if (Array.isArray(depts)) setDepartments(depts);
    } catch {}
  }, []);

  const loadDirectory = useCallback(async (search = dirSearch, dId = deptFilter, wMode = workModeFilter) => {
    setLoadingDir(true);
    try {
      const params = [];
      if (search && search.trim()) params.push(`q=${encodeURIComponent(search.trim())}`);
      if (dId) params.push(`department_id=${encodeURIComponent(dId)}`);
      if (wMode) params.push(`work_mode=${encodeURIComponent(wMode)}`);
      const url = params.length > 0 ? `/employees/organization/directory?${params.join('&')}` : '/employees/organization/directory';
      const rows = await api(url);
      setDirItems(Array.isArray(rows) ? rows : []);
    } catch (err) {
      showToast(err.message || 'Failed to load directory', 'error');
    } finally {
      setLoadingDir(false);
    }
  }, [dirSearch, deptFilter, workModeFilter, showToast]);

  const loadTree = useCallback(async (dId = treeDeptFilter) => {
    setLoadingTree(true);
    try {
      const url = dId ? `/employees/organization/tree?department_id=${encodeURIComponent(dId)}` : '/employees/organization/tree';
      const data = await api(url);
      if (data && Array.isArray(data.roots)) setTreeData(data);
    } catch (err) {
      showToast(err.message || 'Failed to load organization tree', 'error');
    } finally {
      setLoadingTree(false);
    }
  }, [treeDeptFilter, showToast]);

  useEffect(() => {
    loadDepartments();
    loadDirectory('', '', '');
  }, []);

  useEffect(() => {
    if (orgSubTab === 'tree') {
      loadTree(treeDeptFilter);
    }
  }, [orgSubTab, treeDeptFilter, loadTree]);

  const handleSetAllTreeExpanded = (expandVal) => {
    const nextMap = {};
    const walk = (nodes) => {
      (nodes || []).forEach(n => {
        nextMap[n.id] = expandVal;
        if (n.children && n.children.length > 0) walk(n.children);
      });
    };
    walk(treeData.roots);
    setExpandedMap(nextMap);
  };

  const handleToggleNode = (nodeId, nextVal) => {
    setExpandedMap(prev => ({ ...prev, [nodeId]: nextVal }));
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200/80 px-6 pt-5 pb-0 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4">
          <h2 className="text-lg font-bold text-slate-900">Organization</h2>
          <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
            <span>{orgSubTab === 'directory' ? `${dirItems.length} Employee${dirItems.length === 1 ? '' : 's'}` : `${treeData.total_employees || 0} Employee${treeData.total_employees === 1 ? '' : 's'}`}</span>
          </div>
        </div>
        <div className="flex items-center gap-6 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setOrgSubTab('directory')}
            className={`py-3 text-xs font-bold border-b-2 transition ${
              orgSubTab === 'directory'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Employee Directory
          </button>
          <button
            type="button"
            onClick={() => setOrgSubTab('tree')}
            className={`py-3 text-xs font-bold border-b-2 transition ${
              orgSubTab === 'tree'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Organization Tree
          </button>
        </div>
      </div>

      {orgSubTab === 'directory' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              placeholder="Search name, EmpId, email, location..."
              value={dirSearch}
              onChange={e => {
                const val = e.target.value;
                setDirSearch(val);
                loadDirectory(val, deptFilter, workModeFilter);
              }}
              className="px-3.5 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full sm:w-64"
            />
            <select
              value={deptFilter}
              onChange={e => {
                const val = e.target.value;
                setDeptFilter(val);
                loadDirectory(dirSearch, val, workModeFilter);
              }}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-medium text-slate-700"
            >
              <option value="">All Departments</option>
              {departments.map(d => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <select
              value={workModeFilter}
              onChange={e => {
                const val = e.target.value;
                setWorkModeFilter(val);
                loadDirectory(dirSearch, deptFilter, val);
              }}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-medium text-slate-700"
            >
              <option value="">All Work Modes</option>
              <option value="On-site">On-site</option>
              <option value="Hybrid">Hybrid</option>
              <option value="Remote">Remote</option>
            </select>
          </div>

          {loadingDir ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">
              Loading employee directory...
            </div>
          ) : dirItems.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">
              No employees match the selected filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {dirItems.map(emp => (
                <div
                  key={emp.id}
                  className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm hover:shadow-md transition"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <Avatar name={emp.name} src={emp.profile_pic} sizeClass="w-11 h-11 text-sm" />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-sm text-slate-900 truncate">{emp.name}</div>
                      <div className="text-xs text-indigo-600 font-medium truncate mt-0.5">
                        {emp.designation_title || emp.leadership_title || emp.role}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">
                        {emp.department_name || 'Unassigned Dept'} · {emp.employee_code}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 space-y-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2 text-slate-600">
                      <span className="text-slate-400 font-medium">Email</span>
                      <span className="font-medium text-slate-800 truncate">{emp.email}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-slate-600">
                      <span className="text-slate-400 font-medium">Location</span>
                      <span className="font-medium text-slate-800 truncate">{emp.location || 'Not Added'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400 font-medium">Work Mode</span>
                      <WorkModeBadge mode={emp.work_mode} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {orgSubTab === 'tree' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                placeholder="Highlight employee in tree..."
                value={treeSearch}
                onChange={e => setTreeSearch(e.target.value)}
                className="px-3.5 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 w-60"
              />
              <select
                value={treeDeptFilter}
                onChange={e => setTreeDeptFilter(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-medium text-slate-700"
              >
                <option value="">All Departments</option>
                {departments
                  .filter(d => (d.name || '').trim().toLowerCase() !== 'executive leadership')
                  .map(d => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
              </select>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => handleSetAllTreeExpanded(true)}
                className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold transition"
              >
                Expand All
              </button>
              <button
                type="button"
                onClick={() => handleSetAllTreeExpanded(false)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 font-semibold transition"
              >
                Collapse All
              </button>
            </div>
          </div>

          {loadingTree ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">
              Loading organization tree...
            </div>
          ) : !treeData.roots || treeData.roots.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">
              No employees found in the organization tree.
            </div>
          ) : (
            <div className="bg-slate-50/70 rounded-2xl border border-slate-200/80 p-6 overflow-x-auto">
              <div className="inline-flex items-start justify-center gap-8 min-w-full">
                {treeData.roots.map(root => (
                  <OrgTreeNode
                    key={root.id}
                    node={root}
                    expandedMap={expandedMap}
                    onToggle={handleToggleNode}
                    searchTerm={treeSearch}
                    depth={0}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

