import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';

export default function PerformancePage({ user, employee, isApprover, showToast }) {
  const [mainTab, setMainTab] = useState('goals');
  const [goalScope, setGoalScope] = useState('me');
  const [goals, setGoals] = useState([]);
  const [deptGoals, setDeptGoals] = useState([]);
  const [companyGoals, setCompanyGoals] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [teamReviews, setTeamReviews] = useState([]);
  const [feedbackList, setFeedbackList] = useState([]);
  const [teammates, setTeammates] = useState([]);

  const [showGoalModal, setShowGoalModal] = useState(false);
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
      const [myG, depG, compG, myR, fbs, mates] = await Promise.all([
        api('/performance/goals?scope=mine'),
        api('/performance/goals?scope=department'),
        api('/performance/goals?scope=company'),
        api('/performance/reviews?scope=mine'),
        api('/performance/feedback'),
        api('/performance/teammates'),
      ]);
      setGoals(myG);
      setDeptGoals(depG);
      setCompanyGoals(compG);
      setReviews(myR);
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

  const manageableTeammates = teammates.filter(t => t.can_manage && !t.is_self);
  const manageableIds = new Set(teammates.filter(t => t.can_manage).map(t => t.id));
  const otherTeammates = teammates.filter(t => !t.is_self);
  const displayedGoals = goalScope === 'department' ? deptGoals : goalScope === 'company' ? companyGoals : goals;
  const goalScopeTitle = goalScope === 'department' ? 'Department Goals' : goalScope === 'company' ? 'Company Goals' : 'My Goals';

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

      {mainTab === 'meetings' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">1:1 Meetings &amp; Reviews</h2>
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

