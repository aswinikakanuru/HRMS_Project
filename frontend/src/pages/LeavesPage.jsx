import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import RequestRoutingBadges from '../components/RequestRoutingBadges';
import { formatStatusLabel, statusPillClass } from '../utils/formatters';

export default function LeavesPage({ user, employee, isManager, showToast }) {
  const [myLeaves, setMyLeaves] = useState([]);
  const [pendingLeaves, setPendingLeaves] = useState([]);
  const [hrTrackingLeaves, setHrTrackingLeaves] = useState([]);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const types = await api('/leaves/types');
      setLeaveTypes(types);
      if (types.length > 0) setLeaveTypeId(prev => prev || String(types[0].id));
      if (employee) setMyLeaves(await api('/leaves/my-leaves'));
      if (isManager) setPendingLeaves(await api('/leaves/pending'));
      if (user?.role === 'HR') setHrTrackingLeaves(await api('/leaves/hr-tracking'));
    } catch {}
  }, [employee, isManager, user]);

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

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Leaves</h2>
        </div>
        <button onClick={() => { setFormError(''); setModalOpen(true); }} className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs">+ Apply Leave</button>
      </div>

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
        <div className="px-6 py-4 border-b border-slate-100 font-bold text-slate-900 text-sm">My Leave Applications</div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 uppercase text-slate-400 font-semibold border-b border-slate-100">
              <tr><th className="px-6 py-3">Applied</th><th className="px-6 py-3">Type</th><th className="px-6 py-3">Dates</th><th className="px-6 py-3">Reason</th><th className="px-6 py-3">Sent To</th><th className="px-6 py-3">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {myLeaves.length === 0 ? (
                <tr><td colSpan="6" className="text-center py-8 text-slate-400">No leave requests yet.</td></tr>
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
    </div>
  );
}

// 5. WFH TAB
