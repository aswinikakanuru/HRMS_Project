import React, { useCallback, useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { API_BASE, api } from '../api/client';
import Avatar from '../components/Avatar';
import RequestRoutingBadges from '../components/RequestRoutingBadges';
import {
  formatClockTime12,
  formatShortCelebrationDate,
  formatStatusLabel,
  formatTime12,
  statusPillClass,
} from '../utils/formatters';

export default function DashboardPage({ user, employee, showToast, onEmployeeUpdated, onNotifsUpdated }) {
  const navigate = useNavigate();
  const location = useLocation();
  const outletCtx = useOutletContext() || {};
  const onOpenPicModal = outletCtx.onOpenPicModal || (() => {});
  const isHomeDashboardActive =
    location.pathname === '/home' ||
    location.pathname === '/home/' ||
    location.pathname.startsWith('/home/dashboard');
  const [documents, setDocuments] = useState([]);
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [docType, setDocType] = useState('Aadhaar');
  const [docNumber, setDocNumber] = useState('');
  const [docFile, setDocFile] = useState(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [summary, setSummary] = useState(null);
  const [overview, setOverview] = useState(null);
  const [celebrations, setCelebrations] = useState({ birthdays: [], work_anniversaries: [] });
  const [histData, setHistData] = useState({ leave_history: [], wfh_history: [] });
  const [notifications, setNotifications] = useState([]);
  const [histTab, setHistTab] = useState('all');
  const [dirQuery, setDirQuery] = useState('');
  const [dirResults, setDirResults] = useState([]);
  const [dirOpen, setDirOpen] = useState(false);
  const [selectedPerson, setSelectedPerson] = useState(null);
  const [loading, setLoading] = useState(true);
  const [clockLoading, setClockLoading] = useState(false);
  const [personalModalOpen, setPersonalModalOpen] = useState(false);
  const [pFirstName, setPFirstName] = useState('');
  const [pLastName, setPLastName] = useState('');
  const [pPersonalEmail, setPPersonalEmail] = useState('');
  const [pPhone, setPPhone] = useState('');
  const [pDob, setPDob] = useState('');
  const [pGraduation, setPGraduation] = useState('');
  const [pWorkMode, setPWorkMode] = useState('On-site');
  const [pLocation, setPLocation] = useState('');
  const [pFatherName, setPFatherName] = useState('');
  const [pMotherName, setPMotherName] = useState('');
  const [pGender, setPGender] = useState('');
  const [pPermanentAddress, setPPermanentAddress] = useState('');
  const [pResidentialAddress, setPResidentialAddress] = useState('');
  const [pEmergencyContact, setPEmergencyContact] = useState('');
  const [savingPersonal, setSavingPersonal] = useState(false);
  const [clockTime12, setClockTime12] = useState(() =>
    new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })
  );

  const handleDirSearch = async (val) => {
    setDirQuery(val);
    if (!val.trim()) {
      setDirResults([]);
      setDirOpen(false);
      return;
    }
    try {
      const res = await api(`/employees/directory?q=${encodeURIComponent(val.trim())}`);
      setDirResults(res);
      setDirOpen(true);
    } catch {}
  };

  const loadData = useCallback(async () => {
    try {
      const celebPromise = api('/dashboard/celebrations').catch(() => ({ birthdays: [], work_anniversaries: [] }));
      const notifPromise = api('/notifications/?unread_only=true').catch(() => []);
      if (employee) {
        const [sum, hist, celeb, docs, notifs] = await Promise.all([
          api('/dashboard/my-summary'),
          api('/dashboard/history'),
          celebPromise,
          api('/employees/me/documents').catch(() => []),
          notifPromise,
        ]);
        setSummary(sum);
        if (hist) setHistData(hist);
        if (celeb) setCelebrations(celeb);
        if (Array.isArray(docs)) setDocuments(docs);
        if (Array.isArray(notifs)) setNotifications(notifs);
      } else {
        const [celeb, notifs] = await Promise.all([celebPromise, notifPromise]);
        if (celeb) setCelebrations(celeb);
        if (Array.isArray(notifs)) setNotifications(notifs);
      }
      if (['Leadership', 'Admin', 'HR', 'Manager'].includes(user?.role)) {
        setOverview(await api('/dashboard/overview'));
      }
    } catch {} finally {
      setLoading(false);
    }
  }, [employee, user]);

  const handleDismissLeaveNotification = async (notifId) => {
    setNotifications(prev => prev.filter(n => n.id !== notifId));
    try {
      await api(`/notifications/${notifId}`);
      if (onNotifsUpdated) onNotifsUpdated();
    } catch {}
  };

  
  useEffect(() => { loadData(); }, [loadData]);
 
  const att = summary?.today_attendance;
  const shift = summary?.shift;
  const isClockedIn = att?.clocked_in;
  const checkInTime = att?.check_in;
  const checkOutTime = att?.check_out;

  useEffect(() => {
    const updateClock = () => {
      setClockTime12(
        new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })
      );
    };
    updateClock();
    const id = setInterval(updateClock, 1000);
    return () => clearInterval(id);
  }, []);

  const handleClockAction = async (action) => {
    setClockLoading(true);
    try {
      await api(`/attendance/${action}`, 'POST');
      showToast(action === 'clock-in' ? 'Clocked in (Present)' : 'Clocked out');
      loadData();
    } catch (err) { showToast(err.message, 'error'); } finally { setClockLoading(false); }
  };

  const openPersonalModal = () => {
    setPFirstName(summary?.firstname || employee?.firstname || '');
    setPLastName(summary?.lastname || employee?.lastname || '');
    setPPersonalEmail(summary?.personal_email || employee?.personal_email || '');
    setPPhone(summary?.phone || employee?.phone || '');
    setPDob(summary?.date_of_birth || employee?.date_of_birth || '');
    setPGraduation(summary?.graduation || employee?.graduation || '');
    const rawWm = summary?.work_mode || employee?.work_mode || 'On-site';
    setPWorkMode(rawWm === 'WFO' ? 'On-site' : rawWm);
    setPLocation(summary?.location || employee?.location || '');
    setPFatherName(summary?.father_name || employee?.father_name || '');
    setPMotherName(summary?.mother_name || employee?.mother_name || '');
    setPGender(summary?.gender || employee?.gender || '');
    setPPermanentAddress(summary?.permanent_address || employee?.permanent_address || '');
    setPResidentialAddress(summary?.residential_address || employee?.residential_address || '');
    setPEmergencyContact(summary?.emergency_contact_number || employee?.emergency_contact_number || '');
    setPersonalModalOpen(true);
  };

  const handleSavePersonal = async (e) => {
    e.preventDefault();
    setSavingPersonal(true);
    try {
      const updated = await api('/employees/me/personal-details', 'PATCH', {
        firstname: pFirstName.trim(),
        lastname: pLastName.trim(),
        personal_email: pPersonalEmail.trim() || null,
        phone: pPhone.trim() || null,
        date_of_birth: pDob || null,
        graduation: pGraduation.trim() || null,
        work_mode: pWorkMode || 'On-site',
        location: pLocation.trim() || null,
        father_name: pFatherName.trim() || null,
        mother_name: pMotherName.trim() || null,
        gender: pGender.trim() || null,
        permanent_address: pPermanentAddress.trim() || null,
        residential_address: pResidentialAddress.trim() || null,
        emergency_contact_number: pEmergencyContact.trim() || null,
      });
      if (onEmployeeUpdated) onEmployeeUpdated(updated);
      showToast('Personal details updated');
      setPersonalModalOpen(false);
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally { setSavingPersonal(false); }
  };

  const handleUploadDocument = async (e) => {
    e.preventDefault();
    if (!docFile) return showToast('Please choose a file to upload', 'error');
    setUploadingDoc(true);
    try {
      const fd = new FormData();
      fd.append('file', docFile, docFile.name);
      fd.append('document_type', docType);
      if (docNumber.trim()) fd.append('document_number', docNumber.trim());
      await api('/employees/me/documents', 'POST', fd);
      showToast(`${docType} document uploaded`);
      setDocModalOpen(false);
      setDocNumber('');
      setDocFile(null);
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleDeleteDocument = async (doc) => {
    if (!confirm(`Delete ${doc.document_type} document?`)) return;
    try {
      await api(`/employees/me/documents/${doc.id}`, 'DELETE');
      showToast(`${doc.document_type} document deleted`);
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  if (loading) return <div className="p-12 text-center text-slate-400 text-sm">Loading dashboard...</div>;

  const shiftLabel = shift ? `${formatTime12(shift.start_time)} – ${formatTime12(shift.end_time)}` : '9:30 AM – 6:30 PM';
  const todayStatus = isClockedIn ? 'Present' : 'Absent';

  const leaveHist = histData?.leave_history || [];
  const wfhHist = histData?.wfh_history || [];
  const allActivity = [
    ...leaveHist.map(l => ({ ...l, key: `lv-${l.id}`, kind: 'Leave', employee: l.employee_name, code: l.employee_code, when: `${l.start_date} → ${l.end_date}`, detail: `${l.leave_type}: ${l.reason}`, status: l.status, sortKey: l.applied_at || l.start_date })),
    ...wfhHist.map(w => ({ ...w, key: `wfh-${w.id}`, kind: w.request_type === 'On Duty' ? 'On Duty' : 'WFH', employee: w.employee_name, code: w.employee_code, when: `${w.start_date} → ${w.end_date}`, detail: w.reason, status: w.status, sortKey: w.applied_at || w.start_date })),
  ].sort((a, b) => String(b.sortKey).localeCompare(String(a.sortKey)));

  const birthdaysList = celebrations?.birthdays || [];
  const anniversariesList = celebrations?.work_anniversaries || [];
  const leaveDecisionNotifs = notifications.filter(n => {
    const t = (n.title || '').trim().toLowerCase();
    return t === 'leave approved' || t === 'leave rejected';
  });

  const dashboardSection = (
        <>
      {/* Keka-style Company People Search Bar */}
      <div className="relative">
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm px-4 py-2.5 flex items-center gap-3 focus-within:ring-2 focus-within:ring-indigo-500">
          <svg className="w-4 h-4 text-slate-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-4.35-4.35M10.5 18a7.5 7.5 0 100-15 7.5 7.5 0 000 15z" />
          </svg>
          <input
            type="text"
            value={dirQuery}
            onFocus={() => { if (dirQuery.trim()) setDirOpen(true); }}
            onChange={(e) => handleDirSearch(e.target.value)}
            placeholder="Search by employee name or empId"
            className="w-full text-xs text-slate-800 placeholder-slate-400 bg-transparent focus:outline-none"
          />
          {dirQuery && (
            <button
              type="button"
              onClick={() => { setDirQuery(''); setDirResults([]); setDirOpen(false); setSelectedPerson(null); }}
              className="text-slate-400 hover:text-slate-600 text-xs font-bold px-1.5"
            >
              ✕
            </button>
          )}
        </div>

        {dirOpen && (
          <div className="absolute left-0 right-0 mt-2 bg-white rounded-2xl border border-slate-200 shadow-xl z-30 max-h-72 overflow-y-auto divide-y divide-slate-100">
            {dirResults.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-400">No matching employee found.</div>
            ) : dirResults.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => { setSelectedPerson(p); setDirOpen(false); }}
                className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-indigo-50/50 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={p.name} src={p.profile_pic} sizeClass="w-8 h-8 text-xs" />
                  <span className="text-xs font-semibold text-slate-900 truncate">{p.name}</span>
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 flex-shrink-0">
                  {p.employee_code}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {selectedPerson && (
        <div className="bg-white rounded-2xl border border-indigo-200/80 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <Avatar name={selectedPerson.name} src={selectedPerson.profile_pic} sizeClass="w-14 h-14 text-base" />
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-sm font-extrabold text-slate-900">{selectedPerson.name}</h4>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full font-semibold bg-indigo-50 text-indigo-700">{selectedPerson.role}</span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">{selectedPerson.employee_code}</span>
              </div>
              <div className="text-xs text-slate-600">{selectedPerson.email}</div>
            </div>
          </div>

          <div className="flex items-center gap-6">
            <div className="text-xs sm:text-right">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Reporting Manager</div>
              <div className="font-bold text-slate-800">{selectedPerson.manager_name || 'Not Assigned'}</div>
              {selectedPerson.manager_email && <div className="text-[11px] text-indigo-600">{selectedPerson.manager_email}</div>}
            </div>
            {selectedPerson.role !== 'HR' && (
              <div className="text-xs sm:text-right">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">HR</div>
                <div className="font-bold text-slate-800">{selectedPerson.hr_name || 'Not Assigned'}</div>
                {selectedPerson.hr_email && <div className="text-[11px] text-violet-600">{selectedPerson.hr_email}</div>}
              </div>
            )}
            <button type="button" onClick={() => setSelectedPerson(null)} className="text-slate-400 hover:text-slate-600 text-xs font-bold px-2 py-1">✕</button>
          </div>
        </div>
      )}

      {/* Hero Banner & Today's Log */}
      <div className="hrms-hero rounded-3xl p-6 sm:p-8 text-white shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-center gap-5">
          <div className="relative group flex-shrink-0">
            <button
              type="button"
              onClick={onOpenPicModal}
              title="Upload or edit profile photo"
              className="rounded-full ring-4 ring-white/25 hover:ring-white/60 transition block"
            >
              <Avatar
                name={summary?.employee_name || user?.name}
                src={employee?.profile_pic}
                sizeClass="w-16 h-16 sm:w-20 sm:h-20 text-xl sm:text-2xl"
                ringClass="bg-white/20 text-white"
              />
            </button>
            <button
              type="button"
              onClick={onOpenPicModal}
              className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-white text-indigo-700 shadow-md flex items-center justify-center hover:bg-indigo-50 transition"
              title="Edit photo"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536M9 13l6.586-6.586a2 2 0 112.828 2.828L11.828 15.828a2 2 0 01-.878.515L7 17l.657-3.95a2 2 0 01.515-.878z" />
              </svg>
            </button>
          </div>

          <div className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-indigo-200">
              {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Welcome {summary?.employee_name || user?.name}!
            </h2>
          </div>
        </div>

        <div className="bg-white/15 backdrop-blur-md rounded-2xl p-4 sm:p-5 border border-white/20 flex items-center justify-between gap-5 min-w-[300px]">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] uppercase tracking-wider text-indigo-100 font-semibold">Today's Log</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isClockedIn ? 'bg-emerald-400/90 text-slate-900' : 'bg-white/20 text-white'}`}>
                {todayStatus}
              </span>
            </div>
            <div className="text-[11px] text-indigo-100/80 mt-1.5">Clock Time</div>
            <div className="text-lg font-bold tracking-tight">
              {clockTime12}
            </div>
            {isClockedIn && checkInTime && (
              <div className="text-[11px] text-indigo-100/90 mt-0.5">
                Clocked In: <span className="font-semibold">{formatClockTime12(checkInTime)}</span>
                {checkOutTime && <> · Out: <span className="font-semibold">{formatClockTime12(checkOutTime)}</span></>}
              </div>
            )}
          </div>

          <div className="flex flex-col items-end gap-1.5">
            {!isClockedIn ? (
              <button onClick={() => handleClockAction('clock-in')} disabled={clockLoading} className="px-4 py-2 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 text-xs font-bold shadow-sm transition">
                {clockLoading ? '...' : 'Clock In'}
              </button>
            ) : !checkOutTime ? (
              <button onClick={() => handleClockAction('clock-out')} disabled={clockLoading} className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold shadow-sm transition">
                {clockLoading ? '...' : 'Clock Out'}
              </button>
            ) : (
              <span className="px-3 py-1.5 rounded-xl bg-white/20 text-xs font-semibold">Completed</span>
            )}
          </div>
        </div>
      </div>

      {/* Leave Approval / Rejection Notifications (Home Dashboard Only) */}
      {leaveDecisionNotifs.length > 0 && (
        <div className="space-y-2.5">
          {leaveDecisionNotifs.map(n => {
            const isApproved = (n.title || '').trim().toLowerCase() === 'leave approved';
            return (
              <div
                key={n.id}
                className={`rounded-2xl border p-4 shadow-sm flex items-start justify-between gap-4 ${
                  isApproved
                    ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                    : 'bg-rose-50/80 border-rose-200 text-rose-950'
                }`}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      isApproved ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                    }`}>
                      {isApproved ? 'Approved' : 'Rejected'}
                    </span>
                    <span className="text-xs font-bold">{n.title}</span>
                    {n.created_at && (
                      <span className="text-[10px] opacity-60">{new Date(n.created_at).toLocaleString()}</span>
                    )}
                  </div>
                  <div className="text-xs opacity-90">{n.message}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDismissLeaveNotification(n.id)}
                  title="Dismiss notification"
                  className="text-xs font-bold opacity-60 hover:opacity-100 px-2 py-1 rounded-lg"
                >
                  ✕
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Role-scoped Pending Approvals */}
      {overview && (
        <div className={`grid grid-cols-1 ${user?.role === 'HR' ? 'sm:grid-cols-2' : 'sm:grid-cols-3'} gap-4`}>
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm">
            <div className="text-xs font-semibold text-slate-400">Total Workforce</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{overview.total_employees}</div>
          </div>
          <div onClick={() => navigate('/leaves')} className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm cursor-pointer hover:border-indigo-300 transition">
            <div className="text-xs font-semibold text-slate-400">Pending Leaves</div>
            <div className="text-2xl font-extrabold text-amber-600 mt-1">{overview.pending_approvals?.leaves || 0}</div>
          </div>
          {user?.role !== 'HR' && (
            <div onClick={() => navigate('/wfh')} className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm cursor-pointer hover:border-indigo-300 transition">
              <div className="text-xs font-semibold text-slate-400">Pending WFH</div>
              <div className="text-2xl font-extrabold text-indigo-600 mt-1">{overview.pending_approvals?.wfh || 0}</div>
            </div>
          )}
        </div>
      )}

      {/* History (Leaves & WFH) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="font-bold text-slate-900 text-base">History</h3>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {[
              { id: 'all', label: 'All' },
              { id: 'leaves', label: 'Leaves' },
              { id: 'wfh', label: 'WFH' },
            ].map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => setHistTab(t.id)}
                className={`px-3 py-1.5 rounded-xl font-semibold transition ${histTab === t.id ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          {histTab === 'all' && (
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50 uppercase text-slate-400 font-semibold border-b border-slate-100">
                <tr><th className="px-5 py-3">Type</th><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Dates</th><th className="px-5 py-3">Details</th><th className="px-5 py-3">Sent To</th><th className="px-5 py-3">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allActivity.length === 0 ? (
                  <tr><td colSpan="6" className="text-center py-8 text-slate-400">No leave or WFH history yet.</td></tr>
                ) : allActivity.map(item => (
                  <tr key={item.key} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-semibold text-indigo-700">{item.kind}</td>
                    <td className="px-5 py-3 font-semibold text-slate-900">{item.employee} {item.code ? <span className="text-slate-400 font-mono">({item.code})</span> : ''}</td>
                    <td className="px-5 py-3">{item.when}</td>
                    <td className="px-5 py-3 text-slate-600">{item.detail}</td>
                    <td className="px-5 py-3"><RequestRoutingBadges item={item} /></td>
                    <td className="px-5 py-3">
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusPillClass(item.status)}`}>
                        {formatStatusLabel(item.status)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {histTab === 'leaves' && (
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50 uppercase text-slate-400 font-semibold border-b border-slate-100">
                <tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Type</th><th className="px-5 py-3">Dates</th><th className="px-5 py-3">Reason</th><th className="px-5 py-3">Sent To</th><th className="px-5 py-3">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leaveHist.length === 0 ? (
                  <tr><td colSpan="6" className="text-center py-8 text-slate-400">No leave history.</td></tr>
                ) : leaveHist.map(l => (
                  <tr key={l.id}>
                    <td className="px-5 py-3 font-semibold text-slate-900">{l.employee_name}</td>
                    <td className="px-5 py-3">{l.leave_type}</td>
                    <td className="px-5 py-3">{l.start_date} → {l.end_date}</td>
                    <td className="px-5 py-3">{l.reason}</td>
                    <td className="px-5 py-3"><RequestRoutingBadges item={l} /></td>
                    <td className="px-5 py-3"><span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusPillClass(l.status)}`}>{formatStatusLabel(l.status)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {histTab === 'wfh' && (
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50 uppercase text-slate-400 font-semibold border-b border-slate-100">
                <tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Dates</th><th className="px-5 py-3">Reason</th><th className="px-5 py-3">Sent To</th><th className="px-5 py-3">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {wfhHist.length === 0 ? (
                  <tr><td colSpan="5" className="text-center py-8 text-slate-400">No WFH history.</td></tr>
                ) : wfhHist.map(w => (
                  <tr key={w.id}>
                    <td className="px-5 py-3 font-semibold text-slate-900">{w.employee_name}</td>
                    <td className="px-5 py-3">{w.start_date} → {w.end_date}</td>
                    <td className="px-5 py-3">{w.reason}</td>
                    <td className="px-5 py-3"><RequestRoutingBadges item={w} /></td>
                    <td className="px-5 py-3"><span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusPillClass(w.status)}`}>{formatStatusLabel(w.status)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Reporting Manager (at bottom of Home) */}
      <div className={`grid grid-cols-1 ${user?.role !== 'HR' ? 'sm:grid-cols-2' : ''} gap-4`}>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Reporting Manager</div>
            <div className="text-sm font-bold text-slate-900 mt-0.5">
              {summary?.manager_name || 'Not Assigned'}
            </div>
          </div>
          {summary?.manager_email && (
            <div className="text-xs font-medium text-indigo-600">{summary.manager_email}</div>
          )}
        </div>
        {user?.role !== 'HR' && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">HR</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5">
                {summary?.hr_name || 'Not Assigned'}
              </div>
            </div>
            {summary?.hr_email && (
              <div className="text-xs font-medium text-violet-600">{summary.hr_email}</div>
            )}
          </div>
        )}
      </div>

      {/* Birthdays & Work Anniversaries */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-bold text-slate-900 text-sm">Birthdays</h3>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700">
              {birthdaysList.filter(b => b.is_today).length > 0
                ? `${birthdaysList.filter(b => b.is_today).length} Today`
                : `${birthdaysList.length}`}
            </span>
          </div>
          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {birthdaysList.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">No birthdays in the next 15 days.</div>
            ) : birthdaysList.map(b => (
              <div key={b.employee_id} className={`px-5 py-3 flex items-center justify-between gap-3 ${b.is_today ? 'bg-rose-50/40' : ''}`}>
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={b.employee_name} src={b.profile_pic} sizeClass="w-9 h-9 text-xs" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{b.employee_name}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {formatShortCelebrationDate(b.celebration_date)}{b.department ? ` · ${b.department}` : ''}
                    </div>
                  </div>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold flex-shrink-0 ${
                  b.is_today ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-600'
                }`}>
                  {b.is_today ? 'Today' : (b.days_until === 1 ? 'Tomorrow' : `In ${b.days_until}d`)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-bold text-slate-900 text-sm">Work Anniversaries</h3>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700">
              {anniversariesList.filter(a => a.is_today).length > 0
                ? `${anniversariesList.filter(a => a.is_today).length} Today`
                : `${anniversariesList.length}`}
            </span>
          </div>
          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {anniversariesList.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">No work anniversaries in the next 15 days.</div>
            ) : anniversariesList.map(a => (
              <div key={a.employee_id} className={`px-5 py-3 flex items-center justify-between gap-3 ${a.is_today ? 'bg-indigo-50/40' : ''}`}>
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={a.employee_name} src={a.profile_pic} sizeClass="w-9 h-9 text-xs" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{a.employee_name}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {formatShortCelebrationDate(a.celebration_date)} · {a.years} {a.years === 1 ? 'Year' : 'Years'}{a.department ? ` · ${a.department}` : ''}
                    </div>
                  </div>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold flex-shrink-0 ${
                  a.is_today ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                }`}>
                  {a.is_today ? 'Today' : (a.days_until === 1 ? 'Tomorrow' : `In ${a.days_until}d`)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
        </>
  );

  const personalSection = (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
            <h3 className="font-bold text-slate-900 text-base">Personal Details</h3>
            <button
              type="button"
              onClick={openPersonalModal}
              className="px-3.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold text-xs transition"
            >
              Edit Details
            </button>
          </div>
          <div className="p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Full Name</div>
              <div className="font-bold text-slate-900 mt-1">{summary?.employee_name || (employee ? `${employee.firstname} ${employee.lastname}`.trim() : user?.name) || '—'}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Personal Email</div>
              <div className="font-semibold text-slate-800 mt-1 break-all">{summary?.personal_email || employee?.personal_email || 'Not Added'}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Office Email</div>
              <div className="font-semibold text-indigo-700 mt-1 break-all">{summary?.office_email || summary?.employee_email || employee?.email || user?.email || '—'}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Phone Number</div>
              <div className="font-semibold text-slate-800 mt-1">{summary?.phone || employee?.phone || 'Not Added'}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Date of Birth</div>
              <div className="font-semibold text-slate-800 mt-1">{summary?.date_of_birth || employee?.date_of_birth || 'Not Added'}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Date of Joining</div>
              <div className="font-semibold text-slate-800 mt-1">{summary?.joining_date || employee?.joining_date || 'Not Added'}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Graduation</div>
              <div className="font-semibold text-slate-800 mt-1">{summary?.graduation || employee?.graduation || 'Not Added'}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Work Mode</div>
              <div className="mt-1">
                {(() => {
                  const rawMode = summary?.work_mode || employee?.work_mode || 'On-site';
                  const mode = rawMode === 'WFO' ? 'On-site' : rawMode;
                  const cls = mode === 'Remote'
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                    : mode === 'Hybrid'
                    ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                    : 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200';
                  return (
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${cls}`}>
                      {mode}
                    </span>
                  );
                })()}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Location</div>
              <div className="font-semibold text-slate-800 mt-1">{summary?.location || employee?.location || 'Not Added'}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Father Name</div>
              <div className="font-semibold text-slate-800 mt-1">{summary?.father_name || employee?.father_name || 'Not Added'}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Mother Name</div>
              <div className="font-semibold text-slate-800 mt-1">{summary?.mother_name || employee?.mother_name || 'Not Added'}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Gender</div>
              <div className="font-semibold text-slate-800 mt-1">{summary?.gender || employee?.gender || 'Not Added'}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Emergency Contact Number</div>
              <div className="font-semibold text-slate-800 mt-1">{summary?.emergency_contact_number || employee?.emergency_contact_number || 'Not Added'}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 sm:col-span-2 lg:col-span-1">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Permanent Address</div>
              <div className="font-semibold text-slate-800 mt-1 break-words">{summary?.permanent_address || employee?.permanent_address || 'Not Added'}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 sm:col-span-2 lg:col-span-2">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Residential Address</div>
              <div className="font-semibold text-slate-800 mt-1 break-words">{summary?.residential_address || employee?.residential_address || 'Not Added'}</div>
            </div>
          </div>
        </div>
  );

  const documentsSection = (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
            <h3 className="font-bold text-slate-900 text-base">Documents</h3>
            <button
              type="button"
              onClick={() => setDocModalOpen(true)}
              className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs transition"
            >
              + Upload Document
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50 uppercase text-slate-400 font-semibold border-b border-slate-100">
                <tr>
                  <th className="px-6 py-3">Document Type</th>
                  <th className="px-6 py-3">Number</th>
                  <th className="px-6 py-3">File</th>
                  <th className="px-6 py-3">Uploaded</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {documents.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="text-center py-8 text-slate-400">
                      No documents uploaded yet. Aadhaar, PAN & other documents are optional.
                    </td>
                  </tr>
                ) : documents.map(d => {
                  const docHref = d.file_url?.startsWith('http') ? d.file_url : `${API_BASE}${d.file_url}`;
                  return (
                    <tr key={d.id} className="hover:bg-slate-50/70">
                      <td className="px-6 py-3 font-semibold text-indigo-700">{d.document_type}</td>
                      <td className="px-6 py-3 font-mono text-slate-600">{d.document_number || '—'}</td>
                      <td className="px-6 py-3 text-slate-600">{d.original_filename || 'Document'}</td>
                      <td className="px-6 py-3 text-slate-500">{d.uploaded_at ? new Date(d.uploaded_at).toLocaleDateString() : '—'}</td>
                      <td className="px-6 py-3 text-right space-x-3">
                        <a href={docHref} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline font-semibold">View</a>
                        <button type="button" onClick={() => handleDeleteDocument(d)} className="text-rose-600 hover:underline font-semibold">Delete</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
  );

  return (
    <div className="space-y-6">
      {/* Home Sub-Tabs (React Router) */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <NavLink
          to="/home/dashboard"
          className={() =>
            `px-4 py-2 rounded-xl text-xs font-semibold transition ${
              isHomeDashboardActive ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-white'
            }`
          }
        >
          Dashboard
        </NavLink>
        <NavLink
          to="/home/personal-details"
          className={({ isActive }) =>
            `px-4 py-2 rounded-xl text-xs font-semibold transition ${
              isActive ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-white'
            }`
          }
        >
          Personal Details
        </NavLink>
        <NavLink
          to="/home/documents"
          className={({ isActive }) =>
            `px-4 py-2 rounded-xl text-xs font-semibold transition ${
              isActive ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-white'
            }`
          }
        >
          Documents
        </NavLink>
      </div>

      <Routes>
        <Route index element={dashboardSection} />
        <Route path="dashboard" element={dashboardSection} />
        <Route path="personal-details" element={personalSection} />
        <Route path="documents" element={documentsSection} />
        <Route path="*" element={<Navigate to="/home" replace />} />
      </Routes>

      {docModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">Upload Optional Document</h3>
              <button type="button" onClick={() => setDocModalOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>
            <form onSubmit={handleUploadDocument} className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Document Type</label>
                <select value={docType} onChange={e => setDocType(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50">
                  <option value="Aadhaar">Aadhaar</option>
                  <option value="PAN">PAN</option>
                  <option value="Passport">Passport</option>
                  <option value="Driving License">Driving License</option>
                  <option value="Education Certificate">Education Certificate</option>
                  <option value="Offer Letter">Offer Letter</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Document Number (Optional)</label>
                <input type="text" placeholder="e.g. Aadhaar / PAN number" value={docNumber} onChange={e => setDocNumber(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">File (PDF, PNG, JPG, WEBP)</label>
                <input type="file" required accept=".pdf,image/png,image/jpeg,image/webp" onChange={e => setDocFile(e.target.files?.[0] || null)} className="w-full p-2 border border-slate-200 rounded-xl bg-slate-50" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setDocModalOpen(false)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
                <button type="submit" disabled={uploadingDoc} className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold">
                  {uploadingDoc ? 'Uploading...' : 'Upload'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {personalModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">Edit Personal Details</h3>
              <button type="button" onClick={() => setPersonalModalOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>
            <form onSubmit={handleSavePersonal} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">First Name</label>
                  <input type="text" required value={pFirstName} onChange={e => setPFirstName(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Last Name</label>
                  <input type="text" value={pLastName} onChange={e => setPLastName(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Personal Email</label>
                  <input type="email" placeholder="name@gmail.com" value={pPersonalEmail} onChange={e => setPPersonalEmail(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Office Email</label>
                  <input type="email" disabled value={summary?.office_email || summary?.employee_email || employee?.email || ''} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-100 text-slate-500 cursor-not-allowed" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Phone Number</label>
                  <input type="tel" placeholder="e.g. +91 9876543210" value={pPhone} onChange={e => setPPhone(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Date of Birth</label>
                  <input type="date" value={pDob} onChange={e => setPDob(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Graduation / Qualification</label>
                  <input
                    type="text"
                    list="graduation-options"
                    placeholder="e.g. B.Tech, M.Tech, BCA, MCA, MBA, B.Sc"
                    value={pGraduation}
                    onChange={e => setPGraduation(e.target.value)}
                    className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Date of Joining</label>
                  <input type="text" disabled value={summary?.joining_date || employee?.joining_date || '—'} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-100 text-slate-500 cursor-not-allowed" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Work Mode</label>
                  <select value={pWorkMode} onChange={e => setPWorkMode(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50 font-medium">
                    <option value="On-site">On-site</option>
                    <option value="Hybrid">Hybrid</option>
                    <option value="Remote">Remote</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Location</label>
                  <input
                    type="text"
                    placeholder="e.g. Hyderabad, Bengaluru, Chennai"
                    value={pLocation}
                    onChange={e => setPLocation(e.target.value)}
                    className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Father Name</label>
                  <input type="text" placeholder="Father's full name" value={pFatherName} onChange={e => setPFatherName(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50"></input>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Mother Name</label>
                  <input type="text" placeholder="Mother's full name" value={pMotherName} onChange={e => setPMotherName(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50"></input>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Gender</label>
                  <select value={pGender} onChange={e => setPGender(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50 font-medium">
                    <option value="">Select Gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                    <option value="Prefer not to say">Prefer not to say</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Emergency Contact Number</label>
                  <input type="tel" placeholder="e.g. +91 9876543210" value={pEmergencyContact} onChange={e => setPEmergencyContact(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50"></input>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Permanent Address</label>
                  <textarea rows="2" placeholder="Permanent address" value={pPermanentAddress} onChange={e => setPPermanentAddress(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50"></textarea>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Residential Address</label>
                  <textarea rows="2" placeholder="Current residential address" value={pResidentialAddress} onChange={e => setPResidentialAddress(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50"></textarea>
                </div>
              </div>
              <datalist id="graduation-options">
                  <option value="B.Tech" />
                  <option value="B.E" />
                  <option value="M.Tech" />
                  <option value="BCA" />
                  <option value="MCA" />
                  <option value="B.Sc" />
                  <option value="M.Sc" />
                  <option value="BBA" />
                  <option value="MBA" />
                  <option value="B.Com" />
                </datalist>
              <div className="flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setPersonalModalOpen(false)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
                <button type="submit" disabled={savingPersonal} className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold">
                  {savingPersonal ? 'Saving...' : 'Save Personal Details'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}


