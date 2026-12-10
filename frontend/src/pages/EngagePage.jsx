import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import Avatar from '../components/Avatar';

export default function EngagePage({ user, employee, showToast }) {
  const [subTab, setSubTab] = useState('post'); // post (Announcements) | poll | praise | article
  const [searchQuery, setSearchQuery] = useState('');
  const [feed, setFeed] = useState([]);
  const [orgPeople, setOrgPeople] = useState([]);
  const [composerOpen, setComposerOpen] = useState(false);
  const [content, setContent] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [praiseRecipientId, setPraiseRecipientId] = useState('');
  const [praiseBadge, setPraiseBadge] = useState('Team Player');
  const [posting, setPosting] = useState(false);

  const loadEngage = useCallback(async (typeFilter = subTab) => {
    try {
      const [rows, people] = await Promise.all([
        api(`/engage/feed?post_type=${encodeURIComponent(typeFilter)}`),
        api('/employees/organization/directory').catch(() => []),
      ]);
      if (Array.isArray(rows)) setFeed(rows);
      if (Array.isArray(people)) setOrgPeople(people);
    } catch {}
  }, [subTab]);

  useEffect(() => {
    loadEngage(subTab);
  }, [subTab, loadEngage]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!content.trim()) return showToast('Please enter content', 'error');
    const payload = { post_type: subTab, content: content.trim() };
    if (subTab === 'poll') {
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
      setContent('');
      setPollOptions(['', '']);
      setPraiseRecipientId('');
      setComposerOpen(false);
      showToast(subTab === 'poll' ? 'Poll created' : subTab === 'praise' ? 'Praise sent' : subTab === 'article' ? 'Article published' : 'Post published');
      loadEngage(subTab);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setPosting(false);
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
    { id: 'post', label: 'ANNOUNCEMENTS', heading: 'Announcements', emptyTitle: 'No Announcements yet', btnLabel: '+ New Post' },
    { id: 'poll', label: 'POLLS', heading: 'Polls', emptyTitle: 'No Polls yet', btnLabel: '+ Create Poll' },
    { id: 'praise', label: 'PRAISE', heading: 'Praise', emptyTitle: 'No Praise yet', btnLabel: '+ Send Praise' },
    { id: 'article', label: 'ARTICLES', heading: 'Articles', emptyTitle: 'No Articles yet', btnLabel: '+ Write Article' },
  ];
  const activeMeta = tabs.find(t => t.id === subTab) || tabs[0];
  const filteredFeed = searchQuery.trim()
    ? feed.filter(item =>
        (item.content || '').toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
        (item.author_name || '').toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
        (item.praise_recipient_name || '').toLowerCase().includes(searchQuery.trim().toLowerCase())
      )
    : feed;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/80 px-6 pt-3">
        <div className="flex items-center gap-7 text-xs font-bold tracking-wide overflow-x-auto">
          {tabs.map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => { setSubTab(t.id); setComposerOpen(false); setSearchQuery(''); }}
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
        <h2 className="text-base font-bold text-slate-900">{activeMeta.heading}</h2>
        <button
          type="button"
          onClick={() => setComposerOpen(o => !o)}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm transition"
        >
          {composerOpen ? 'Close' : activeMeta.btnLabel}
        </button>
      </div>

      {composerOpen && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <form onSubmit={handleCreate} className="space-y-3 text-xs">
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
                  : 'Share a post or announcement...'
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

            <div className="flex justify-end">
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

      {filteredFeed.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 py-16 px-6 flex flex-col items-center justify-center text-center">
          <svg className="w-12 h-12 text-slate-300 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.4" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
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
                    <div className="text-xs font-bold text-slate-900">{item.author_name}</div>
                    <div className="text-[11px] text-slate-400">
                      {item.author_role}{item.author_department ? ` · ${item.author_department}` : ''} · {item.created_at ? new Date(item.created_at).toLocaleString() : ''}
                    </div>
                  </div>
                </div>
                {item.can_delete && (
                  <button type="button" onClick={() => handleDelete(item.id)} className="text-[11px] text-rose-500 hover:text-rose-700 font-semibold">
                    Delete
                  </button>
                )}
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
