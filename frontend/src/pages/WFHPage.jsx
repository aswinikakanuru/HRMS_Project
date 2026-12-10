import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import RequestRoutingBadges from '../components/RequestRoutingBadges';
import { formatStatusLabel, statusPillClass } from '../utils/formatters';

export default function WFHPage({ user, employee, isManager, showToast }) {
  const [myWfh, setMyWfh] = useState([]);
  const [pendingWfh, setPendingWfh] = useState([]);
  const [hrTrackingWfh, setHrTrackingWfh] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');

  const loadAll = useCallback(async () => {
    try {
      if (employee) setMyWfh(await api('/wfh/my-requests'));
      if (isManager) setPendingWfh(await api('/wfh/pending'));
      if (user?.role === 'HR') setHrTrackingWfh(await api('/wfh/hr-tracking'));
    } catch {}
  }, [employee, isManager, user]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const handleApply = async (e) => {
    e.preventDefault();
    try {
      await api('/wfh/apply', 'POST', { start_date: startDate, end_date: endDate, reason });
      showToast('WFH request submitted');
      setModalOpen(false);
      setReason('');
      loadAll();
    } catch (err) { showToast(err.message, 'error'); }
  };

  const handleReview = async (wfhId, action) => {
    const finalAction = action === 'approve' ? 'approved' : 'rejected';
    const comments = prompt(`Remarks for ${finalAction}:`, finalAction === 'approved' ? 'Approved' : 'Rejected');
    if (comments === null) return;
    try {
      await api(`/wfh/${wfhId}/review`, 'POST', { action: finalAction, comments });
      showToast(`WFH ${finalAction}`);
      loadAll();
    } catch (err) { showToast(err.message, 'error'); }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm flex items-center justify-between">
        <div><h2 className="text-lg font-bold text-slate-900">Work From Home</h2></div>
        <button onClick={() => setModalOpen(true)} className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold text-xs">+ Request WFH</button>
      </div>

      {isManager && pendingWfh.length > 0 && (
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
          <div className="px-6 py-3.5 bg-amber-50/70 border-b border-amber-100 font-bold text-amber-900 text-xs uppercase tracking-wider">Pending WFH Approvals ({pendingWfh.length})</div>
          <div className="divide-y divide-slate-100">
            {pendingWfh.map(req => (
              <div key={req.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                <div>
                  <div className="flex items-center gap-2"><span className="font-bold text-slate-900 text-sm">{req.employee_name}</span><span className="text-slate-400">({req.employee_role})</span><span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusPillClass(req.status)}`}>{formatStatusLabel(req.status)}</span></div>
                  <div className="text-slate-600 mt-1">{req.start_date} to {req.end_date} · {req.reason}</div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => handleReview(req.id, 'approve')} className="px-3.5 py-1.5 bg-emerald-600 text-white font-semibold rounded-xl">Approve</button>
                  <button onClick={() => handleReview(req.id, 'reject')} className="px-3.5 py-1.5 bg-rose-600 text-white font-semibold rounded-xl">Reject</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {user?.role === 'HR' && hrTrackingWfh.length > 0 && (
        <div className="bg-white rounded-2xl border border-violet-200 shadow-sm overflow-hidden">
          <div className="px-6 py-3.5 bg-violet-50/70 border-b border-violet-100 font-bold text-violet-900 text-xs uppercase tracking-wider">
            Sent Requests Awaiting Manager ({hrTrackingWfh.length})
          </div>
          <div className="divide-y divide-slate-100">
            {hrTrackingWfh.map(req => (
              <div key={req.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900 text-sm">{req.employee_name}</span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 ring-1 ring-amber-200">
                      Awaiting Manager ({req.manager_name || 'Assigned Manager'})
                    </span>
                  </div>
                  <div className="text-slate-600 mt-1">{req.start_date} to {req.end_date} · {req.reason}</div>
                </div>
                <RequestRoutingBadges item={req} />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 font-bold text-slate-900 text-sm">My WFH Requests</div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 uppercase text-slate-400 font-semibold border-b border-slate-100">
              <tr><th className="px-6 py-3">Applied</th><th className="px-6 py-3">Dates</th><th className="px-6 py-3">Reason</th><th className="px-6 py-3">Sent To</th><th className="px-6 py-3">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {myWfh.length === 0 ? (
                <tr><td colSpan="5" className="text-center py-8 text-slate-400">No WFH requests yet.</td></tr>
              ) : myWfh.map(w => (
                <tr key={w.id}><td className="px-6 py-3">{new Date(w.applied_at).toLocaleDateString()}</td><td className="px-6 py-3 font-semibold text-slate-900">{w.start_date} → {w.end_date}</td><td className="px-6 py-3">{w.reason}</td><td className="px-6 py-3"><RequestRoutingBadges item={w} /></td><td className="px-6 py-3"><span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusPillClass(w.status)}`}>{formatStatusLabel(w.status)}</span></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 mb-4">Request WFH</h3>
            <form onSubmit={handleApply} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div><label className="font-semibold block mb-1">Start Date</label><input type="date" required value={startDate} onChange={e => setStartDate(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
                <div><label className="font-semibold block mb-1">End Date</label><input type="date" required value={endDate} onChange={e => setEndDate(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
              </div>
              <div><label className="font-semibold block mb-1">Reason</label><textarea required rows="3" value={reason} onChange={e => setReason(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50"></textarea></div>
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button><button type="submit" className="px-4 py-2 bg-indigo-600 text-white rounded-xl font-semibold">Submit</button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// 6. TEAM DIRECTORY, ADMIN-ONLY EMPLOYEE CREATION (Email + OTP), & HR-ONLY ASSIGNMENT (Role / Designation / Manager)
