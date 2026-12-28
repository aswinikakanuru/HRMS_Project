import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import Avatar from '../components/Avatar';

const ANNOUNCEMENT_TYPES = [
  'General',
  'Company News',
  'Policy Update',
  'Event',
  'IT / System Notice',
  'Holiday / Celebration',
];

export default function EngagePage({ user, employee, showToast }) {
  const [subTab, setSubTab] = useState('post'); // post (Announcements) | poll | praise | article
  const [annViewTab, setAnnViewTab] = useState('active'); // active | draft | all
  const [dateRangeFilter, setDateRangeFilter] = useState('all');
  const [annTypeFilter, setAnnTypeFilter] = useState('all');
  const [annStatusFilter, setAnnStatusFilter] = useState('all');
  const [pollAddedBy, setPollAddedBy] = useState('');
  const [pollUnvotedOnly, setPollUnvotedOnly] = useState(false);
  const [pollDeptFilter, setPollDeptFilter] = useState('all');
  const [pollLocationFilter, setPollLocationFilter] = useState('all');
  const [departmentsList, setDepartmentsList] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [feed, setFeed] = useState([]);
  const [orgPeople, setOrgPeople] = useState([]);
  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [announcementType, setAnnouncementType] = useState('General');
  const [content, setContent] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [praiseRecipientId, setPraiseRecipientId] = useState('');
  const [praiseBadge, setPraiseBadge] = useState('Team Player');
  const [posting, setPosting] = useState(false);

  const loadEngage = useCallback(async (typeFilter = subTab) => {
    try {
      const [rows, people, depts] = await Promise.all([
        api(`/engage/feed?post_type=${encodeURIComponent(typeFilter)}`),
        api('/employees/organization/directory').catch(() => []),
        api('/departments/').catch(() => []),
      ]);
      if (Array.isArray(rows)) setFeed(rows);
      if (Array.isArray(people)) setOrgPeople(people);
      if (Array.isArray(depts)) setDepartmentsList(depts);
    } catch {}
  }, [subTab]);

  useEffect(() => {
    loadEngage(subTab);
  }, [subTab, loadEngage]);

  const submitPost = async (targetStatus = 'active') => {
    if (!content.trim()) return showToast('Please enter content', 'error');
    const payload = {
      post_type: subTab,
      content: content.trim(),
      status: targetStatus,
    };
    if (subTab === 'post') {
      if (title.trim()) payload.title = title.trim();
      payload.announcement_type = announcementType;
    } else if (subTab === 'poll') {
      const cleanOpts = pollOptions.map(o => o.trim()).filter(Boolean);
      if (cleanOpts.length < 2) return showToast('Please enter at least 2 poll options', 'error');
      payload.options = cleanOpts;
    } else if (subTab === 'praise') {
      if (!praiseRecipientId) return showToast('Please select a colleague to praise', 'error');
      payload.praise_recipient_id = parseInt(praiseRecipientId, 10);
      payload.praise_badge = praiseBadge;
    }
    setPosting(true);
    try {
      await api('/engage/posts', 'POST', payload);
      setTitle('');
      setAnnouncementType('General');
      setContent('');
      setPollOptions(['', '']);
      setPraiseRecipientId('');
      setComposerOpen(false);
      if (subTab === 'post' && targetStatus === 'draft') {
        setAnnViewTab('draft');
        showToast('Saved as draft');
      } else {
        if (subTab === 'post') setAnnViewTab('active');
        showToast(subTab === 'poll' ? 'Poll created' : subTab === 'praise' ? 'Praise sent' : subTab === 'article' ? 'Article published' : 'Announcement published');
      }
      loadEngage(subTab);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setPosting(false);
    }
  };

  const handleCreate = (e) => {
    e.preventDefault();
    submitPost('active');
  };

  const handleUpdateStatus = async (postId, nextStatus) => {
    try {
      const updated = await api(`/engage/posts/${postId}`, 'PATCH', { status: nextStatus });
      setFeed(prev => prev.map(p => (p.id === postId ? updated : p)));
      showToast(nextStatus === 'active' ? 'Announcement published' : `Moved to ${nextStatus}`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleVotePoll = async (postId, optionId) => {
    try {
      const updated = await api(`/engage/posts/${postId}/vote`, 'POST', { option_id: optionId });
      setFeed(prev => prev.map(p => (p.id === postId ? updated : p)));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleToggleLike = async (postId) => {
    try {
      const updated = await api(`/engage/posts/${postId}/like`, 'POST');
      setFeed(prev => prev.map(p => (p.id === postId ? updated : p)));
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDelete = async (postId) => {
    try {
      await api(`/engage/posts/${postId}`, 'DELETE');
      setFeed(prev => prev.filter(p => p.id !== postId));
      showToast('Removed', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const tabs = [
    { id: 'post', label: 'ANNOUNCEMENTS', heading: 'Announcements', subtitle: '', emptyTitle: 'No Announcements yet', btnLabel: '+ New Announcement' },
    { id: 'poll', label: 'POLLS', heading: 'Polls', subtitle: 'View organization polls and share your vote here.', emptyTitle: 'No polls found', btnLabel: '+ Create Poll' },
    { id: 'praise', label: 'PRAISE', heading: 'Praise', subtitle: '', emptyTitle: 'No Praise yet', btnLabel: '+ Send Praise' },
    { id: 'article', label: 'ARTICLES', heading: 'Articles', subtitle: '', emptyTitle: 'No Articles yet', btnLabel: '+ Write Article' },
  ];
  const activeMeta = tabs.find(t => t.id === subTab) || tabs[0];

  const pollDepartmentOptions = Array.from(
    new Set([
      ...departmentsList.map(d => d.name).filter(Boolean),
      ...feed.map(item => item.author_department).filter(Boolean),
    ])
  ).sort();
  const pollLocationOptions = Array.from(
    new Set([
      ...orgPeople.map(p => p.location).filter(Boolean),
      ...feed.map(item => item.author_location).filter(Boolean),
    ])
  ).sort();

  const matchesDateRange = (createdAt, rangeVal) => {
    if (rangeVal === 'all' || !createdAt) return true;
    const dt = new Date(createdAt);
    const now = new Date();
    const diffDays = (now - dt) / (1000 * 60 * 60 * 24);
    if (rangeVal === 'today') return dt.toDateString() === now.toDateString();
    if (rangeVal === '7days') return diffDays <= 7;
    if (rangeVal === '30days') return diffDays <= 30;
    if (rangeVal === '6months') return diffDays <= 183;
    if (rangeVal === 'month') return dt.getMonth() === now.getMonth() && dt.getFullYear() === now.getFullYear();
    return true;
  };

  const resetPollFilters = () => {
    setSearchQuery('');
    setPollAddedBy('');
    setPollUnvotedOnly(false);
    setDateRangeFilter('all');
    setPollDeptFilter('all');
    setPollLocationFilter('all');
  };

  const activeCount = feed.filter(item => (item.status || 'active') === 'active').length;
  const draftCount = feed.filter(item => item.status === 'draft').length;
  const allCount = feed.length;

  const filteredFeed = feed.filter(item => {
    const itemStatus = item.status || 'active';
    if (subTab === 'post') {
      if (annViewTab === 'active' && itemStatus !== 'active') return false;
      if (annViewTab === 'draft' && itemStatus !== 'draft') return false;
      if (annStatusFilter !== 'all' && itemStatus !== annStatusFilter) return false;
      if (annTypeFilter !== 'all' && (item.announcement_type || 'General') !== annTypeFilter) return false;
      if (!matchesDateRange(item.created_at, dateRangeFilter)) return false;
    } else if (subTab === 'poll') {
      const addedTerm = pollAddedBy.trim().toLowerCase();
      if (addedTerm && !(item.author_name || '').toLowerCase().includes(addedTerm)) return false;
      if (pollUnvotedOnly && Array.isArray(item.options) && item.options.some(o => o.selected_by_me)) return false;
      if (pollDeptFilter !== 'all' && (item.author_department || '') !== pollDeptFilter) return false;
      if (pollLocationFilter !== 'all' && (item.author_location || '') !== pollLocationFilter) return false;
      if (!matchesDateRange(item.created_at, dateRangeFilter)) return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (item.title || '').toLowerCase().includes(q) ||
      (item.content || '').toLowerCase().includes(q) ||
      (item.announcement_type || '').toLowerCase().includes(q) ||
      (item.author_name || '').toLowerCase().includes(q) ||
      (item.praise_recipient_name || '').toLowerCase().includes(q) ||
      (Array.isArray(item.options) && item.options.some(o => (o.option_text || '').toLowerCase().includes(q)))
    );
  });

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/80 px-6 pt-3">
        <div className="flex items-center gap-7 text-xs font-bold tracking-wide overflow-x-auto">
          {tabs.map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSubTab(t.id);
                setComposerOpen(false);
                setSearchQuery('');
              }}
              className={`pb-3 border-b-2 whitespace-nowrap transition ${
                subTab === t.id ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{activeMeta.heading}</h2>
          {activeMeta.subtitle && (
            <p className="text-xs text-slate-500 mt-0.5">{activeMeta.subtitle}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setComposerOpen(o => !o)}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm transition"
        >
          {composerOpen ? 'Close' : activeMeta.btnLabel}
        </button>
      </div>

      {subTab === 'post' && (
        <div className="space-y-0">
          {/* Active / Drafts / All Tab Switcher */}
          <div className="inline-flex bg-white border border-b-0 border-slate-200 rounded-t-xl overflow-hidden text-xs font-semibold">
            {[
              { id: 'active', label: 'Active', count: activeCount },
              { id: 'draft', label: 'Drafts', count: draftCount },
              { id: 'all', label: 'All', count: allCount },
            ].map(tab => {
              const isSelected = annViewTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAnnViewTab(tab.id)}
                  className={`px-4 py-2.5 flex items-center gap-2 border-r last:border-r-0 border-slate-200 transition ${
                    isSelected
                      ? 'bg-indigo-50/70 text-indigo-700'
                      : 'bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    isSelected ? 'bg-white text-indigo-700 border border-indigo-200' : 'bg-slate-100 text-slate-600'
                  }`}>
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Keka-Style Segmented Filter Toolbar */}
          <div className="bg-white rounded-b-xl rounded-tr-xl border border-slate-200/90 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-xs">
            <div className="lg:col-span-3 px-3.5 py-2 flex items-center justify-between gap-2">
              <select
                aria-label="Date Range"
                value={dateRangeFilter}
                onChange={e => setDateRangeFilter(e.target.value)}
                className="w-full bg-transparent text-slate-600 font-medium focus:outline-none py-1"
              >
                <option value="all">Date Range</option>
                <option value="today">Today</option>
                <option value="7days">Last 7 Days</option>
                <option value="30days">Last 30 Days</option>
                <option value="month">This Month</option>
              </select>
            </div>
            <div className="lg:col-span-3 px-3.5 py-2 flex items-center justify-between gap-2">
              <select
                aria-label="Announcement Type"
                value={annTypeFilter}
                onChange={e => setAnnTypeFilter(e.target.value)}
                className="w-full bg-transparent text-slate-600 font-medium focus:outline-none py-1"
              >
                <option value="all">Announcement Type</option>
                {ANNOUNCEMENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="lg:col-span-2 px-3.5 py-2 flex items-center justify-between gap-2">
              <select
                aria-label="Status"
                value={annStatusFilter}
                onChange={e => setAnnStatusFilter(e.target.value)}
                className="w-full bg-transparent text-slate-600 font-medium focus:outline-none py-1"
              >
                <option value="all">Status</option>
                <option value="active">Active</option>
                <option value="draft">Draft</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <div className="lg:col-span-4 px-3.5 py-2 flex items-center gap-2">
              <svg className="w-4 h-4 text-slate-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search"
                className="w-full text-xs text-slate-700 bg-transparent focus:outline-none py-1"
              />
            </div>
          </div>
        </div>
      )}

      {composerOpen && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <form onSubmit={handleCreate} className="space-y-3 text-xs">
            {subTab === 'post' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="font-semibold text-slate-700 block mb-1">Announcement Title</label>
                  <input
                    type="text"
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    placeholder="Enter announcement title..."
                    className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Announcement Type</label>
                  <select
                    value={announcementType}
                    onChange={e => setAnnouncementType(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50"
                  >
                    {ANNOUNCEMENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>
            )}

            {subTab === 'praise' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Recognize Colleague</label>
                  <select
                    value={praiseRecipientId}
                    onChange={e => setPraiseRecipientId(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50"
                  >
                    <option value="">Select employee...</option>
                    {orgPeople.filter(p => !employee || p.id !== employee.id).map(p => (
                      <option key={p.id} value={p.id}>{p.name}{p.department_name ? ` (${p.department_name})` : ''}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Praise Badge</label>
                  <select
                    value={praiseBadge}
                    onChange={e => setPraiseBadge(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50"
                  >
                    <option value="Team Player">Team Player</option>
                    <option value="Star Performer">Star Performer</option>
                    <option value="Problem Solver">Problem Solver</option>
                    <option value="Quick Learner">Quick Learner</option>
                    <option value="Above & Beyond">Above &amp; Beyond</option>
                    <option value="Customer Hero">Customer Hero</option>
                  </select>
                </div>
              </div>
            )}

            <textarea
              rows="3"
              value={content}
              onChange={e => setContent(e.target.value)}
              placeholder={
                subTab === 'poll'
                  ? 'Ask a poll question to your organization...'
                  : subTab === 'praise'
                  ? 'Write a thank you or appreciation note...'
                  : subTab === 'article'
                  ? 'Write an article or company guide...'
                  : 'Write your company announcement...'
              }
              className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            ></textarea>

            {subTab === 'poll' && (
              <div className="space-y-2">
                {pollOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={opt}
                      onChange={e => {
                        const next = [...pollOptions];
                        next[idx] = e.target.value;
                        setPollOptions(next);
                      }}
                      placeholder={`Option ${idx + 1}`}
                      className="flex-1 p-2 rounded-xl border border-slate-200 bg-slate-50"
                    ></input>
                    {pollOptions.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setPollOptions(pollOptions.filter((_, i) => i !== idx))}
                        className="px-2.5 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 font-semibold"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
                {pollOptions.length < 5 && (
                  <button type="button" onClick={() => setPollOptions([...pollOptions, ''])} className="text-indigo-600 hover:underline font-semibold">
                    + Add Option
                  </button>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2">
              {subTab === 'post' && (
                <button
                  type="button"
                  disabled={posting}
                  onClick={() => submitPost('draft')}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold transition disabled:opacity-50"
                >
                  Save Draft
                </button>
              )}
              <button
                type="submit"
                disabled={posting}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition disabled:opacity-50"
              >
                {posting ? 'Publishing...' : subTab === 'poll' ? 'Create Poll' : subTab === 'praise' ? 'Send Praise' : subTab === 'article' ? 'Publish Article' : 'Publish Post'}
              </button>
            </div>
          </form>
        </div>
      )}

      {subTab !== 'post' && subTab !== 'poll' && (
        <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-2.5 flex items-center gap-2">
          <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search"
            className="w-full text-xs text-slate-700 bg-transparent focus:outline-none"
          ></input>
        </div>
      )}

      {subTab === 'poll' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Filter Sidebar (OPTIONS / RESET) */}
          <aside className="lg:col-span-3 bg-white rounded-2xl border border-slate-200/90 shadow-sm p-4 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Options</span>
              <button
                type="button"
                onClick={resetPollFilters}
                className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 hover:text-indigo-700"
              >
                Reset
              </button>
            </div>

            <div>
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search polls..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Added by</label>
              <input
                type="text"
                value={pollAddedBy}
                onChange={e => setPollAddedBy(e.target.value)}
                placeholder="Search employee"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <label className="flex items-center justify-between gap-2 py-1 cursor-pointer select-none">
              <span className="font-medium text-slate-700">Unvoted polls only</span>
              <button
                type="button"
                role="switch"
                aria-checked={pollUnvotedOnly}
                onClick={() => setPollUnvotedOnly(v => !v)}
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
                  pollUnvotedOnly ? 'bg-indigo-600' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition ${
                    pollUnvotedOnly ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </label>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Date Range</label>
              <select
                value={dateRangeFilter}
                onChange={e => setDateRangeFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 font-medium"
              >
                <option value="all">All Dates</option>
                <option value="today">Today</option>
                <option value="7days">Last 7 Days</option>
                <option value="30days">Last 30 Days</option>
                <option value="6months">Last 6 Months</option>
                <option value="month">This Month</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Department</label>
              <select
                value={pollDeptFilter}
                onChange={e => setPollDeptFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 font-medium"
              >
                <option value="all">Select Department</option>
                {pollDepartmentOptions.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Location</label>
              <select
                value={pollLocationFilter}
                onChange={e => setPollLocationFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 font-medium"
              >
                <option value="all">Select Location</option>
                {pollLocationOptions.map(loc => <option key={loc} value={loc}>{loc}</option>)}
              </select>
            </div>
          </aside>

          {/* Right Polls Results Area */}
          <div className="lg:col-span-9 space-y-3">
            {filteredFeed.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200/80 py-20 px-6 flex flex-col items-center justify-center text-center min-h-[340px]">
                <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-400 flex items-center justify-center mb-4">
                  <svg className="w-9 h-9" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                  </svg>
                </div>
                <div className="text-sm font-bold text-slate-700">No polls found</div>
                <p className="text-xs text-slate-400 mt-1 max-w-sm">
                  Try changing the date range or filters, or create a new organization poll.
                </p>
                <button
                  type="button"
                  onClick={() => setComposerOpen(true)}
                  className="mt-4 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm transition"
                >
                  + Create Poll
                </button>
              </div>
            ) : (
              filteredFeed.map(item => (
                <div key={item.id} className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={item.author_name} src={item.author_profile_pic} sizeClass="w-9 h-9 text-xs" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900">{item.author_name}</div>
                        <div className="text-[11px] text-slate-400">
                          {item.author_role}
                          {item.author_department ? ` · ${item.author_department}` : ''}
                          {item.author_location ? ` · ${item.author_location}` : ''}
                          {` · ${item.created_at ? new Date(item.created_at).toLocaleString() : ''}`}
                        </div>
                      </div>
                    </div>
                    {item.can_delete && (
                      <button type="button" onClick={() => handleDelete(item.id)} className="text-[11px] text-rose-500 hover:text-rose-700 font-semibold">
                        Delete
                      </button>
                    )}
                  </div>

                  <p className="text-xs font-semibold text-slate-800 whitespace-pre-line leading-relaxed">{item.content}</p>

                  {Array.isArray(item.options) && item.options.length > 0 && (
                    <div className="space-y-2 pt-1">
                      {item.options.map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleVotePoll(item.id, opt.id)}
                          className={`w-full text-left p-2.5 rounded-xl border text-xs transition relative overflow-hidden ${
                            opt.selected_by_me ? 'border-indigo-500 bg-indigo-50/60' : 'border-slate-200 hover:border-indigo-300 bg-slate-50/50'
                          }`}
                        >
                          <div
                            className="absolute inset-y-0 left-0 bg-indigo-100/70 transition-all"
                            style={{ width: `${opt.percentage || 0}%` }}
                          ></div>
                          <div className="relative flex items-center justify-between gap-3">
                            <span className="font-semibold text-slate-800">{opt.option_text}</span>
                            <span className="text-[11px] font-bold text-indigo-700">{opt.votes_count} ({opt.percentage}%)</span>
                          </div>
                        </button>
                      ))}
                      <div className="text-[11px] text-slate-400">Total votes: {item.total_votes || 0}</div>
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-100 flex items-center gap-4 text-[11px]">
                    <button
                      type="button"
                      onClick={() => handleToggleLike(item.id)}
                      className={`font-semibold transition ${item.liked_by_me ? 'text-rose-600' : 'text-slate-500 hover:text-indigo-600'}`}
                    >
                      {item.liked_by_me ? '♥ Liked' : '♡ Like'} ({item.likes_count || 0})
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : filteredFeed.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 py-16 px-6 flex flex-col items-center justify-center text-center">
          <svg className="w-14 h-14 text-slate-300 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
          </svg>
          <div className="text-sm font-semibold text-slate-500">{activeMeta.emptyTitle}</div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredFeed.map(item => (
            <div key={item.id} className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={item.author_name} src={item.author_profile_pic} sizeClass="w-9 h-9 text-xs" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-900">{item.author_name}</span>
                      {item.post_type === 'post' && item.announcement_type && (
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
                          {item.announcement_type}
                        </span>
                      )}
                      {item.post_type === 'post' && item.status && item.status !== 'active' && (
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${
                          item.status === 'draft' ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {item.status}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {item.author_role}{item.author_department ? ` · ${item.author_department}` : ''} · {item.created_at ? new Date(item.created_at).toLocaleString() : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 flex-shrink-0">
                  {item.post_type === 'post' && item.can_delete && item.status === 'draft' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus(item.id, 'active')}
                      className="text-[11px] text-indigo-600 hover:underline font-semibold"
                    >
                      Publish
                    </button>
                  )}
                  {item.post_type === 'post' && item.can_delete && (item.status || 'active') === 'active' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus(item.id, 'archived')}
                      className="text-[11px] text-slate-500 hover:text-slate-800 font-semibold"
                    >
                      Archive
                    </button>
                  )}
                  {item.can_delete && (
                    <button type="button" onClick={() => handleDelete(item.id)} className="text-[11px] text-rose-500 hover:text-rose-700 font-semibold">
                      Delete
                    </button>
                  )}
                </div>
              </div>

              {item.post_type === 'praise' && item.praise_recipient_name && (
                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/80 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={item.praise_recipient_name} src={item.praise_recipient_profile_pic} sizeClass="w-8 h-8 text-[11px]" />
                    <div className="text-xs">
                      <span className="text-slate-500">Recognized </span>
                      <span className="font-bold text-slate-900">{item.praise_recipient_name}</span>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-bold flex-shrink-0">
                    {item.praise_badge || 'Team Player'}
                  </span>
                </div>
              )}

              {item.title && (
                <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
              )}
              <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">{item.content}</p>

              {item.post_type === 'poll' && Array.isArray(item.options) && item.options.length > 0 && (
                <div className="space-y-2 pt-1">
                  {item.options.map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleVotePoll(item.id, opt.id)}
                      className={`w-full text-left p-2.5 rounded-xl border text-xs transition relative overflow-hidden ${
                        opt.selected_by_me ? 'border-indigo-500 bg-indigo-50/60' : 'border-slate-200 hover:border-indigo-300 bg-slate-50/50'
                      }`}
                    >
                      <div
                        className="absolute inset-y-0 left-0 bg-indigo-100/70 transition-all"
                        style={{ width: `${opt.percentage || 0}%` }}
                      ></div>
                      <div className="relative flex items-center justify-between gap-3">
                        <span className="font-semibold text-slate-800">{opt.option_text}</span>
                        <span className="text-[11px] font-bold text-indigo-700">{opt.votes_count} ({opt.percentage}%)</span>
                      </div>
                    </button>
                  ))}
                  <div className="text-[11px] text-slate-400">Total votes: {item.total_votes || 0}</div>
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 flex items-center gap-4 text-[11px]">
                <button
                  type="button"
                  onClick={() => handleToggleLike(item.id)}
                  className={`font-semibold transition ${item.liked_by_me ? 'text-rose-600' : 'text-slate-500 hover:text-indigo-600'}`}
                >
                  {item.liked_by_me ? '♥ Liked' : '♡ Like'} ({item.likes_count || 0})
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
