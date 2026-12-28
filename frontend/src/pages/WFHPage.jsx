import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import RequestRoutingBadges from '../components/RequestRoutingBadges';
import { formatStatusLabel, statusPillClass } from '../utils/formatters';

export default function WFHPage({ user, employee, isManager, showToast }) {
  const isHROnly = user?.role === 'HR';
  const [myWfh, setMyWfh] = useState([]);
  const [pendingWfh, setPendingWfh] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [requestType, setRequestType] = useState('Work From Home');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');

  const loadAll = useCallback(async () => {
    try {
      if (employee) setMyWfh(await api('/wfh/my-requests'));
      if (isManager && !isHROnly) setPendingWfh(await api('/wfh/pending'));
    } catch {}
  }, [employee, isManager, isHROnly]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const handleApply = async (e) => {
    e.preventDefault();
    if (startDate && endDate && endDate < startDate) {
      return showToast('End date cannot be earlier than start date', 'error');
    }
    try {
      await api('/wfh/apply', 'POST', {
        request_type: requestType,
        start_date: startDate,
        end_date: endDate,
        reason,
      });
      showToast(`${requestType} request submitted`);
      setModalOpen(false);
      setRequestType('Work From Home');
      setReason('');
      loadAll();
    } catch (err) { showToast(err.message, 'error'); }
  };

  const handleReview = async (wfhId, action, reqType) => {
    const finalAction = action === 'approve' ? 'approved' : 'rejected';
    const comments = prompt(`Remarks for ${finalAction}:`, finalAction === 'approved' ? 'Approved' : 'Rejected');
    if (comments === null) return;
    const label = reqType === 'On Duty' ? 'On Duty' : 'WFH';
    try {
      await api(`/wfh/${wfhId}/review`, 'POST', { action: finalAction, comments });
      showToast(`${label} ${finalAction}`);
      loadAll();
    } catch (err) { showToast(err.message, 'error'); }
  };

  const typeBadgeClass = (t) =>
    t === 'On Duty'
      ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
      : 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200';

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Work From Home &amp; On Duty</h2>
        </div>
        <button
          onClick={() => {
            setRequestType('Work From Home');
            setModalOpen(true);
          }}
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm"
        >
          + Request WFH / On Duty
        </button>
      </div>

      {isManager && !isHROnly && pendingWfh.length > 0 && (
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
          <div className="px-6 py-3.5 bg-amber-50/70 border-b border-amber-100 font-bold text-amber-900 text-xs uppercase tracking-wider">
            Pending WFH / On Duty Approvals ({pendingWfh.length})
          </div>
          <div className="divide-y divide-slate-100">
            {pendingWfh.map(req => {
              const rType = req.request_type || 'Work From Home';
              return (
                <div key={req.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-slate-900 text-sm">{req.employee_name}</span>
                      <span className="text-slate-400">({req.employee_role})</span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${typeBadgeClass(rType)}`}>{rType}</span>
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusPillClass(req.status)}`}>{formatStatusLabel(req.status)}</span>
                    </div>
                    <div className="text-slate-600 mt-1">{req.start_date} to {req.end_date} · {req.reason}</div>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => handleReview(req.id, 'approve', rType)} className="px-3.5 py-1.5 bg-emerald-600 text-white font-semibold rounded-xl">Approve</button>
                    <button onClick={() => handleReview(req.id, 'reject', rType)} className="px-3.5 py-1.5 bg-rose-600 text-white font-semibold rounded-xl">Reject</button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 font-bold text-slate-900 text-sm">My WFH / On Duty Requests</div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 uppercase text-slate-400 font-semibold border-b border-slate-100">
              <tr>
                <th className="px-6 py-3">Applied</th>
                <th className="px-6 py-3">Type</th>
                <th className="px-6 py-3">Dates</th>
                <th className="px-6 py-3">Reason</th>
                <th className="px-6 py-3">Sent To</th>
                <th className="px-6 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {myWfh.length === 0 ? (
                <tr><td colSpan="6" className="text-center py-8 text-slate-400">No WFH or On Duty requests yet.</td></tr>
              ) : myWfh.map(w => {
                const rType = w.request_type || 'Work From Home';
                return (
                  <tr key={w.id}>
                    <td className="px-6 py-3">{new Date(w.applied_at).toLocaleDateString()}</td>
                    <td className="px-6 py-3">
                      <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold ${typeBadgeClass(rType)}`}>{rType}</span>
                    </td>
                    <td className="px-6 py-3 font-semibold text-slate-900">{w.start_date} → {w.end_date}</td>
                    <td className="px-6 py-3">{w.reason}</td>
                    <td className="px-6 py-3"><RequestRoutingBadges item={w} /></td>
                    <td className="px-6 py-3"><span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusPillClass(w.status)}`}>{formatStatusLabel(w.status)}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">Request WFH / On Duty</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 text-sm">✕</button>
            </div>
            <form onSubmit={handleApply} className="space-y-4 text-xs">
              <div>
                <label className="font-semibold block mb-1.5">Request Type</label>
                <div className="grid grid-cols-2 gap-2.5">
                  {['Work From Home', 'On Duty'].map(opt => {
                    const selected = requestType === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setRequestType(opt)}
                        className={`p-2.5 rounded-xl border text-left transition ${
                          selected
                            ? 'border-indigo-600 bg-indigo-50/70 text-indigo-800 font-bold ring-1 ring-indigo-200'
                            : 'border-slate-200 bg-slate-50 text-slate-700 font-semibold hover:bg-white'
                        }`}
                      >
                        <div>{opt}</div>
                        <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                          {opt === 'On Duty' ? 'Client visit / Field work' : 'Remote / Home office'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="font-semibold block mb-1">Start Date</label><input type="date" required value={startDate} onChange={e => setStartDate(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
                <div><label className="font-semibold block mb-1">End Date</label><input type="date" required min={startDate || undefined} value={endDate} onChange={e => setEndDate(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
              </div>
              <div>
                <label className="font-semibold block mb-1">Reason</label>
                <textarea
                  required
                  rows="3"
                  placeholder={requestType === 'On Duty' ? 'Client meeting, field visit, or business travel details...' : 'Work from home reason...'}
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                  className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50"
                ></textarea>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold">Submit</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
