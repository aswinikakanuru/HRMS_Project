import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import Avatar from '../components/Avatar';
import { formatArrivalLabel, formatClockTime12, isRecordLate } from '../utils/formatters';

export default function TeamPage({ user, employee, isAdminOnly, isHROnly, onNotifsUpdated, showToast }) {
  const [employees, setEmployees] = useState([]);
  const [allEmployees, setAllEmployees] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [q, setQ] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [mgrFilter, setMgrFilter] = useState('');
  const [todaySummary, setTodaySummary] = useState({
    on_time_count: 0,
    late_arrivals_count: 0,
    not_in_yet_count: 0,
    on_leave_count: 0,
    employees_on_time: [],
    late_arrivals: [],
    not_in_yet: [],
    on_leave_today: [],
  });
  const [teamLeaveNotifs, setTeamLeaveNotifs] = useState([]);
  const [summaryModal, setSummaryModal] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [code, setCode] = useState('');
  const [fname, setFname] = useState('');
  const [lname, setLname] = useState('');
  const [email, setEmail] = useState('');
  const [personalEmail, setPersonalEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [dob, setDob] = useState('');
  const [graduation, setGraduation] = useState('');
  const [projectName, setProjectName] = useState('');
  const [workMode, setWorkMode] = useState('On-site');
  const [location, setLocation] = useState('');
  const [password, setPassword] = useState('');
  const [joiningDate, setJoiningDate] = useState(new Date().toISOString().slice(0, 10));

  const [editEmp, setEditEmp] = useState(null);
  const [editFname, setEditFname] = useState('');
  const [editLname, setEditLname] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPersonalEmail, setEditPersonalEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editDob, setEditDob] = useState('');
  const [editJoiningDate, setEditJoiningDate] = useState('');
  const [editGraduation, setEditGraduation] = useState('');
  const [editProjectName, setEditProjectName] = useState('');
  const [editWorkMode, setEditWorkMode] = useState('On-site');
  const [editLocation, setEditLocation] = useState('');

  const [assignEmp, setAssignEmp] = useState(null);
  const [assignRole, setAssignRole] = useState('Employee');
  const [assignLeadershipTitle, setAssignLeadershipTitle] = useState('Director');
  const [assignDeptId, setAssignDeptId] = useState('');
  const [assignDesigId, setAssignDesigId] = useState('');
  const [assignMgrId, setAssignMgrId] = useState('');
  const [assignHrId, setAssignHrId] = useState('');
  const [assignProjectName, setAssignProjectName] = useState('');
  const [assignNoticePeriod, setAssignNoticePeriod] = useState(false);
  const [assignNoticeStartDate, setAssignNoticeStartDate] = useState('');

  const isGlobal = user && (['Admin', 'HR'].includes(user.role) || (user.role === 'Leadership' && (user.leadership_title || '').toLowerCase().includes('ceo')));

  const loadDirectory = useCallback(async (search = q, dId = deptFilter, mId = mgrFilter) => {
    try {
      let url = `/employees/?scope=auto`;
      if (search) url += `&q=${encodeURIComponent(search)}`;
      if (dId) url += `&department_id=${dId}`;
      if (mId) url += `&manager_id=${mId}`;
      const [emps, depts, desigs, tSum, unreadNotifs] = await Promise.all([
        api(url),
        api('/departments/'),
        api('/designations/'),
        api('/attendance/team-today-summary').catch(() => null),
        api('/notifications/?unread_only=true').catch(() => []),
      ]);
      setEmployees(emps);
      if (!search && !dId && !mId) setAllEmployees(emps);
      else if (isAdminOnly || isHROnly || allEmployees.length === 0) api('/employees/?scope=auto').then(setAllEmployees).catch(() => {});
      setDepartments(depts);
      setDesignations(desigs);
      if (tSum) setTodaySummary(tSum);
      if (Array.isArray(unreadNotifs)) {
        setTeamLeaveNotifs(
          unreadNotifs.filter(n => (n.title || '').startsWith('Team Member On Leave:'))
        );
      }
    } catch {}
  }, [q, deptFilter, mgrFilter, isAdminOnly, isHROnly, allEmployees.length]);

  const handleDismissTeamLeaveNotif = async (notifId) => {
    setTeamLeaveNotifs(prev => prev.filter(n => n.id !== notifId));
    try {
      await api(`/notifications/${notifId}`);
      if (onNotifsUpdated) onNotifsUpdated();
    } catch {}
  };

  useEffect(() => { loadDirectory(); }, []);

  const generateOtp = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    let out = 'Otp@';
    for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
    setPassword(out);
  };

  const handleOnboard = async (e) => {
    e.preventDefault();
    try {
      await api('/employees/', 'POST', {
        employee_code: code,
        firstname: fname,
        lastname: lname,
        email,
        personal_email: personalEmail.trim() || null,
        phone: phone.trim() || null,
        date_of_birth: dob || null,
        graduation: graduation.trim() || null,
        project_name: projectName.trim() || null,
        work_mode: workMode || 'On-site',
        location: location.trim() || null,
        password,
        joining_date: joiningDate,
      });
      showToast(`Created ${fname} ${lname} (${email}) and sent credentials notification to HR.`);
      setModalOpen(false);
      setCode(''); setFname(''); setLname(''); setEmail(''); setPersonalEmail(''); setPhone(''); setDob(''); setGraduation(''); setProjectName(''); setWorkMode('On-site'); setLocation(''); setPassword('');
      loadDirectory(q, deptFilter, mgrFilter);
    } catch (err) { showToast(err.message, 'error'); }
  };

  const openEditEmpModal = (emp) => {
    setEditEmp(emp);
    setEditFname(emp.firstname || '');
    setEditLname(emp.lastname || '');
    setEditEmail(emp.email || '');
    setEditPersonalEmail(emp.personal_email || '');
    setEditPhone(emp.phone || '');
    setEditDob(emp.date_of_birth || '');
    setEditJoiningDate(emp.joining_date || '');
    setEditGraduation(emp.graduation || '');
    setEditProjectName(emp.project_name || '');
    setEditWorkMode(emp.work_mode === 'WFO' || !emp.work_mode ? 'On-site' : emp.work_mode);
    setEditLocation(emp.location || '');
  };

  const handleSaveAdminEdit = async (e) => {
    e.preventDefault();
    if (!editEmp) return;
    try {
      await api(`/employees/${editEmp.id}`, 'PUT', {
        firstname: editFname.trim(),
        lastname: editLname.trim(),
        email: editEmail.trim(),
        personal_email: editPersonalEmail.trim() || null,
        phone: editPhone.trim() || null,
        date_of_birth: editDob || null,
        joining_date: editJoiningDate || undefined,
        graduation: editGraduation.trim() || null,
        project_name: editProjectName.trim() || null,
        work_mode: editWorkMode || 'On-site',
        location: editLocation.trim() || null,
      });
      showToast(`Updated details for ${editFname} ${editLname}`);
      setEditEmp(null);
      loadDirectory(q, deptFilter, mgrFilter);
    } catch (err) { showToast(err.message, 'error'); }
  };

  const openAssignModal = (emp) => {
    const fallbackDept = emp.department_id
      ? String(emp.department_id)
      : (departments.length > 0 ? String(departments[0].id) : '');
    const matchingDesigs = designations.filter(g => !fallbackDept || !g.department_id || String(g.department_id) === fallbackDept);
    const fallbackDesig = emp.designation_id
      ? String(emp.designation_id)
      : (matchingDesigs.length > 0 ? String(matchingDesigs[0].id) : '');
    setAssignEmp(emp);
    setAssignRole(emp.role || 'Employee');
    setAssignLeadershipTitle(emp.leadership_title || 'Director');
    setAssignDeptId(fallbackDept);
    setAssignDesigId(fallbackDesig);
    setAssignMgrId(emp.manager_id ? String(emp.manager_id) : '');
    setAssignHrId(emp.hr_id ? String(emp.hr_id) : '');
    setAssignProjectName(emp.project_name || '');
    setAssignNoticePeriod(Boolean(emp.is_notice_period));
    setAssignNoticeStartDate(emp.notice_start_date || new Date().toISOString().slice(0, 10));
  };

  const handleAssignDeptChange = (newDeptId) => {
    setAssignDeptId(newDeptId);
    const matching = designations.filter(g => !g.department_id || String(g.department_id) === String(newDeptId));
    if (matching.length > 0) setAssignDesigId(String(matching[0].id));
    else setAssignDesigId('');
  };

  const filteredAssignDesignations = designations.filter(
    g => !assignDeptId || !g.department_id || String(g.department_id) === String(assignDeptId)
  );

  const handleSaveAssignment = async (e) => {
    e.preventDefault();
    if (!assignEmp) return;
    const noReportingMgr = assignRole === 'Leadership' && ['CEO', 'CGO'].includes(assignLeadershipTitle);
    try {
      await api(`/employees/${assignEmp.id}/assign`, 'PATCH', {
        role: assignRole,
        leadership_title: assignRole === 'Leadership' ? assignLeadershipTitle : null,
        department_id: assignDeptId ? parseInt(assignDeptId, 10) : null,
        designation_id: assignDesigId ? parseInt(assignDesigId, 10) : null,
        manager_id: noReportingMgr ? null : (assignMgrId ? parseInt(assignMgrId, 10) : null),
        hr_id: assignRole === 'HR' ? null : (assignHrId ? parseInt(assignHrId, 10) : null),
        project_name: assignProjectName.trim() || null,
        is_notice_period: assignNoticePeriod,
        notice_start_date: assignNoticePeriod && assignNoticeStartDate ? assignNoticeStartDate : null,
      });
      showToast(`Assigned role, designation, manager & HR for ${assignEmp.firstname} ${assignEmp.lastname}`);
      setAssignEmp(null);
      loadDirectory(q, deptFilter, mgrFilter);
    } catch (err) { showToast(err.message, 'error'); }
  };

  const handleDeleteEmployee = async (emp) => {
    if (!confirm(`Delete ${emp.firstname} ${emp.lastname} (${emp.email})? This permanently removes their login and records.`)) return;
    try {
      await api(`/employees/${emp.id}`, 'DELETE');
      showToast(`Deleted ${emp.firstname} ${emp.lastname}`);
      loadDirectory(q, deptFilter, mgrFilter);
    } catch (err) { showToast(err.message, 'error'); }
  };

  const handleUpdateManager = async (empId, managerId) => {
    try {
      await api(`/employees/${empId}/assign`, 'PATCH', { manager_id: managerId ? parseInt(managerId, 10) : null });
      showToast('Reporting manager updated');
      loadDirectory(q, deptFilter, mgrFilter);
    } catch (err) { showToast(err.message, 'error'); }
  };

  const handleUpdateHR = async (empId, hrId) => {
    try {
      await api(`/employees/${empId}/assign`, 'PATCH', { hr_id: hrId ? parseInt(hrId, 10) : null });
      showToast('HR updated');
      loadDirectory(q, deptFilter, mgrFilter);
    } catch (err) { showToast(err.message, 'error'); }
  };

  const mgrSource = allEmployees.length > 0 ? allEmployees : employees;
  const managerCandidates = mgrSource.filter(e => ['Manager', 'Leadership'].includes(e.role));
  const hrCandidates = mgrSource.filter(e => e.role === 'HR');
  const isTopExecutive = (empObj) => {
    if (!empObj || empObj.role !== 'Leadership') return false;
    const text = `${empObj.leadership_title || ''} ${empObj.designation_title || ''}`.toLowerCase();
    return ['ceo', 'cgo', 'chief executive', 'chief growth'].some(k => text.includes(k));
  };
  const managerCandidateIds = new Set(managerCandidates.map(m => m.id));
  const uniqueManagers = Array.from(
    new Map(
      mgrSource
        .filter(e => e.manager_id && e.manager_name && managerCandidateIds.has(e.manager_id))
        .map(e => [e.manager_id, e.manager_name])
    ).entries()
  );
  const visibleDepartments = isGlobal
    ? departments.map(d => [String(d.id), d.name])
    : Array.from(new Map(mgrSource.filter(e => e.department_id && e.department_name).map(e => [String(e.department_id), e.department_name])).entries());

  const clockedInIdSet = new Set([
    ...(todaySummary?.employees_on_time || []).map(p => p.id),
    ...(todaySummary?.late_arrivals || []).map(p => p.id),
  ]);
  const onLeaveIdSet = new Set((todaySummary?.on_leave_today || []).map(p => p.id));
  const myTeamOnLeaveToday = (todaySummary?.on_leave_today || []).filter(
    p => p.is_my_team !== false && p.id !== employee?.id
  );
  const myTeamOnLeaveMessageKeys = new Set(
    myTeamOnLeaveToday.map(p => `${(p.name || '').trim().toLowerCase()}`)
  );
  const extraTeamLeaveNotifs = teamLeaveNotifs.filter(n => {
    const titleName = (n.title || '').replace(/^Team Member On Leave:\s*/i, '').trim().toLowerCase();
    return !myTeamOnLeaveMessageKeys.has(titleName) || (n.message || '').includes('from ');
  });

  const groupedTeams = Object.entries(
    employees.reduce((acc, emp) => {
      const key = emp.department_name || 'Unassigned Department';
      if (!acc[key]) acc[key] = [];
      acc[key].push(emp);
      return acc;
    }, {})
  ).sort(([a], [b]) => {
    if (a.startsWith('Unassigned') && !b.startsWith('Unassigned')) return 1;
    if (!a.startsWith('Unassigned') && b.startsWith('Unassigned')) return -1;
    return a.localeCompare(b);
  });

  return (
    <div className="space-y-6">
      {/* Team-Only Leave Notifications */}
      {(myTeamOnLeaveToday.length > 0 || extraTeamLeaveNotifs.length > 0) && (
        <div className="space-y-2">
          {myTeamOnLeaveToday.map(person => (
            <div
              key={`team-leave-today-${person.id}`}
              className="rounded-2xl border border-rose-200/80 bg-rose-50/70 p-4 shadow-sm flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Avatar name={person.name} src={person.profile_pic} sizeClass="w-9 h-9 text-xs" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-rose-600 text-white">
                      Team Leave
                    </span>
                    <span className="text-xs font-bold text-rose-950">
                      {person.name} is on leave
                    </span>
                  </div>
                  <div className="text-[11px] text-rose-800/90 mt-0.5">
                    {person.leave_start_date === person.leave_end_date
                      ? `On leave today (${person.leave_start_date})`
                      : `On leave from ${person.leave_start_date} to ${person.leave_end_date}`}
                    {person.leave_type_name ? ` · ${person.leave_type_name}` : ''}
                    {person.department_name ? ` · ${person.department_name}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSummaryModal('on_leave')}
                className="text-xs font-semibold text-rose-700 hover:underline flex-shrink-0"
              >
                View
              </button>
            </div>
          ))}
          {extraTeamLeaveNotifs.map(n => (
            <div
              key={`team-leave-notif-${n.id}`}
              className="rounded-2xl border border-amber-200/80 bg-amber-50/80 p-4 shadow-sm flex items-start justify-between gap-4"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-600 text-white">
                    Team Leave
                  </span>
                  <span className="text-xs font-bold text-amber-950">{n.title}</span>
                  {n.created_at && (
                    <span className="text-[10px] text-amber-800/70">{new Date(n.created_at).toLocaleString()}</span>
                  )}
                </div>
                <div className="text-xs text-amber-900">{n.message}</div>
              </div>
              <button
                type="button"
                onClick={() => handleDismissTeamLeaveNotif(n.id)}
                title="Dismiss notification"
                className="text-xs font-bold text-amber-800/70 hover:text-amber-950 px-2 py-1 rounded-lg"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Keka-Style Today Team Attendance Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col justify-between gap-4">
          <div className="text-xs font-semibold text-slate-600">Employees On Time today</div>
          <div className="flex items-end justify-between gap-3">
            <div className="text-3xl font-extrabold text-slate-900">{todaySummary?.on_time_count ?? 0}</div>
            <button
              type="button"
              onClick={() => setSummaryModal('on_time')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
            >
              View Employees
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col justify-between gap-4">
          <div className="text-xs font-semibold text-slate-600">Late Arrivals today</div>
          <div className="flex items-end justify-between gap-3">
            <div className="text-3xl font-extrabold text-slate-900">{todaySummary?.late_arrivals_count ?? 0}</div>
            <button
              type="button"
              onClick={() => setSummaryModal('late')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
            >
              View Employees
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">Not in yet today</span>
            {(todaySummary?.not_in_yet_count ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => setSummaryModal('not_in')}
                className="text-[11px] font-semibold text-indigo-600 hover:underline"
              >
                View All ({todaySummary.not_in_yet_count})
              </button>
            )}
          </div>
          {(todaySummary?.not_in_yet || []).length === 0 ? (
            <div className="text-xs text-slate-400 py-2">Everyone has clocked in today.</div>
          ) : (
            <div className="flex items-center gap-3 overflow-x-auto pb-1">
              {todaySummary.not_in_yet.slice(0, 5).map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSummaryModal('not_in')}
                  className="flex flex-col items-center gap-1 min-w-[52px] max-w-[56px] group"
                  title={`${p.name}${p.department_name ? ` · ${p.department_name}` : ''}`}
                >
                  <Avatar name={p.name} src={p.profile_pic} sizeClass="w-9 h-9 text-xs ring-2 ring-white shadow-sm group-hover:ring-indigo-200 transition" />
                  <span className="text-[10px] text-slate-600 font-medium truncate w-full text-center">{p.name}</span>
                </button>
              ))}
              {todaySummary.not_in_yet.length > 5 && (
                <button
                  type="button"
                  onClick={() => setSummaryModal('not_in')}
                  className="text-[11px] font-semibold text-indigo-600 hover:underline whitespace-nowrap pl-1"
                >
                  +{todaySummary.not_in_yet.length - 5} more
                </button>
              )}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col justify-between gap-4">
          <div className="text-xs font-semibold text-slate-600">On Leave today</div>
          <div className="flex items-end justify-between gap-3">
            <div className="text-3xl font-extrabold text-rose-600">{todaySummary?.on_leave_count ?? 0}</div>
            <button
              type="button"
              onClick={() => setSummaryModal('on_leave')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
            >
              View Employees
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Team Directory</h2>
          {user?.role === 'Manager' && (
            <p className="text-[11px] text-slate-400 mt-0.5">Reporting team members under your management</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            placeholder="Search name, dept, code..."
            value={q}
            onChange={(e) => { setQ(e.target.value); loadDirectory(e.target.value, deptFilter, mgrFilter); }}
            className="px-3.5 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 w-56"
          />
          <select value={deptFilter} onChange={(e) => { setDeptFilter(e.target.value); loadDirectory(q, e.target.value, mgrFilter); }} className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white">
            <option value="">All Departments</option>
            {visibleDepartments.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          {isGlobal && (
            <select value={mgrFilter} onChange={(e) => { setMgrFilter(e.target.value); loadDirectory(q, deptFilter, e.target.value); }} className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white">
              <option value="">All Managers</option>
              {uniqueManagers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          )}
          {isAdminOnly && (
            <button onClick={() => setModalOpen(true)} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-xl">
              + Add Employee
            </button>
          )}
        </div>
      </div>

      {employees.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">
          No matching employees found in your assigned scope.
        </div>
      ) : (
        <div className="space-y-6">
          {groupedTeams.map(([groupName, groupMembers]) => (
            <div key={groupName} className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-800">{groupName}</h3>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700">
                    {groupMembers.length}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {groupMembers.map(emp => {
                  const isInToday = Boolean(emp.is_clocked_in_today || emp.today_status === 'In' || clockedInIdSet.has(emp.id));
                  const isOnLeaveToday = !isInToday && Boolean(emp.is_on_leave_today || emp.today_status === 'On Leave' || onLeaveIdSet.has(emp.id));
                  return (
                  <div key={emp.id} className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm hover:shadow-md transition">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <Avatar name={`${emp.firstname} ${emp.lastname}`} src={emp.profile_pic} sizeClass="w-11 h-11 text-sm" />
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-sm text-slate-900 truncate">{emp.firstname} {emp.lastname}</div>
                          <div className="text-xs text-indigo-600 font-medium mt-0.5">{emp.designation_title || 'Unassigned Designation'}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {emp.department_name || 'Unassigned Dept'} · {emp.employee_code}
                          </div>
                          {emp.must_change_password && (
                            <span className="inline-block mt-1 text-[10px] px-2 py-0.5 rounded-full font-semibold bg-amber-50 text-amber-700 ring-1 ring-amber-200">
                              One-Time Password Pending
                            </span>
                          )}
                          {emp.is_notice_period && (
                            <span className="inline-block mt-1 ml-1 text-[10px] px-2 py-0.5 rounded-full font-semibold bg-rose-50 text-rose-700 ring-1 ring-rose-200">
                              Notice Period
                            </span>
                          )}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 text-[10px] px-2.5 py-0.5 rounded-full font-semibold flex-shrink-0 ${
                          isInToday
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                            : isOnLeaveToday
                            ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                            : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${isInToday ? 'bg-emerald-500' : isOnLeaveToday ? 'bg-rose-500' : 'bg-amber-400'}`} />
                        <span>{isInToday ? 'In' : isOnLeaveToday ? 'On Leave' : 'Not in yet'}</span>
                      </span>
                    </div>
                    <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-600 space-y-1.5">
                      {!isTopExecutive(emp) && (
                        <div className="flex justify-between items-center gap-2">
                          <span>Reporting Manager</span>
                          {isHROnly ? (
                            <select
                              value={emp.manager_id || ''}
                              onChange={e => handleUpdateManager(emp.id, e.target.value)}
                              className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-slate-800 font-semibold max-w-[165px]"
                            >
                              <option value="">None / HR Review</option>
                              {managerCandidates.filter(m => m.id !== emp.id).map(m => (
                                <option key={m.id} value={m.id}>{m.firstname} {m.lastname} ({m.leadership_title || m.role})</option>
                              ))}
                            </select>
                          ) : (
                            <strong className="text-slate-800">{emp.manager_name || 'Not Assigned'}</strong>
                          )}
                        </div>
                      )}
                      {emp.role !== 'HR' && (
                        <div className="flex justify-between items-center gap-2">
                          <span>HR</span>
                          {isHROnly ? (
                            <select
                              value={emp.hr_id || ''}
                              onChange={e => handleUpdateHR(emp.id, e.target.value)}
                              className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-slate-800 font-semibold max-w-[165px]"
                            >
                              <option value="">Not Assigned</option>
                              {hrCandidates.filter(h => h.id !== emp.id).map(h => (
                                <option key={h.id} value={h.id}>{h.firstname} {h.lastname}</option>
                              ))}
                            </select>
                          ) : (
                            <strong className="text-slate-800">{emp.hr_name || 'Not Assigned'}</strong>
                          )}
                        </div>
                      )}
                      <div className="flex justify-between"><span>Email</span><span className="text-slate-500 truncate ml-2">{emp.email}</span></div>
                      {(isHROnly || isAdminOnly) && (
                        <div className="pt-2 flex justify-end gap-2">
                          {isHROnly && (
                            <button
                              type="button"
                              onClick={() => openAssignModal(emp)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold transition"
                            >
                              Assign Role & Designation
                            </button>
                          )}
                          {isAdminOnly && (
                            <button
                              type="button"
                              onClick={() => openEditEmpModal(emp)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold transition"
                            >
                              Edit Details
                            </button>
                          )}
                          {isAdminOnly && emp.user_id !== user.id && (
                            <button
                              type="button"
                              onClick={() => handleDeleteEmployee(emp)}
                              className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold transition"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Admin-Only Add Employee & One-Time Password Modal */}
      {summaryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl my-8">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-base font-bold text-slate-900">
                {summaryModal === 'on_time'
                  ? `Employees On Time today (${todaySummary?.on_time_count ?? 0})`
                  : summaryModal === 'late'
                  ? `Late Arrivals today (${todaySummary?.late_arrivals_count ?? 0})`
                  : summaryModal === 'on_leave'
                  ? `On Leave today (${todaySummary?.on_leave_count ?? 0})`
                  : `Not in yet today (${todaySummary?.not_in_yet_count ?? 0})`}
              </h3>
              <button type="button" onClick={() => setSummaryModal(null)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {(() => {
                const list = summaryModal === 'on_time'
                  ? (todaySummary?.employees_on_time || [])
                  : summaryModal === 'late'
                  ? (todaySummary?.late_arrivals || [])
                  : summaryModal === 'on_leave'
                  ? (todaySummary?.on_leave_today || [])
                  : (todaySummary?.not_in_yet || []);
                if (list.length === 0) {
                  return <div className="py-8 text-center text-xs text-slate-400">No employees in this category today.</div>;
                }
                return list.map(person => (
                  <div key={person.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={person.name} src={person.profile_pic} sizeClass="w-9 h-9 text-xs" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">{person.name}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {person.designation_title || person.employee_code}{person.department_name ? ` · ${person.department_name}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      {summaryModal === 'on_leave' ? (
                        <div className="flex flex-col items-end gap-0.5">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 ring-1 ring-rose-200">
                            On Leave{person.leave_type_name ? ` · ${person.leave_type_name}` : ''}
                          </span>
                          {person.leave_start_date && (
                            <span className="text-[10px] text-slate-500">
                              {person.leave_start_date === person.leave_end_date
                                ? person.leave_start_date
                                : `${person.leave_start_date} → ${person.leave_end_date}`}
                            </span>
                          )}
                        </div>
                      ) : summaryModal === 'not_in' ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">
                          Not Clocked In
                        </span>
                      ) : (
                        <div className="flex flex-col items-end gap-0.5">
                          <span className="text-[11px] font-mono text-slate-600">{formatClockTime12(person.check_in)}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            summaryModal === 'late'
                              ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                              : 'bg-teal-50 text-teal-700 ring-1 ring-teal-200'
                          }`}>
                            {summaryModal === 'late'
                              ? formatArrivalLabel(person.is_late, person.late_minutes, person.late_seconds)
                              : 'On Time'}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ));
              })()}
            </div>
            <div className="pt-4 flex justify-end">
              <button type="button" onClick={() => setSummaryModal(null)} className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {modalOpen && isAdminOnly && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl my-8">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-base font-bold text-slate-900">Add Employee & One-Time Password</h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>
            <form onSubmit={handleOnboard} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div><label className="font-semibold block mb-1">First Name</label><input type="text" required value={fname} onChange={e => setFname(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
                <div><label className="font-semibold block mb-1">Last Name</label><input type="text" required value={lname} onChange={e => setLname(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="font-semibold block mb-1">Employee Code</label><input type="text" placeholder="e.g. EMP-301" required value={code} onChange={e => setCode(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
                <div><label className="font-semibold block mb-1">Joining Date</label><input type="date" required value={joiningDate} onChange={e => setJoiningDate(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="font-semibold block mb-1">Office / Login Email</label><input type="email" placeholder="user@company.com" required value={email} onChange={e => setEmail(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold">One-Time Password</label>
                    <button type="button" onClick={generateOtp} className="text-[11px] font-semibold text-indigo-600 hover:underline">Generate</button>
                  </div>
                  <input type="text" minLength="6" placeholder="Min 6 chars" required value={password} onChange={e => setPassword(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50 font-mono" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="font-semibold block mb-1">Personal Email</label><input type="email" placeholder="name@gmail.com" value={personalEmail} onChange={e => setPersonalEmail(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
                <div><label className="font-semibold block mb-1">Phone Number</label><input type="tel" placeholder="+91 9876543210" value={phone} onChange={e => setPhone(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="font-semibold block mb-1">Date of Birth</label><input type="date" value={dob} onChange={e => setDob(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
                <div><label className="font-semibold block mb-1">Graduation</label><input type="text" placeholder="e.g. B.Tech, MBA" value={graduation} onChange={e => setGraduation(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Work Mode</label>
                  <select value={workMode} onChange={e => setWorkMode(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50">
                    <option value="On-site">On-site</option>
                    <option value="Hybrid">Hybrid</option>
                    <option value="Remote">Remote</option>
                  </select>
                </div>
                <div><label className="font-semibold block mb-1">Location</label><input type="text" placeholder="e.g. Hyderabad, Bengaluru" value={location} onChange={e => setLocation(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
              </div>
              <div><label className="font-semibold block mb-1">Project</label><input type="text" placeholder="e.g. HRMS Portal, AI Platform" value={projectName} onChange={e => setProjectName(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
              <div className="flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold">Create Employee & OTP</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin-Only Edit Employee Details Modal */}
      {editEmp && isAdminOnly && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl my-8">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-base font-bold text-slate-900">Edit Employee Details</h3>
              <button type="button" onClick={() => setEditEmp(null)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>
            <form onSubmit={handleSaveAdminEdit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div><label className="font-semibold block mb-1">First Name</label><input type="text" required value={editFname} onChange={e => setEditFname(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
                <div><label className="font-semibold block mb-1">Last Name</label><input type="text" value={editLname} onChange={e => setEditLname(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="font-semibold block mb-1">Office Email</label><input type="email" required value={editEmail} onChange={e => setEditEmail(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
                <div><label className="font-semibold block mb-1">Personal Email</label><input type="email" placeholder="name@gmail.com" value={editPersonalEmail} onChange={e => setEditPersonalEmail(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="font-semibold block mb-1">Date of Birth</label><input type="date" value={editDob} onChange={e => setEditDob(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
                <div><label className="font-semibold block mb-1">Date of Joining</label><input type="date" required value={editJoiningDate} onChange={e => setEditJoiningDate(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="font-semibold block mb-1">Phone Number</label><input type="tel" value={editPhone} onChange={e => setEditPhone(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
                <div><label className="font-semibold block mb-1">Graduation</label><input type="text" placeholder="e.g. B.Tech, M.Tech, MBA" value={editGraduation} onChange={e => setEditGraduation(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Work Mode</label>
                  <select value={editWorkMode} onChange={e => setEditWorkMode(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50">
                    <option value="On-site">On-site</option>
                    <option value="Hybrid">Hybrid</option>
                    <option value="Remote">Remote</option>
                  </select>
                </div>
                <div><label className="font-semibold block mb-1">Location</label><input type="text" placeholder="e.g. Hyderabad, Bengaluru" value={editLocation} onChange={e => setEditLocation(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
              </div>
              <div><label className="font-semibold block mb-1">Project</label><input type="text" placeholder="e.g. HRMS Portal, AI Platform" value={editProjectName} onChange={e => setEditProjectName(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" /></div>
              <div className="flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setEditEmp(null)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold">Save Details</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* HR-Only Role, Designation & Reporting Manager Assignment Modal */}
      {assignEmp && isHROnly && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl my-8">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Assign Role, Designation & Manager</h3>
                <p className="text-[11px] text-slate-400">{assignEmp.firstname} {assignEmp.lastname} ({assignEmp.employee_code})</p>
              </div>
              <button onClick={() => setAssignEmp(null)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>
            <form onSubmit={handleSaveAssignment} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Role</label>
                  <select value={assignRole} onChange={e => setAssignRole(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50 font-medium">
                    <option value="Employee">Employee</option>
                    <option value="Manager">Manager</option>
                    <option value="HR">HR</option>
                    <option value="Admin">Admin</option>
                    <option value="Leadership">Leadership</option>
                  </select>
                </div>
                {assignRole === 'Leadership' ? (
                  <div>
                    <label className="font-semibold block mb-1">Leadership Title</label>
                    <select
                      value={assignLeadershipTitle}
                      onChange={e => {
                        const nextTitle = e.target.value;
                        setAssignLeadershipTitle(nextTitle);
                        if (['CEO', 'CGO'].includes(nextTitle)) setAssignMgrId('');
                      }}
                      className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50 font-medium"
                    >
                      <option value="Director">Director</option>
                      <option value="CEO">CEO</option>
                      <option value="CGO">CGO</option>
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="font-semibold block mb-1">Reporting Manager</label>
                    <select value={assignMgrId} onChange={e => setAssignMgrId(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50">
                      <option value="">None / HR Review</option>
                      {managerCandidates.filter(m => m.id !== assignEmp.id).map(m => (
                        <option key={m.id} value={m.id}>{m.firstname} {m.lastname} ({m.leadership_title || m.role})</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              {assignRole === 'Leadership' && !['CEO', 'CGO'].includes(assignLeadershipTitle) && (
                <div>
                  <label className="font-semibold block mb-1">Reporting Manager</label>
                  <select value={assignMgrId} onChange={e => setAssignMgrId(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50">
                    <option value="">None / HR Review</option>
                    {managerCandidates.filter(m => m.id !== assignEmp.id).map(m => (
                      <option key={m.id} value={m.id}>{m.firstname} {m.lastname} ({m.leadership_title || m.role})</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Department</label>
                  <select value={assignDeptId} onChange={e => handleAssignDeptChange(e.target.value)} required className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50">
                    <option value="">Select Department</option>
                    {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-semibold block mb-1">Designation</label>
                  <select value={assignDesigId} onChange={e => setAssignDesigId(e.target.value)} required className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50">
                    <option value="">Select Designation</option>
                    {(filteredAssignDesignations.length > 0 ? filteredAssignDesignations : designations).map(g => <option key={g.id} value={g.id}>{g.title}</option>)}
                  </select>
                </div>
              </div>
              {assignRole !== 'HR' && (
                <div>
                  <label className="font-semibold block mb-1">HR</label>
                  <select value={assignHrId} onChange={e => setAssignHrId(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50">
                    <option value="">Not Assigned</option>
                    {hrCandidates.filter(h => h.id !== assignEmp.id).map(h => (
                      <option key={h.id} value={h.id}>{h.firstname} {h.lastname}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="font-semibold block mb-1">Project</label>
                <input type="text" placeholder="e.g. HRMS Portal, AI Platform" value={assignProjectName} onChange={e => setAssignProjectName(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" />
              </div>
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                <label className="flex items-center gap-2.5 cursor-pointer font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={assignNoticePeriod}
                    onChange={e => setAssignNoticePeriod(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Notice Period (3 Months · 5 Days Leave Quota)</span>
                </label>
                {assignNoticePeriod && (
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">Notice Period Start Date</label>
                    <input
                      type="date"
                      value={assignNoticeStartDate}
                      onChange={e => setAssignNoticeStartDate(e.target.value)}
                      className="w-full p-2 border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setAssignEmp(null)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold">Save Assignment</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// 7. HELP DESK TAB (Keka-style Support Ticketing)
