import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';

export default function PerformancePage({ user, employee, isApprover, showToast }) {
  const [mainTab, setMainTab] = useState('goals');
  const [goalScope, setGoalScope] = useState('me');
  const [meetingSubTab, setMeetingSubTab] = useState('meetings'); // 'meetings' | 'reviews'
  const [goals, setGoals] = useState([]);
  const [deptGoals, setDeptGoals] = useState([]);
  const [companyGoals, setCompanyGoals] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [teamReviews, setTeamReviews] = useState([]);
  const [meetings, setMeetings] = useState([]);
  const [feedbackList, setFeedbackList] = useState([]);
  const [teammates, setTeammates] = useState([]);

  const [selectedMeetingStatuses, setSelectedMeetingStatuses] = useState(['upcoming', 'pending', 'completed']);
  const [meetingTypeMenuOpen, setMeetingTypeMenuOpen] = useState(false);
  const [meetingTypeSearch, setMeetingTypeSearch] = useState('');
  const [meetingRangeFilter, setMeetingRangeFilter] = useState('all');
  const [meetingSearch, setMeetingSearch] = useState('');
  const [selectedBucket, setSelectedBucket] = useState('all'); // 'all' | 'upcoming' | 'pending' | 'completed'
  const [openBuckets, setOpenBuckets] = useState({ upcoming: true, pending: true, completed: false });

  const [showGoalModal, setShowGoalModal] = useState(false);
  const [showMeetingModal, setShowMeetingModal] = useState(false);
  const [showSelfReviewModal, setShowSelfReviewModal] = useState(false);
  const [showEvalModal, setShowEvalModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);

  const [goalForm, setGoalForm] = useState({
    employee_id: '',
    title: '',
    description: '',
    category: 'Goal',
    cycle_label: 'Q4 2026',
    weightage: 25,
    due_date: '',
  });
  const [meetingForm, setMeetingForm] = useState({
    participant_employee_id: '',
    title: '',
    meeting_type: 'Weekly Sync',
    meeting_mode: 'In Person',
    meeting_date: new Date().toISOString().slice(0, 10),
    meeting_time: '11:00',
    end_time: '12:00',
    agenda: '',
  });
  const [meetingErrors, setMeetingErrors] = useState({});
  const [agendaEditorOpen, setAgendaEditorOpen] = useState(false);

  const agendaTemplates = [
    {
      name: 'Career Development Discussion',
      subtitle: 'Learning Goals & Growth',
      content: '1. Skills learned this sprint\n2. Growth areas for next quarter\n3. Mentorship & training support needed',
    },
    {
      name: 'Performance Review',
      subtitle: 'Deliverables & Feedback',
      content: '1. Recent wins & task progress\n2. Manager feedback & takeaways\n3. Key priorities for next check-in',
    },
    {
      name: 'Weekly Check-in & Blockers',
      subtitle: 'Daily Work & Support',
      content: '1. Tasks completed this week\n2. Current blockers or doubts\n3. Plan for upcoming week',
    },
  ];

  const computeMeetingDuration = (startStr, endStr) => {
    if (!startStr || !endStr || !startStr.includes(':') || !endStr.includes(':')) return '';
    const [sh, sm] = startStr.split(':').map(Number);
    const [eh, em] = endStr.split(':').map(Number);
    const diff = (eh * 60 + em) - (sh * 60 + sm);
    if (diff <= 0) return 'Check end time';
    const hrs = Math.floor(diff / 60);
    const mins = diff % 60;
    if (hrs > 0 && mins > 0) return `${hrs} hr ${mins} mins`;
    if (hrs > 0) return `${hrs} hr`;
    return `${mins} mins`;
  };
  const [selfReviewForm, setSelfReviewForm] = useState({
    cycle_label: 'Q4 2026',
    self_rating: 4,
    self_comments: '',
  });
  const [evalForm, setEvalForm] = useState({
    review_id: '',
    employee_id: '',
    cycle_label: 'Q4 2026',
    manager_rating: 4,
    manager_feedback: '',
  });
  const [fbForm, setFbForm] = useState({
    to_employee_id: '',
    feedback_type: 'Appreciation',
    rating: 5,
    message: '',
  });

  const cycles = ['Q4 2026', 'Q1 2027', 'H2 2026', 'Annual 2026'];

  const loadAll = useCallback(async () => {
    try {
      const [myG, depG, compG, myR, myM, fbs, mates] = await Promise.all([
        api('/performance/goals?scope=mine'),
        api('/performance/goals?scope=department'),
        api('/performance/goals?scope=company'),
        api('/performance/reviews?scope=mine'),
        api('/performance/meetings'),
        api('/performance/feedback'),
        api('/performance/teammates'),
      ]);
      setGoals(myG);
      setDeptGoals(depG);
      setCompanyGoals(compG);
      setReviews(myR);
      setMeetings(Array.isArray(myM) ? myM : []);
      setFeedbackList(fbs);
      setTeammates(mates);
      if (isApprover) {
        const tR = await api('/performance/reviews?scope=team');
        setTeamReviews(tR);
      }
    } catch {}
  }, [isApprover]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const handleCreateGoal = async (e) => {
    e.preventDefault();
    if (!goalForm.title.trim()) return showToast('Enter a goal title', 'error');
    try {
      await api('/performance/goals', 'POST', {
        employee_id: goalForm.employee_id ? parseInt(goalForm.employee_id, 10) : null,
        title: goalForm.title.trim(),
        description: goalForm.description.trim() || null,
        category: goalForm.category,
        cycle_label: goalForm.cycle_label,
        weightage: parseInt(goalForm.weightage, 10) || 25,
        due_date: goalForm.due_date || null,
      });
      setGoalForm({ employee_id: '', title: '', description: '', category: 'Goal', cycle_label: 'Q4 2026', weightage: 25, due_date: '' });
      setShowGoalModal(false);
      showToast('Goal added');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleUpdateProgress = async (goalId, progress) => {
    try {
      await api(`/performance/goals/${goalId}`, 'PATCH', { progress });
      showToast(`Progress updated to ${progress}%`);
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteGoal = async (goalId) => {
    try {
      await api(`/performance/goals/${goalId}`, 'DELETE');
      showToast('Goal deleted', 'info');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSubmitSelfReview = async (e) => {
    e.preventDefault();
    if (!selfReviewForm.self_comments.trim()) return showToast('Enter your review comments', 'error');
    try {
      await api('/performance/reviews/self', 'POST', {
        cycle_label: selfReviewForm.cycle_label,
        self_rating: parseInt(selfReviewForm.self_rating, 10),
        self_comments: selfReviewForm.self_comments.trim(),
      });
      setSelfReviewForm({ cycle_label: 'Q4 2026', self_rating: 4, self_comments: '' });
      setShowSelfReviewModal(false);
      showToast('Review submitted');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleEvaluate = async (e) => {
    e.preventDefault();
    if (!evalForm.employee_id || !evalForm.manager_feedback.trim()) {
      return showToast('Select an employee and enter evaluation feedback', 'error');
    }
    try {
      await api('/performance/reviews/evaluate', 'POST', {
        review_id: evalForm.review_id ? parseInt(evalForm.review_id, 10) : null,
        employee_id: parseInt(evalForm.employee_id, 10),
        cycle_label: evalForm.cycle_label,
        manager_rating: parseInt(evalForm.manager_rating, 10),
        manager_feedback: evalForm.manager_feedback.trim(),
      });
      setEvalForm({ review_id: '', employee_id: '', cycle_label: 'Q4 2026', manager_rating: 4, manager_feedback: '' });
      setShowEvalModal(false);
      showToast('Evaluation saved');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSendFeedback = async (e) => {
    e.preventDefault();
    if (!fbForm.to_employee_id || !fbForm.message.trim()) {
      return showToast('Select a teammate and enter feedback', 'error');
    }
    try {
      await api('/performance/feedback', 'POST', {
        to_employee_id: parseInt(fbForm.to_employee_id, 10),
        feedback_type: fbForm.feedback_type,
        rating: fbForm.rating ? parseInt(fbForm.rating, 10) : null,
        message: fbForm.message.trim(),
      });
      setFbForm({ to_employee_id: '', feedback_type: 'Appreciation', rating: 5, message: '' });
      setShowFeedbackModal(false);
      showToast('Feedback sent');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleScheduleMeeting = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!meetingForm.participant_employee_id) errs.participant = 'Please select a participant';
    if (!meetingForm.title.trim()) errs.title = 'Meeting title is required';
    if (Object.keys(errs).length > 0) {
      setMeetingErrors(errs);
      return;
    }
    try {
      await api('/performance/meetings', 'POST', {
        participant_employee_id: parseInt(meetingForm.participant_employee_id, 10),
        title: meetingForm.title.trim(),
        meeting_type: meetingForm.meeting_type,
        meeting_mode: meetingForm.meeting_mode,
        meeting_date: meetingForm.meeting_date,
        meeting_time: meetingForm.meeting_time || '11:00',
        end_time: meetingForm.end_time || '12:00',
        agenda: meetingForm.agenda.trim() || null,
      });
      setMeetingForm({
        participant_employee_id: '',
        title: '',
        meeting_type: 'Weekly Sync',
        meeting_mode: 'In Person',
        meeting_date: new Date().toISOString().slice(0, 10),
        meeting_time: '11:00',
        end_time: '12:00',
        agenda: '',
      });
      setMeetingErrors({});
      setAgendaEditorOpen(false);
      setShowMeetingModal(false);
      showToast('1:1 meeting scheduled');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleMeetingStatus = async (meetingId, nextStatus) => {
    let notes;
    if (nextStatus === 'completed') {
      const entered = prompt('Meeting summary / action points (optional):', '');
      if (entered === null) return;
      notes = entered;
    }
    try {
      await api(`/performance/meetings/${meetingId}`, 'PATCH', {
        status: nextStatus,
        ...(notes !== undefined ? { notes } : {}),
      });
      showToast(`Meeting marked ${nextStatus}`);
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteMeeting = async (meetingId) => {
    if (!confirm('Delete this 1:1 meeting?')) return;
    try {
      await api(`/performance/meetings/${meetingId}`, 'DELETE');
      showToast('Meeting deleted', 'info');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const manageableTeammates = teammates.filter(t => t.can_manage && !t.is_self);
  const manageableIds = new Set(teammates.filter(t => t.can_manage).map(t => t.id));
  const otherTeammates = teammates.filter(t => !t.is_self);
  const displayedGoals = goalScope === 'department' ? deptGoals : goalScope === 'company' ? companyGoals : goals;
  const goalScopeTitle = goalScope === 'department' ? 'Department Goals' : goalScope === 'company' ? 'Company Goals' : 'My Goals';

  const meetingTypes = ['Weekly Sync', 'Goal Check-in', 'Mentorship', 'Review Follow-up'];
  const meetingStatusOptions = [
    { key: 'upcoming', label: 'Upcoming Meetings' },
    { key: 'pending', label: 'Pending Meetings' },
    { key: 'completed', label: 'Completed Meetings' },
  ];
  const allMeetingStatusesSelected = selectedMeetingStatuses.length === meetingStatusOptions.length;
  const filteredMeetingStatusOptions = meetingStatusOptions.filter(opt =>
    !meetingTypeSearch.trim() || opt.label.toLowerCase().includes(meetingTypeSearch.trim().toLowerCase())
  );
  const meetingTypeSummaryLabel = allMeetingStatusesSelected
    ? '3 selected'
    : selectedMeetingStatuses.length === 0
    ? 'None selected'
    : selectedMeetingStatuses.length === 1
    ? (meetingStatusOptions.find(o => o.key === selectedMeetingStatuses[0])?.label || '1 selected')
    : `${selectedMeetingStatuses.length} selected`;

  const todayIso = new Date().toISOString().slice(0, 10);
  const baseFilteredMeetings = meetings.filter(m => {
    const bucketKey = m.status === 'cancelled' ? 'completed' : (m.status || 'upcoming');
    if (!selectedMeetingStatuses.includes(bucketKey)) return false;
    if (meetingRangeFilter === 'upcoming_30') {
      const d = new Date(m.meeting_date);
      const now = new Date();
      const diffDays = (d - now) / (1000 * 60 * 60 * 24);
      if (diffDays < -1 || diffDays > 30) return false;
    } else if (meetingRangeFilter === 'this_month') {
      if (!String(m.meeting_date || '').startsWith(todayIso.slice(0, 7))) return false;
    } else if (meetingRangeFilter === 'past') {
      if (m.meeting_date >= todayIso && m.status !== 'completed') return false;
    }
    const term = meetingSearch.trim().toLowerCase();
    if (term) {
      const hay = `${m.title} ${m.meeting_type} ${m.organizer_name} ${m.participant_name} ${m.agenda || ''}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });

  const upcomingMeetings = baseFilteredMeetings.filter(m => m.status === 'upcoming');
  const pendingMeetings = baseFilteredMeetings.filter(m => m.status === 'pending');
  const completedMeetings = baseFilteredMeetings.filter(m => m.status === 'completed' || m.status === 'cancelled');
  const visibleMeetings = selectedBucket === 'upcoming'
    ? upcomingMeetings
    : selectedBucket === 'pending'
    ? pendingMeetings
    : selectedBucket === 'completed'
    ? completedMeetings
    : baseFilteredMeetings;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/80 px-6 pt-3">
        <div className="flex items-center gap-7 border-b border-slate-100 text-xs font-bold tracking-wide">
          <button
            type="button"
            onClick={() => setMainTab('goals')}
            className={`pb-3 border-b-2 transition ${mainTab === 'goals' ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
          >
            GOALS
          </button>
          <button
            type="button"
            onClick={() => setMainTab('meetings')}
            className={`pb-3 border-b-2 transition ${mainTab === 'meetings' ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
          >
            1:1 MEETINGS
          </button>
          <button
            type="button"
            onClick={() => setMainTab('skills')}
            className={`pb-3 border-b-2 transition ${mainTab === 'skills' ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
          >
            SKILLS
          </button>
        </div>

        {mainTab === 'goals' && (
          <div className="flex items-center gap-6 pt-2.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setGoalScope('me')}
              className={`pb-2.5 border-b-2 transition ${goalScope === 'me' ? 'border-indigo-600 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
            >
              Me
            </button>
            <button
              type="button"
              onClick={() => setGoalScope('department')}
              className={`pb-2.5 border-b-2 transition ${goalScope === 'department' ? 'border-indigo-600 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
            >
              Department
            </button>
            <button
              type="button"
              onClick={() => setGoalScope('company')}
              className={`pb-2.5 border-b-2 transition ${goalScope === 'company' ? 'border-indigo-600 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
            >
              Company
            </button>
          </div>
        )}
        {mainTab === 'meetings' && (
          <div className="flex items-center gap-6 pt-2.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMeetingSubTab('meetings')}
              className={`pb-2.5 border-b-2 transition ${meetingSubTab === 'meetings' ? 'border-indigo-600 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
            >
              My Meetings
            </button>
            <button
              type="button"
              onClick={() => setMeetingSubTab('reviews')}
              className={`pb-2.5 border-b-2 transition ${meetingSubTab === 'reviews' ? 'border-indigo-600 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
            >
              Self &amp; Manager Reviews
            </button>
          </div>
        )}
      </div>

      {mainTab === 'goals' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">{goalScopeTitle}</h2>
            {displayedGoals.length > 0 && (
              <button
                type="button"
                onClick={() => setShowGoalModal(true)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm transition"
              >
                + Add goal
              </button>
            )}
          </div>

          {displayedGoals.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 py-16 px-6 flex flex-col items-center justify-center text-center">
              <div className="w-16 h-16 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mb-4">
                <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div className="text-sm font-bold text-slate-900">Welcome to HRMS Goals!</div>
              <p className="text-xs text-slate-500 mt-1.5 max-w-md">
                There are no goals available. Add goals to align and track progress.
              </p>
              <button
                type="button"
                onClick={() => setShowGoalModal(true)}
                className="mt-5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm transition"
              >
                + Add goal
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {displayedGoals.map(g => {
                const canEdit = manageableIds.has(g.employee_id) || (employee && g.employee_id === employee.id);
                return (
                  <div key={g.id} className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900">{g.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {goalScope !== 'me' ? `${g.employee_name} · ` : ''}{g.category} · {g.cycle_label}{g.due_date ? ` · Due ${g.due_date}` : ''}
                        </div>
                        {g.description && <div className="text-xs text-slate-600 mt-1.5">{g.description}</div>}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-bold text-indigo-700">{g.progress}%</span>
                        {canEdit && (
                          <button type="button" onClick={() => handleDeleteGoal(g.id)} className="text-xs font-semibold text-rose-600 hover:underline">
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-indigo-600 rounded-full transition-all" style={{ width: `${g.progress}%` }}></div>
                    </div>
                    {canEdit && (
                      <div className="flex flex-wrap gap-1.5">
                        {[0, 25, 50, 75, 100].map(pct => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => handleUpdateProgress(g.id, pct)}
                            className={`px-2.5 py-0.5 text-[10px] font-semibold rounded-lg border transition ${g.progress === pct ? 'bg-indigo-600 text-white border-indigo-600' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                          >
                            {pct}%
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {mainTab === 'meetings' && meetingSubTab === 'meetings' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">1:1 meetings</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Schedule and track your one-on-one meetings with your manager or teammates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => { setMeetingTypeMenuOpen(false); setShowMeetingModal(true); }}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm transition"
            >
              Schedule meeting
            </button>
          </div>

          {/* Filters Bar */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-sm flex flex-wrap items-center gap-3 text-xs">
            <div className="relative">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Meeting Type</label>
              <button
                type="button"
                onClick={() => setMeetingTypeMenuOpen(o => !o)}
                className="min-w-[175px] px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-white font-medium text-slate-700 flex items-center justify-between gap-3"
              >
                <span>{meetingTypeSummaryLabel}</span>
                <span className="text-slate-400">▾</span>
              </button>
              {meetingTypeMenuOpen && (
                <div className="absolute left-0 mt-1.5 w-64 bg-white border border-slate-200 rounded-xl shadow-xl z-40 p-2.5 space-y-2">
                  <input
                    type="text"
                    value={meetingTypeSearch}
                    onChange={e => setMeetingTypeSearch(e.target.value)}
                    placeholder="Search meeting types..."
                    autoFocus
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <div className="space-y-1 max-h-48 overflow-y-auto pt-1">
                    <label className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer font-semibold text-slate-800 border-b border-slate-100 pb-2">
                      <input
                        type="checkbox"
                        checked={allMeetingStatusesSelected}
                        onChange={() =>
                          setSelectedMeetingStatuses(
                            allMeetingStatusesSelected ? [] : meetingStatusOptions.map(o => o.key)
                          )
                        }
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span>Select All</span>
                    </label>
                    {filteredMeetingStatusOptions.length === 0 ? (
                      <div className="px-2 py-2 text-[11px] text-slate-400 text-center">No matching types</div>
                    ) : filteredMeetingStatusOptions.map(opt => {
                      const isChecked = selectedMeetingStatuses.includes(opt.key);
                      return (
                        <label
                          key={opt.key}
                          className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-slate-700"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() =>
                              setSelectedMeetingStatuses(prev =>
                                prev.includes(opt.key) ? prev.filter(k => k !== opt.key) : [...prev, opt.key]
                              )
                            }
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span>{opt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Date Range</label>
              <select
                value={meetingRangeFilter}
                onChange={e => setMeetingRangeFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-medium text-slate-700"
              >
                <option value="all">All Dates</option>
                <option value="upcoming_30">Next 30 Days</option>
                <option value="this_month">This Month</option>
                <option value="past">Past Meetings</option>
              </select>
            </div>
            <div className="flex-1 min-w-[200px]">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Search</label>
              <input
                type="text"
                value={meetingSearch}
                onChange={e => setMeetingSearch(e.target.value)}
                placeholder="Search meetings..."
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            {(!allMeetingStatusesSelected || meetingRangeFilter !== 'all' || meetingSearch || selectedBucket !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSelectedMeetingStatuses(['upcoming', 'pending', 'completed']);
                  setMeetingTypeSearch('');
                  setMeetingTypeMenuOpen(false);
                  setMeetingRangeFilter('all');
                  setMeetingSearch('');
                  setSelectedBucket('all');
                }}
                className="self-end px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold"
              >
                Reset
              </button>
            )}
          </div>

          {/* Keka-Inspired Split View: Left Status Buckets + Right Meetings List */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-4 space-y-2.5">
              {[
                { key: 'upcoming', title: 'UPCOMING MEETINGS', items: upcomingMeetings, emptyText: 'No upcoming meetings.' },
                { key: 'pending', title: 'PENDING MEETINGS', items: pendingMeetings, emptyText: 'No pending meetings.' },
                { key: 'completed', title: 'COMPLETED MEETINGS', items: completedMeetings, emptyText: 'No past meetings.' },
              ].map(sec => {
                const isOpen = openBuckets[sec.key];
                const isSelected = selectedBucket === sec.key;
                return (
                  <div key={sec.key} className={`bg-white rounded-xl border transition overflow-hidden ${isSelected ? 'border-indigo-400 ring-1 ring-indigo-100' : 'border-slate-200/80'}`}>
                    <div className="px-4 py-3 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedBucket(prev => (prev === sec.key ? 'all' : sec.key))}
                        className="text-left flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-700 hover:text-indigo-700"
                      >
                        <span>{sec.title}</span>
                        <span className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
                          {sec.items.length}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpenBuckets(prev => ({ ...prev, [sec.key]: !prev[sec.key] }))}
                        className="text-slate-400 hover:text-slate-700 text-xs px-1"
                      >
                        {isOpen ? '▴' : '▾'}
                      </button>
                    </div>
                    {isOpen && (
                      <div className="px-4 pb-3 pt-1 border-t border-slate-100 text-xs space-y-1.5">
                        {sec.items.length === 0 ? (
                          <div className="text-[11px] text-slate-400 py-1">{sec.emptyText}</div>
                        ) : sec.items.map(m => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setSelectedBucket(sec.key)}
                            className="w-full text-left p-2 rounded-lg bg-slate-50 hover:bg-indigo-50/70 transition"
                          >
                            <div className="font-semibold text-slate-800 truncate">{m.title}</div>
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              {m.meeting_date} · {m.meeting_time} · {m.participant_name}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="lg:col-span-8">
              {visibleMeetings.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200/80 py-16 px-6 flex flex-col items-center justify-center text-center min-h-[260px]">
                  <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <div className="text-xs font-medium text-slate-500 max-w-sm">
                    No meetings scheduled in this view. Schedule a 1:1 meeting or adjust filters to view meetings.
                  </div>
                  <button
                    type="button"
                    onClick={() => { setMeetingTypeMenuOpen(false); setShowMeetingModal(true); }}
                    className="mt-4 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm transition"
                  >
                    + Schedule meeting
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleMeetings.map(m => {
                    const isOrg = employee && m.organizer_employee_id === employee.id;
                    const peerLabel = isOrg ? `With ${m.participant_name}` : `Hosted by ${m.organizer_name}`;
                    const statusBadge =
                      m.status === 'completed'
                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                        : m.status === 'pending'
                        ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                        : m.status === 'cancelled'
                        ? 'bg-slate-100 text-slate-500'
                        : 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200';
                    return (
                      <div key={m.id} className="bg-white rounded-2xl border border-slate-200/80 p-5 text-xs space-y-2.5 shadow-sm">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-bold text-slate-900">{m.title}</span>
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                {m.meeting_type}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
                                {m.meeting_mode || 'In Person'}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-1">
                              {peerLabel} · {m.meeting_date} · {m.meeting_time}{m.end_time ? ` - ${m.end_time}` : ''} (IST)
                            </div>
                          </div>
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize ${statusBadge}`}>
                            {m.status}
                          </span>
                        </div>
                        {m.agenda && (
                          <div className="text-slate-600 bg-slate-50 rounded-xl px-3 py-2">
                            <span className="font-semibold text-slate-700">Agenda:</span> {m.agenda}
                          </div>
                        )}
                        {m.notes && (
                          <div className="text-indigo-900 bg-indigo-50/70 rounded-xl px-3 py-2">
                            <span className="font-semibold">Notes:</span> {m.notes}
                          </div>
                        )}
                        <div className="pt-1 flex flex-wrap justify-end gap-2">
                          {m.status === 'upcoming' && (
                            <button
                              type="button"
                              onClick={() => handleMeetingStatus(m.id, 'pending')}
                              className="px-3 py-1 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50 font-semibold"
                            >
                              Mark Pending
                            </button>
                          )}
                          {m.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => handleMeetingStatus(m.id, 'completed')}
                              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                            >
                              Complete
                            </button>
                          )}
                          {(isOrg || isApprover) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteMeeting(m.id)}
                              className="px-3 py-1 rounded-lg text-rose-600 hover:bg-rose-50 font-semibold"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {mainTab === 'meetings' && meetingSubTab === 'reviews' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">Self &amp; Manager Reviews</h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSelfReviewModal(true)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm transition"
              >
                + Self Review
              </button>
              {isApprover && manageableTeammates.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowEvalModal(true)}
                  className="px-4 py-2 border border-indigo-200 text-indigo-700 hover:bg-indigo-50 text-xs font-semibold rounded-xl transition"
                >
                  Evaluate Team
                </button>
              )}
            </div>
          </div>

          {reviews.length === 0 && (!isApprover || teamReviews.length === 0) ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 py-14 px-6 flex flex-col items-center justify-center text-center">
              <div className="text-sm font-bold text-slate-900">No 1:1 reviews yet</div>
              <p className="text-xs text-slate-500 mt-1">Submit your self review to start a performance check-in with your manager.</p>
              <button
                type="button"
                onClick={() => setShowSelfReviewModal(true)}
                className="mt-4 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm transition"
              >
                + Self Review
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {reviews.length > 0 && (
                <div className="space-y-3">
                  {reviews.map(r => (
                    <div key={r.id} className="bg-white rounded-2xl border border-slate-200/80 p-5 text-xs space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900">{r.cycle_label}</span>
                        <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${r.status === 'completed' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                          {r.status === 'completed' ? (r.final_rating || 'Completed') : 'Pending Review'}
                        </span>
                      </div>
                      {r.self_rating && <div className="text-slate-600"><span className="font-semibold text-slate-800">Self ({r.self_rating}/5):</span> {r.self_comments}</div>}
                      {r.manager_rating && <div className="text-indigo-900 bg-indigo-50/70 rounded-xl p-3"><span className="font-semibold">Manager ({r.reviewer_name || 'Reviewer'} · {r.final_rating}):</span> {r.manager_feedback}</div>}
                    </div>
                  ))}
                </div>
              )}

              {isApprover && teamReviews.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Team Check-ins</h3>
                  {teamReviews.map(r => (
                    <div key={r.id} className="bg-white rounded-2xl border border-slate-200/80 p-4 text-xs flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="font-bold text-slate-900">{r.employee_name} ({r.employee_code}) · {r.cycle_label}</div>
                        {r.self_comments && <div className="text-slate-600 mt-1">Self ({r.self_rating}/5): {r.self_comments}</div>}
                      </div>
                      {r.status === 'completed' ? (
                        <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-semibold text-[11px]">{r.final_rating}</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEvalForm({ review_id: String(r.id), employee_id: String(r.employee_id), cycle_label: r.cycle_label, manager_rating: r.self_rating || 4, manager_feedback: '' });
                            setShowEvalModal(true);
                          }}
                          className="px-3 py-1.5 bg-indigo-600 text-white font-semibold rounded-xl hover:bg-indigo-700"
                        >
                          Evaluate
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {mainTab === 'skills' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Skills &amp; Feedback</h2>
            <button
              type="button"
              onClick={() => setShowFeedbackModal(true)}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm transition"
            >
              + Give Feedback
            </button>
          </div>

          {feedbackList.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 py-14 px-6 flex flex-col items-center justify-center text-center">
              <div className="text-sm font-bold text-slate-900">No skills feedback yet</div>
              <p className="text-xs text-slate-500 mt-1">Recognize a teammate or share coaching feedback.</p>
              <button
                type="button"
                onClick={() => setShowFeedbackModal(true)}
                className="mt-4 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm transition"
              >
                + Give Feedback
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {feedbackList.map(f => (
                <div key={f.id} className="bg-white rounded-2xl border border-slate-200/80 p-4 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-slate-900">{f.from_user_name} -&gt; {f.to_employee_name}</div>
                    <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold text-[10px]">
                      {f.feedback_type}{f.rating ? ` · ${f.rating}/5` : ''}
                    </span>
                  </div>
                  <div className="text-slate-600">{f.message}</div>
                  <div className="text-[10px] text-slate-400">{new Date(f.created_at).toLocaleString()}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showGoalModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Add Goal</h3>
              <button type="button" onClick={() => setShowGoalModal(false)} className="text-slate-400 hover:text-slate-700 text-sm">✕</button>
            </div>
            <form onSubmit={handleCreateGoal} className="space-y-3 text-xs">
              {isApprover && manageableTeammates.length > 0 && (
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Owner</label>
                  <select value={goalForm.employee_id} onChange={(e) => setGoalForm({ ...goalForm, employee_id: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                    <option value="">Myself ({employee ? `${employee.firstname} ${employee.lastname}` : user?.name})</option>
                    {manageableTeammates.map(t => <option key={t.id} value={t.id}>{t.full_name} ({t.employee_code})</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Goal Title *</label>
                <input type="text" required value={goalForm.title} onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })} placeholder="e.g. Ship v2 Analytics Module" className="w-full px-3 py-2 border border-slate-200 rounded-xl"></input>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Category</label>
                  <select value={goalForm.category} onChange={(e) => setGoalForm({ ...goalForm, category: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                    <option value="Goal">Goal</option>
                    <option value="KPI">KPI</option>
                    <option value="Project Delivery">Project Delivery</option>
                    <option value="Skill Development">Skill Development</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Cycle</label>
                  <select value={goalForm.cycle_label} onChange={(e) => setGoalForm({ ...goalForm, cycle_label: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                    {cycles.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Description</label>
                <textarea rows="2" value={goalForm.description} onChange={(e) => setGoalForm({ ...goalForm, description: e.target.value })} placeholder="Key outcome or notes..." className="w-full px-3 py-2 border border-slate-200 rounded-xl"></textarea>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setShowGoalModal(false)} className="px-4 py-2 border border-slate-200 rounded-xl text-slate-600 font-semibold">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl">Save Goal</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showMeetingModal && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
          <div className="flex-1" onClick={() => { setShowMeetingModal(false); setMeetingErrors({}); }} />
          <div className="w-full max-w-4xl bg-white h-full shadow-2xl flex flex-col border-l border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Schedule Meeting</h3>
              <button
                type="button"
                onClick={() => { setShowMeetingModal(false); setMeetingErrors({}); }}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleScheduleMeeting} noValidate className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-slate-200 text-xs">
                {/* Left Column: Meeting Details */}
                <div className="md:col-span-7 p-6 space-y-4">
                  <div className="text-sm font-bold text-slate-800">Meeting Details</div>

                  {/* Participants */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Participants</label>
                    <select
                      value={meetingForm.participant_employee_id}
                      onChange={e => {
                        setMeetingForm({ ...meetingForm, participant_employee_id: e.target.value });
                        if (e.target.value) setMeetingErrors(prev => ({ ...prev, participant: '' }));
                      }}
                      className={`w-full px-3.5 py-2.5 border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                        meetingErrors.participant ? 'border-rose-400' : 'border-slate-300'
                      }`}
                    >
                      <option value="">Add participants (manager or teammate)</option>
                      {otherTeammates.map(t => (
                        <option key={t.id} value={t.id}>
                          {t.full_name} ({t.employee_code}){t.department_name ? ` · ${t.department_name}` : ''}
                        </option>
                      ))}
                    </select>
                    {meetingErrors.participant && (
                      <p className="text-[11px] text-rose-600 font-medium mt-1">{meetingErrors.participant}</p>
                    )}
                  </div>

                  {/* Meeting Title */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Meeting Title</label>
                    <input
                      type="text"
                      value={meetingForm.title}
                      onChange={e => {
                        setMeetingForm({ ...meetingForm, title: e.target.value });
                        if (e.target.value.trim()) setMeetingErrors(prev => ({ ...prev, title: '' }));
                      }}
                      onBlur={() => {
                        if (!meetingForm.title.trim()) setMeetingErrors(prev => ({ ...prev, title: 'Meeting title is required' }));
                      }}
                      placeholder="Add meeting title"
                      className={`w-full px-3.5 py-2.5 border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                        meetingErrors.title ? 'border-rose-400' : 'border-slate-300'
                      }`}
                    />
                    {meetingErrors.title && (
                      <p className="text-[11px] text-rose-600 font-medium mt-1">{meetingErrors.title}</p>
                    )}
                  </div>

                  {/* Meeting Mode Radio Options */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1.5">Meeting Mode</label>
                    <div className="space-y-2">
                      {['In Person', 'Online Meeting'].map(mode => {
                        const checked = meetingForm.meeting_mode === mode;
                        return (
                          <label
                            key={mode}
                            className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg border cursor-pointer transition ${
                              checked
                                ? 'border-indigo-500 bg-indigo-50/40 text-slate-900 font-semibold'
                                : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <input
                              type="radio"
                              name="meeting_mode"
                              checked={checked}
                              onChange={() => setMeetingForm({ ...meetingForm, meeting_mode: mode })}
                              className="text-indigo-600 focus:ring-indigo-500"
                            />
                            <span>{mode}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Meeting Type & Date */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">Date</label>
                      <input
                        type="date"
                        required
                        value={meetingForm.meeting_date}
                        onChange={e => setMeetingForm({ ...meetingForm, meeting_date: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">Meeting Type</label>
                      <select
                        value={meetingForm.meeting_type}
                        onChange={e => setMeetingForm({ ...meetingForm, meeting_type: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium"
                      >
                        {meetingTypes.map(t => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                  </div>

                  {/* Start Time, End Time & Duration */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">Time &amp; Duration</label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="time"
                        value={meetingForm.meeting_time}
                        onChange={e => setMeetingForm({ ...meetingForm, meeting_time: e.target.value })}
                        className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium"
                      />
                      <span className="text-slate-400">to</span>
                      <input
                        type="time"
                        value={meetingForm.end_time}
                        onChange={e => setMeetingForm({ ...meetingForm, end_time: e.target.value })}
                        className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium"
                      />
                      <span className="text-[11px] text-slate-400">(UTC+05:30)</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1.5">
                      Duration: <strong className="text-slate-700">{computeMeetingDuration(meetingForm.meeting_time, meetingForm.end_time)}</strong>
                    </div>
                  </div>
                </div>

                {/* Right Column: Meeting Agenda & Templates */}
                <div className="md:col-span-5 p-6 bg-slate-50/40 space-y-4">
                  <div className="flex flex-col items-center text-center pt-1">
                    <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center mb-2">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                      </svg>
                    </div>
                    <div className="text-sm font-bold text-slate-900">Meeting Agenda</div>
                    <button
                      type="button"
                      onClick={() => setAgendaEditorOpen(o => !o)}
                      className="mt-2.5 px-4 py-1.5 rounded-lg border border-indigo-300 bg-white hover:bg-indigo-50 text-indigo-700 font-semibold text-xs transition"
                    >
                      {agendaEditorOpen || meetingForm.agenda ? 'Edit Agenda Points' : '+ Create New Agenda'}
                    </button>
                  </div>

                  {(agendaEditorOpen || meetingForm.agenda) && (
                    <div>
                      <textarea
                        rows="5"
                        value={meetingForm.agenda}
                        onChange={e => setMeetingForm({ ...meetingForm, agenda: e.target.value })}
                        placeholder="Write discussion points for this 1:1 meeting..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  )}

                  <div className="flex items-center gap-2 text-[11px] text-slate-400">
                    <div className="h-px flex-1 bg-slate-200" />
                    <span>or browse from templates</span>
                    <div className="h-px flex-1 bg-slate-200" />
                  </div>

                  <div className="space-y-2.5">
                    {agendaTemplates.map(tpl => (
                      <button
                        key={tpl.name}
                        type="button"
                        onClick={() => {
                          setMeetingForm(prev => ({
                            ...prev,
                            title: prev.title.trim() ? prev.title : tpl.name,
                            agenda: tpl.content,
                          }));
                          setAgendaEditorOpen(true);
                          setMeetingErrors(prev => ({ ...prev, title: '' }));
                        }}
                        className="w-full text-left p-3.5 rounded-xl border border-slate-200 bg-white hover:border-indigo-300 hover:shadow-sm transition flex items-start gap-3"
                      >
                        <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center flex-shrink-0 mt-0.5">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                          </svg>
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800">{tpl.name}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">HRMS Template · {tpl.subtitle}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="px-6 py-3.5 border-t border-slate-200 bg-white flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => { setShowMeetingModal(false); setMeetingErrors({}); }}
                  className="px-4 py-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-lg text-xs shadow-sm"
                >
                  Schedule Meeting
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showSelfReviewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Self Review</h3>
              <button type="button" onClick={() => setShowSelfReviewModal(false)} className="text-slate-400 hover:text-slate-700 text-sm">✕</button>
            </div>
            <form onSubmit={handleSubmitSelfReview} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Cycle</label>
                  <select value={selfReviewForm.cycle_label} onChange={(e) => setSelfReviewForm({ ...selfReviewForm, cycle_label: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                    {cycles.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Rating (1-5)</label>
                  <select value={selfReviewForm.self_rating} onChange={(e) => setSelfReviewForm({ ...selfReviewForm, self_rating: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                    <option value="5">5 - Outstanding</option>
                    <option value="4">4 - Exceeds Expectations</option>
                    <option value="3">3 - Meets Expectations</option>
                    <option value="2">2 - Needs Improvement</option>
                    <option value="1">1 - Unsatisfactory</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Summary *</label>
                <textarea rows="3" required value={selfReviewForm.self_comments} onChange={(e) => setSelfReviewForm({ ...selfReviewForm, self_comments: e.target.value })} placeholder="Share accomplishments and takeaways..." className="w-full px-3 py-2 border border-slate-200 rounded-xl"></textarea>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setShowSelfReviewModal(false)} className="px-4 py-2 border border-slate-200 rounded-xl text-slate-600 font-semibold">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl">Submit</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showEvalModal && isApprover && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Evaluate Team Member</h3>
              <button type="button" onClick={() => setShowEvalModal(false)} className="text-slate-400 hover:text-slate-700 text-sm">✕</button>
            </div>
            <form onSubmit={handleEvaluate} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Team Member *</label>
                <select required value={evalForm.employee_id} onChange={(e) => setEvalForm({ ...evalForm, employee_id: e.target.value, review_id: '' })} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                  <option value="">Select employee...</option>
                  {manageableTeammates.map(t => <option key={t.id} value={t.id}>{t.full_name} ({t.employee_code})</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Cycle</label>
                  <select value={evalForm.cycle_label} onChange={(e) => setEvalForm({ ...evalForm, cycle_label: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                    {cycles.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Final Rating</label>
                  <select value={evalForm.manager_rating} onChange={(e) => setEvalForm({ ...evalForm, manager_rating: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                    <option value="5">5 - Outstanding</option>
                    <option value="4">4 - Exceeds Expectations</option>
                    <option value="3">3 - Meets Expectations</option>
                    <option value="2">2 - Needs Improvement</option>
                    <option value="1">1 - Unsatisfactory</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Feedback *</label>
                <textarea rows="3" required value={evalForm.manager_feedback} onChange={(e) => setEvalForm({ ...evalForm, manager_feedback: e.target.value })} placeholder="Manager feedback..." className="w-full px-3 py-2 border border-slate-200 rounded-xl"></textarea>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setShowEvalModal(false)} className="px-4 py-2 border border-slate-200 rounded-xl text-slate-600 font-semibold">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl">Complete</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showFeedbackModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Give Feedback</h3>
              <button type="button" onClick={() => setShowFeedbackModal(false)} className="text-slate-400 hover:text-slate-700 text-sm">✕</button>
            </div>
            <form onSubmit={handleSendFeedback} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Teammate *</label>
                <select required value={fbForm.to_employee_id} onChange={(e) => setFbForm({ ...fbForm, to_employee_id: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                  <option value="">Select employee...</option>
                  {otherTeammates.map(t => <option key={t.id} value={t.id}>{t.full_name} ({t.employee_code})</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Type</label>
                  <select value={fbForm.feedback_type} onChange={(e) => setFbForm({ ...fbForm, feedback_type: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                    <option value="Appreciation">Appreciation</option>
                    <option value="Coaching">Coaching</option>
                    <option value="Growth Suggestion">Growth Suggestion</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Rating</label>
                  <select value={fbForm.rating} onChange={(e) => setFbForm({ ...fbForm, rating: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white">
                    <option value="5">5 / 5</option>
                    <option value="4">4 / 5</option>
                    <option value="3">3 / 5</option>
                    <option value="2">2 / 5</option>
                    <option value="1">1 / 5</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Message *</label>
                <textarea rows="3" required value={fbForm.message} onChange={(e) => setFbForm({ ...fbForm, message: e.target.value })} placeholder="Share recognition or coaching..." className="w-full px-3 py-2 border border-slate-200 rounded-xl"></textarea>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setShowFeedbackModal(false)} className="px-4 py-2 border border-slate-200 rounded-xl text-slate-600 font-semibold">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl">Send Feedback</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

