import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import RequestRoutingBadges from '../components/RequestRoutingBadges';
import { formatStatusLabel, statusPillClass } from '../utils/formatters';

const formatLeaveDays = (val) => {
  const num = Number(val || 0);
  const clean = Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2)));
  return `${clean} ${num === 1 || num === 0 ? 'day' : 'days'}`;
};

const formatShortDays = (val) => {
  const num = Number(val || 0);
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2)));
};

export default function LeavesPage({ user, employee, isManager, showToast }) {
  const [myLeaves, setMyLeaves] = useState([]);
  const [balances, setBalances] = useState([]);
  const [pendingLeaves, setPendingLeaves] = useState([]);
  const [hrTrackingLeaves, setHrTrackingLeaves] = useState([]);
  const [teamOverview, setTeamOverview] = useState({ employees: [], leave_records: [] });
  const [leaveTab, setLeaveTab] = useState('my'); // 'my' | 'team'
  const [teamSubView, setTeamSubView] = useState('balances'); // 'balances' | 'history'
  const [teamSearch, setTeamSearch] = useState('');
  const [teamDeptFilter, setTeamDeptFilter] = useState('');
  const [teamStatusFilter, setTeamStatusFilter] = useState('all');
  const [selectedEmpLeaves, setSelectedEmpLeaves] = useState(null);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [detailBalance, setDetailBalance] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canViewTeamLeaves = Boolean(user && ['HR', 'Manager', 'Leadership'].includes(user.role));

  const loadAll = useCallback(async () => {
    try {
      const types = await api('/leaves/types');
      setLeaveTypes(types);
      if (types.length > 0) setLeaveTypeId(prev => prev || String(types[0].id));
      if (employee) {
        const [myList, balList] = await Promise.all([
          api('/leaves/my-leaves'),
          api('/leaves/balances'),
        ]);
        setMyLeaves(Array.isArray(myList) ? myList : []);
        setBalances(Array.isArray(balList) ? balList : []);
      }
      if (isManager) setPendingLeaves(await api('/leaves/pending'));
      if (user?.role === 'HR') setHrTrackingLeaves(await api('/leaves/hr-tracking'));
      if (canViewTeamLeaves) {
        const ov = await api('/leaves/team-overview');
        if (ov && Array.isArray(ov.employees)) setTeamOverview(ov);
      }
    } catch {}
  }, [employee, isManager, user, canViewTeamLeaves]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const handleApply = async (e) => {
    e.preventDefault();
    setFormError('');
    if (startDate && endDate && endDate < startDate) {
      const msg = 'End date cannot be earlier than start date.';
      setFormError(msg);
      showToast(msg, 'error');
      return;
    }
    setSubmitting(true);
    try {
      await api('/leaves/apply', 'POST', { leave_type_id: parseInt(leaveTypeId, 10), start_date: startDate, end_date: endDate, reason });
      showToast('Leave request submitted');
      setModalOpen(false);
      setReason('');
      setFormError('');
      loadAll();
    } catch (err) {
      setFormError(err.message);
      showToast(err.message, 'error');
    } finally { setSubmitting(false); }
  };

  const handleReview = async (leaveId, action) => {
    const finalAction = action === 'approve' ? 'approved' : 'rejected';
    const comments = prompt(`Remarks for ${finalAction}:`, finalAction === 'approved' ? 'Approved' : 'Rejected');
    if (comments === null) return;
    try {
      await api(`/leaves/${leaveId}/review`, 'POST', { action: finalAction, comments });
      showToast(`Leave ${finalAction}`);
      loadAll();
    } catch (err) { showToast(err.message, 'error'); }
  };

  const selectedTypeObj = leaveTypes.find(t => String(t.id) === String(leaveTypeId));
  const primaryBalances = balances.filter(b => b.is_primary);
  const otherBalances = balances.filter(b => !b.is_primary);

  const openApplyForType = (ltId) => {
    if (ltId) setLeaveTypeId(String(ltId));
    setFormError('');
    setDetailBalance(null);
    setModalOpen(true);
  };

  const teamDepts = Array.from(
    new Set((teamOverview.employees || []).map(e => e.department_name).filter(Boolean))
  ).sort();
  const teamQuery = teamSearch.trim().toLowerCase();
  const filteredTeamEmps = (teamOverview.employees || []).filter(e => {
    if (teamDeptFilter && e.department_name !== teamDeptFilter) return false;
    if (!teamQuery) return true;
    return (
      (e.employee_name || '').toLowerCase().includes(teamQuery) ||
      (e.employee_code || '').toLowerCase().includes(teamQuery) ||
      (e.department_name || '').toLowerCase().includes(teamQuery) ||
      (e.designation_title || '').toLowerCase().includes(teamQuery)
    );
  });
  const filteredTeamRecords = (teamOverview.leave_records || []).filter(r => {
    if (teamDeptFilter && r.department_name !== teamDeptFilter) return false;
    if (teamStatusFilter !== 'all') {
      if (teamStatusFilter === 'pending') {
        if (!String(r.status || '').startsWith('pending')) return false;
      } else if (r.status !== teamStatusFilter) {
        return false;
      }
    }
    if (!teamQuery) return true;
    return (
      (r.employee_name || '').toLowerCase().includes(teamQuery) ||
      (r.leave_type_name || '').toLowerCase().includes(teamQuery) ||
      (r.department_name || '').toLowerCase().includes(teamQuery) ||
      (r.reason || '').toLowerCase().includes(teamQuery)
    );
  });

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <h2 className="text-lg font-bold text-slate-900">Leaves</h2>
          {canViewTeamLeaves && (
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setLeaveTab('my')}
                className={`px-3.5 py-1.5 rounded-lg transition ${leaveTab === 'my' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
              >
                My Leaves
              </button>
              <button
                type="button"
                onClick={() => setLeaveTab('team')}
                className={`px-3.5 py-1.5 rounded-lg transition ${leaveTab === 'team' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
              >
                Employee Leaves
              </button>
            </div>
          )}
        </div>
        <button onClick={() => { setFormError(''); setModalOpen(true); }} className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs">+ Apply Leave</button>
      </div>

      {leaveTab === 'my' && (
        <>

      {isManager && pendingLeaves.length > 0 && (
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
          <div className="px-6 py-3.5 bg-amber-50/70 border-b border-amber-100 font-bold text-amber-900 text-xs uppercase tracking-wider">Pending Leave Approvals ({pendingLeaves.length})</div>
          <div className="divide-y divide-slate-100">
            {pendingLeaves.map(req => (
              <div key={req.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900 text-sm">{req.employee_name}</span>
                    <span className="text-slate-400">({req.employee_role})</span>
                    {req.leave_type_name && <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-semibold text-[11px]">{req.leave_type_name}</span>}
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusPillClass(req.status)}`}>{formatStatusLabel(req.status)}</span>
                  </div>
                  <div className="text-slate-600">{req.start_date} to {req.end_date} · {req.reason}</div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => handleReview(req.id, 'approve')} className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl">Approve</button>
                  <button onClick={() => handleReview(req.id, 'reject')} className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-xl">Reject</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {user?.role === 'HR' && hrTrackingLeaves.length > 0 && (
        <div className="bg-white rounded-2xl border border-violet-200 shadow-sm overflow-hidden">
          <div className="px-6 py-3.5 bg-violet-50/70 border-b border-violet-100 font-bold text-violet-900 text-xs uppercase tracking-wider">
            Sent Requests Awaiting Manager ({hrTrackingLeaves.length})
          </div>
          <div className="divide-y divide-slate-100">
            {hrTrackingLeaves.map(req => (
              <div key={req.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900 text-sm">{req.employee_name}</span>
                    {req.leave_type_name && <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-semibold text-[11px]">{req.leave_type_name}</span>}
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 ring-1 ring-amber-200">
                      Awaiting Manager ({req.manager_name || 'Assigned Manager'})
                    </span>
                  </div>
                  <div className="text-slate-600">{req.start_date} to {req.end_date} · {req.reason}</div>
                </div>
                <RequestRoutingBadges item={req} />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 font-bold text-slate-900 text-sm">Leave History</div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 uppercase text-slate-400 font-semibold border-b border-slate-100">
              <tr><th className="px-6 py-3">Applied</th><th className="px-6 py-3">Type</th><th className="px-6 py-3">Dates</th><th className="px-6 py-3">Reason</th><th className="px-6 py-3">Sent To</th><th className="px-6 py-3">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {myLeaves.length === 0 ? (
                <tr><td colSpan="6" className="text-center py-8 text-slate-400">No Leave history to show.</td></tr>
              ) : myLeaves.map(l => (
                <tr key={l.id}>
                  <td className="px-6 py-3">{l.applied_at ? new Date(l.applied_at).toLocaleDateString() : '—'}</td>
                  <td className="px-6 py-3 font-medium text-indigo-700">{l.leave_type_name || 'Leave'}</td>
                  <td className="px-6 py-3 font-semibold text-slate-900">{l.start_date} → {l.end_date}</td>
                  <td className="px-6 py-3">{l.reason}</td>
                  <td className="px-6 py-3"><RequestRoutingBadges item={l} /></td>
                  <td className="px-6 py-3"><span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusPillClass(l.status)}`}>{formatStatusLabel(l.status)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Keka-Style Leave Balances with Statistical Visualization */}
      {balances.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-800">Leave Balances</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {primaryBalances.map((b, idx) => {
              const quota = Math.max(Number(b.annual_quota || 0), 1);
              const avail = Math.max(0, Number(b.available_days ?? b.remaining_days ?? 0));
              const consumed = Math.max(0, Number(b.consumed_days ?? b.used_days ?? 0));
              const radius = 46;
              const circumference = 2 * Math.PI * radius;
              const availRatio = Math.min(1, avail / quota);
              const consumedRatio = Math.min(1 - availRatio, consumed / quota);
              const availDash = availRatio * circumference;
              const consumedDash = consumedRatio * circumference;
              const isUnpaid = (b.leave_type_name || '').toLowerCase().includes('unpaid') || idx % 2 === 1;
              const ringColor = isUnpaid ? '#b8c96b' : '#9482c9';
              const availText = `${formatShortDays(avail)} ${avail === 1 ? 'Day' : 'Days'}`;

              return (
                <div key={b.leave_type_id} className="bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col justify-between">
                  {/* Top Title + View details */}
                  <div className="relative px-5 pt-4 pb-1 flex items-center justify-center">
                    <h4 className="text-xs sm:text-sm font-semibold text-slate-800 text-center">{b.leave_type_name}</h4>
                    <button
                      type="button"
                      onClick={() => setDetailBalance(b)}
                      className="absolute right-5 top-4 text-[11px] font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
                    >
                      View details
                    </button>
                  </div>

                  {/* Centered Statistical Donut Ring */}
                  <div className="py-4 flex justify-center">
                    <div className="relative group w-32 h-32 flex items-center justify-center" title={`Available: ${availText}`}>
                      <svg viewBox="0 0 120 120" className="w-32 h-32 -rotate-90">
                        <circle
                          cx="60"
                          cy="60"
                          r={radius}
                          fill="none"
                          stroke="#e5e7eb"
                          strokeWidth="12"
                        />
                        {availDash > 0 && (
                          <circle
                            cx="60"
                            cy="60"
                            r={radius}
                            fill="none"
                            stroke={ringColor}
                            strokeWidth="12"
                            strokeDasharray={`${availDash} ${circumference}`}
                            strokeDashoffset={0}
                          />
                        )}
                        {consumedDash > 0 && (
                          <circle
                            cx="60"
                            cy="60"
                            r={radius}
                            fill="none"
                            stroke="#f43f5e"
                            strokeWidth="12"
                            strokeDasharray={`${consumedDash} ${circumference}`}
                            strokeDashoffset={-availDash}
                          />
                        )}
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight px-3">
                        <span className="text-xs font-bold text-slate-800">{availText}</span>
                        <span className="text-[11px] font-medium text-slate-500 mt-0.5">Available</span>
                      </div>
                      <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute -bottom-1 right-0 translate-y-1 bg-slate-700 text-white text-[10px] font-semibold px-2.5 py-1 rounded shadow-md whitespace-nowrap">
                        Available: {availText}
                      </div>
                    </div>
                  </div>

                  {/* Keka 2x2 Divided Stats Grid */}
                  <div className="border-t border-slate-200 divide-y divide-slate-200 text-left">
                    <div className="grid grid-cols-2 divide-x divide-slate-200">
                      <div className="px-4 py-2.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">AVAILABLE</div>
                        <div className="text-xs font-semibold text-slate-800 mt-0.5">{formatLeaveDays(avail)}</div>
                      </div>
                      <div className="px-4 py-2.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">CONSUMED</div>
                        <div className="text-xs font-semibold text-slate-800 mt-0.5">{formatLeaveDays(consumed)}</div>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 divide-x divide-slate-200">
                      {b.is_accrual && b.accrued_so_far != null ? (
                        <>
                          <div className="px-4 py-2.5">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">ACCRUED SO FAR</div>
                            <div className="text-xs font-semibold text-slate-800 mt-0.5">{formatLeaveDays(b.accrued_so_far)}</div>
                          </div>
                          <div className="px-4 py-2.5">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">ANNUAL QUOTA</div>
                            <div className="text-xs font-semibold text-slate-800 mt-0.5">{formatLeaveDays(b.annual_quota)}</div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="px-4 py-2.5">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">ANNUAL QUOTA</div>
                            <div className="text-xs font-semibold text-slate-800 mt-0.5">{formatLeaveDays(b.annual_quota)}</div>
                          </div>
                          <div className="px-4 py-2.5" />
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {otherBalances.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm px-5 py-4 flex flex-wrap items-center gap-2.5 text-xs">
              <span className="font-semibold text-slate-700">Other Leave Types Available :</span>
              {otherBalances.map((ob, idx) => (
                <React.Fragment key={ob.leave_type_id}>
                  <button
                    type="button"
                    onClick={() => setDetailBalance(ob)}
                    className="font-medium text-slate-800 hover:text-indigo-600 hover:underline"
                  >
                    {ob.leave_type_name}
                  </button>
                  {idx < otherBalances.length - 1 && <span className="text-slate-300">·</span>}
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
      )}
        </>
      )}

      {leaveTab === 'team' && canViewTeamLeaves && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setTeamSubView('balances')}
                className={`px-3.5 py-1.5 rounded-xl font-semibold transition ${teamSubView === 'balances' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
              >
                Balances &amp; Remaining
              </button>
              <button
                type="button"
                onClick={() => setTeamSubView('history')}
                className={`px-3.5 py-1.5 rounded-xl font-semibold transition ${teamSubView === 'history' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
              >
                Leaves Taken ({filteredTeamRecords.length})
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="text"
                placeholder="Search employee or leave type..."
                value={teamSearch}
                onChange={e => setTeamSearch(e.target.value)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 w-56"
              />
              {teamDepts.length > 0 && (
                <select
                  value={teamDeptFilter}
                  onChange={e => setTeamDeptFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium text-slate-700"
                >
                  <option value="">All Departments</option>
                  {teamDepts.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              )}
              {teamSubView === 'history' && (
                <select
                  value={teamStatusFilter}
                  onChange={e => setTeamStatusFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium text-slate-700"
                >
                  <option value="all">All Statuses</option>
                  <option value="approved">Approved</option>
                  <option value="pending">Pending</option>
                  <option value="rejected">Rejected</option>
                </select>
              )}
            </div>
          </div>

          {teamSubView === 'balances' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <span className="font-bold text-slate-900 text-sm">Employee Leave Balances</span>
                <span className="text-xs text-slate-400">{filteredTeamEmps.length} Employee{filteredTeamEmps.length === 1 ? '' : 's'}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 uppercase text-slate-400 font-semibold border-b border-slate-100">
                    <tr>
                      <th className="px-5 py-3">Employee</th>
                      <th className="px-5 py-3">Department</th>
                      <th className="px-5 py-3">Quota</th>
                      <th className="px-5 py-3">Taken</th>
                      <th className="px-5 py-3">Remaining</th>
                      <th className="px-5 py-3">Pending</th>
                      <th className="px-5 py-3">Unpaid</th>
                      <th className="px-5 py-3 text-right">Leaves</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTeamEmps.length === 0 ? (
                      <tr><td colSpan="8" className="text-center py-8 text-slate-400">No employees found in your scope.</td></tr>
                    ) : filteredTeamEmps.map(empRow => (
                      <tr key={empRow.employee_id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3">
                          <div className="font-bold text-slate-900">{empRow.employee_name}</div>
                          <div className="text-[11px] text-slate-400">{empRow.designation_title || empRow.role} · {empRow.employee_code}</div>
                        </td>
                        <td className="px-5 py-3">{empRow.department_name || '—'}</td>
                        <td className="px-5 py-3 font-semibold">{formatLeaveDays(empRow.annual_quota)}</td>
                        <td className="px-5 py-3 font-semibold text-rose-700">{formatLeaveDays(empRow.consumed_days)}</td>
                        <td className="px-5 py-3 font-bold text-teal-700">
                          {formatLeaveDays(empRow.available_days)}
                          {empRow.is_accrual && empRow.remaining_days !== empRow.available_days && (
                            <span className="block text-[10px] font-medium text-slate-400">of {formatLeaveDays(empRow.remaining_days)} yr left</span>
                          )}
                        </td>
                        <td className="px-5 py-3 font-medium text-amber-700">{formatLeaveDays(empRow.pending_days)}</td>
                        <td className="px-5 py-3 text-slate-600">{formatLeaveDays(empRow.unpaid_consumed)}</td>
                        <td className="px-5 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedEmpLeaves(empRow)}
                            className="px-3 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold transition"
                          >
                            View ({empRow.total_requests || 0})
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {teamSubView === 'history' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 font-bold text-slate-900 text-sm">Employee Leave History</div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 uppercase text-slate-400 font-semibold border-b border-slate-100">
                    <tr>
                      <th className="px-5 py-3">Employee</th>
                      <th className="px-5 py-3">Department</th>
                      <th className="px-5 py-3">Leave Type</th>
                      <th className="px-5 py-3">Dates</th>
                      <th className="px-5 py-3">Days</th>
                      <th className="px-5 py-3">Reason</th>
                      <th className="px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTeamRecords.length === 0 ? (
                      <tr><td colSpan="7" className="text-center py-8 text-slate-400">No leave records found.</td></tr>
                    ) : filteredTeamRecords.map(rec => (
                      <tr key={rec.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3">
                          <div className="font-bold text-slate-900">{rec.employee_name}</div>
                          <div className="text-[11px] text-slate-400">{rec.designation_title || rec.employee_code}</div>
                        </td>
                        <td className="px-5 py-3">{rec.department_name || '—'}</td>
                        <td className="px-5 py-3 font-semibold text-indigo-700">{rec.leave_type_name}</td>
                        <td className="px-5 py-3 font-medium text-slate-900">{rec.start_date} → {rec.end_date}</td>
                        <td className="px-5 py-3 font-semibold">{formatLeaveDays(rec.days)}</td>
                        <td className="px-5 py-3">{rec.reason}</td>
                        <td className="px-5 py-3">
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusPillClass(rec.status)}`}>
                            {formatStatusLabel(rec.status)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {selectedEmpLeaves && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">{selectedEmpLeaves.employee_name}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedEmpLeaves.designation_title || selectedEmpLeaves.role}
                  {selectedEmpLeaves.department_name ? ` · ${selectedEmpLeaves.department_name}` : ''}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedEmpLeaves(null)} className="text-slate-400 hover:text-slate-600 text-sm font-bold px-2 py-1">✕</button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-100">
                <div className="text-[10px] font-bold uppercase tracking-wider text-teal-700">Remaining</div>
                <div className="text-sm font-extrabold text-slate-900 mt-0.5">{formatLeaveDays(selectedEmpLeaves.available_days)}</div>
              </div>
              <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-100">
                <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700">Taken</div>
                <div className="text-sm font-extrabold text-slate-900 mt-0.5">{formatLeaveDays(selectedEmpLeaves.consumed_days)}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Annual Quota</div>
                <div className="text-sm font-bold text-slate-900 mt-0.5">{formatLeaveDays(selectedEmpLeaves.annual_quota)}</div>
              </div>
              <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-100">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Pending</div>
                <div className="text-sm font-bold text-amber-900 mt-0.5">{formatLeaveDays(selectedEmpLeaves.pending_days)}</div>
              </div>
            </div>

            <div className="overflow-y-auto border border-slate-200 rounded-2xl flex-1">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 uppercase text-slate-400 font-semibold border-b border-slate-100 sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5">Dates</th>
                    <th className="px-4 py-2.5">Days</th>
                    <th className="px-4 py-2.5">Reason</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(selectedEmpLeaves.leaves || []).length === 0 ? (
                    <tr><td colSpan="5" className="text-center py-8 text-slate-400">No leaves applied yet.</td></tr>
                  ) : selectedEmpLeaves.leaves.map(l => (
                    <tr key={l.id}>
                      <td className="px-4 py-2.5 font-semibold text-indigo-700">{l.leave_type_name}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{l.start_date} → {l.end_date}</td>
                      <td className="px-4 py-2.5">{formatLeaveDays(l.days)}</td>
                      <td className="px-4 py-2.5">{l.reason}</td>
                      <td className="px-4 py-2.5">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${statusPillClass(l.status)}`}>
                          {formatStatusLabel(l.status)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <button type="button" onClick={() => setSelectedEmpLeaves(null)} className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs">Close</button>
            </div>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 mb-4">Apply for Leave</h3>
            {formError && (
              <div className="mb-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {formError}
              </div>
            )}
            <form onSubmit={handleApply} className="space-y-4 text-xs">
              <div>
                <label className="font-semibold block mb-1">Leave Type</label>
                <select value={leaveTypeId} onChange={e => setLeaveTypeId(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50">
                  {leaveTypes.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                {selectedTypeObj?.description && (
                  <p className="text-[11px] text-slate-500 mt-1.5">{selectedTypeObj.description}</p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="font-semibold block mb-1">Start Date</label><input type="date" required value={startDate} onChange={e => { setStartDate(e.target.value); setFormError(''); }} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
                <div><label className="font-semibold block mb-1">End Date</label><input type="date" required min={startDate || undefined} value={endDate} onChange={e => { setEndDate(e.target.value); setFormError(''); }} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
              </div>
              <div><label className="font-semibold block mb-1">Reason</label><textarea required rows="3" value={reason} onChange={e => setReason(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50"></textarea></div>
              <div className="flex justify-end gap-2"><button type="button" onClick={() => { setFormError(''); setModalOpen(false); }} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button><button type="submit" disabled={submitting} className="px-4 py-2 bg-indigo-600 text-white rounded-xl font-semibold">Submit</button></div>
            </form>
          </div>
        </div>
      )}

      {detailBalance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-slate-900">{detailBalance.leave_type_name}</h3>
                </div>
                {detailBalance.description && !(Array.isArray(detailBalance.combined_leave_types) && detailBalance.combined_leave_types.length > 0) && (
                  <p className="text-xs text-slate-500 mt-0.5">{detailBalance.description}</p>
                )}
              </div>
              <button type="button" onClick={() => setDetailBalance(null)} className="text-slate-400 hover:text-slate-600 text-sm font-bold px-2 py-1">✕</button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-100">
                <div className="text-[10px] font-bold uppercase tracking-wider text-teal-700">Available</div>
                <div className="text-sm font-extrabold text-slate-900 mt-0.5">{formatLeaveDays(detailBalance.available_days ?? detailBalance.remaining_days)}</div>
              </div>
              <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-100">
                <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700">Consumed</div>
                <div className="text-sm font-extrabold text-slate-900 mt-0.5">{formatLeaveDays(detailBalance.consumed_days ?? detailBalance.used_days)}</div>
              </div>
              {detailBalance.is_accrual && detailBalance.accrued_so_far != null && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">ACCRUED SO FAR</div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5">{formatLeaveDays(detailBalance.accrued_so_far)}</div>
                </div>
              )}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">ANNUAL QUOTA</div>
                <div className="text-sm font-bold text-slate-900 mt-0.5">{formatLeaveDays(detailBalance.annual_quota)}</div>
              </div>
              <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-100 col-span-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-amber-800">Pending Approval</span>
                <span className="font-bold text-amber-900">{formatLeaveDays(detailBalance.pending_days || 0)}</span>
              </div>
              {Array.isArray(detailBalance.combined_leave_types) && detailBalance.combined_leave_types.length > 0 && (
                <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-100 col-span-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">Combined Annual Pool Includes</div>
                  <div className="text-[11px] text-slate-700 mt-1">{detailBalance.combined_leave_types.join(' · ')}</div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setDetailBalance(null)} className="px-4 py-2 text-xs text-slate-600 font-semibold">Close</button>
              <button
                type="button"
                onClick={() => openApplyForType(detailBalance.leave_type_id)}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs"
              >
                + Apply {detailBalance.leave_type_name}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// 5. WFH TAB
