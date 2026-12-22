import React, { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE, api } from '../api/client';

export default function HelpDeskPage({ user, employee, showToast }) {
  const [myTickets, setMyTickets] = useState([]);
  const [allTickets, setAllTickets] = useState([]);
  const [categories, setCategories] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [catPickerOpen, setCatPickerOpen] = useState(false);
  const [catSearch, setCatSearch] = useState('');
  const [activeCatPreview, setActiveCatPreview] = useState('');
  const [category, setCategory] = useState('');
  const [issueType, setIssueType] = useState('');
  const [priority, setPriority] = useState('Medium');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [attachmentFile, setAttachmentFile] = useState(null);
  const [formErrors, setFormErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef(null);

  const deptLower = (employee?.department_name || '').trim().toLowerCase();
  const desigLower = (employee?.designation_title || '').trim().toLowerCase();
  const isITStaff = (
    deptLower === 'it' ||
    deptLower === 'it & systems' ||
    deptLower === 'it and systems' ||
    deptLower.startsWith('it ') ||
    desigLower.startsWith('it ')
  );
  const isCoreSupport = user && (['Admin', 'HR', 'Leadership'].includes(user.role) || isITStaff);
  const isSupportStaff = user && (isCoreSupport || user.role === 'Manager');

  const loadTickets = useCallback(async () => {
    try {
      const [mine, cats] = await Promise.all([
        api('/helpdesk/my-tickets'),
        api('/helpdesk/categories').catch(() => []),
      ]);
      setMyTickets(mine);
      if (Array.isArray(cats) && cats.length > 0) {
        setCategories(cats);
      }
      if (isSupportStaff) {
        const params = [];
        if (statusFilter) params.push(`status=${encodeURIComponent(statusFilter)}`);
        if (categoryFilter) params.push(`category=${encodeURIComponent(categoryFilter)}`);
        const url = params.length > 0 ? `/helpdesk/all?${params.join('&')}` : '/helpdesk/all';
        setAllTickets(await api(url));
      }
    } catch {}
  }, [isSupportStaff, statusFilter, categoryFilter]);

  useEffect(() => { loadTickets(); }, [loadTickets]);

  const selectedCatObj = categories.find(c => c.category === category) || null;
  const issueOptions = selectedCatObj?.issues || [];
  const selectedIssueObj = issueOptions.find(i => i.name === issueType) || issueOptions[0] || null;
  const previewTeam = selectedIssueObj?.team || selectedCatObj?.default_team || '';
  const previewName = selectedIssueObj?.assigned_to_name || selectedCatObj?.assigned_to_name || '';
  const previewEmail = selectedIssueObj?.assigned_to_email || selectedCatObj?.assigned_to_email || '';

  const filteredPickerCategories = categories.filter(c => {
    const term = catSearch.trim().toLowerCase();
    if (!term) return true;
    return (
      c.category.toLowerCase().includes(term) ||
      (c.description || '').toLowerCase().includes(term) ||
      (c.issues || []).some(i => i.name.toLowerCase().includes(term))
    );
  });

  const activeCategoryEntry =
    categories.find(c => c.category === (activeCatPreview || category)) ||
    filteredPickerCategories[0] ||
    null;

  const openRaiseModal = () => {
    setCatSearch('');
    setCatPickerOpen(false);
    setFormErrors({});
    setActiveCatPreview(category || (categories[0]?.category || ''));
    setModalOpen(true);
  };

  const closeRaiseModal = () => {
    setModalOpen(false);
    setCatPickerOpen(false);
    setFormErrors({});
  };

  const handleSelectCategoryIssue = (catName, issName) => {
    setCategory(catName);
    setIssueType(issName);
    setCatPickerOpen(false);
    setFormErrors(prev => ({ ...prev, category: '' }));
  };

  const handleFilePicked = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('Attachment size must be 10 MB or less', 'error');
      e.target.value = '';
      return;
    }
    setAttachmentFile(file);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    if (!category) nextErrors.category = 'Please select a category';
    if (!subject.trim()) nextErrors.subject = 'Ticket title is required';
    if (!description.trim()) nextErrors.description = 'Please enter a short description';
    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      let uploadedMeta = { attachment_url: null, attachment_filename: null };
      if (attachmentFile) {
        const fd = new FormData();
        fd.append('file', attachmentFile);
        uploadedMeta = await api('/helpdesk/upload-attachment', 'POST', fd);
      }

      await api('/helpdesk/', 'POST', {
        category,
        issue_type: issueType || null,
        priority,
        subject: subject.trim(),
        description: description.trim(),
        attachment_url: uploadedMeta.attachment_url || null,
        attachment_filename: uploadedMeta.attachment_filename || null,
      });
      showToast('Ticket raised');
      closeRaiseModal();
      setCategory('');
      setIssueType('');
      setPriority('Medium');
      setSubject('');
      setDescription('');
      setAttachmentFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      loadTickets();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusUpdate = async (ticketId, newStatus) => {
    const notes = newStatus === 'resolved' || newStatus === 'closed'
      ? (prompt('Resolution notes (optional):', '') ?? '')
      : undefined;
    try {
      await api(`/helpdesk/${ticketId}`, 'PATCH', {
        status: newStatus,
        ...(notes !== undefined ? { resolution_notes: notes || null } : {}),
      });
      showToast(`Ticket marked ${newStatus.replace('_', ' ')}`);
      loadTickets();
    } catch (err) { showToast(err.message, 'error'); }
  };

  const ticketBadge = (st) => {
    if (st === 'open') return 'bg-amber-50 text-amber-700 ring-1 ring-amber-200';
    if (st === 'in_progress') return 'bg-sky-50 text-sky-700 ring-1 ring-sky-200';
    if (st === 'resolved') return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200';
    return 'bg-slate-100 text-slate-600 ring-1 ring-slate-200';
  };

  const priorityBadge = (p) => {
    if (p === 'Urgent') return 'bg-rose-50 text-rose-700';
    if (p === 'High') return 'bg-orange-50 text-orange-700';
    if (p === 'Medium') return 'bg-indigo-50 text-indigo-700';
    return 'bg-slate-100 text-slate-600';
  };

  const showQueue = allTickets.length > 0;
  const countSource = showQueue ? allTickets : myTickets;
  const openCount = countSource.filter(t => t.status === 'open').length;
  const progCount = countSource.filter(t => t.status === 'in_progress').length;
  const resCount = countSource.filter(t => t.status === 'resolved').length;
  const closedCount = countSource.filter(t => t.status === 'closed').length;

  const myOpenTickets = myTickets.filter(t => t.status === 'open' || t.status === 'in_progress');
  const myClosedTickets = myTickets.filter(t => t.status === 'resolved' || t.status === 'closed');

  const renderAttachmentChip = (t) => {
    if (!t.attachment_url) return null;
    const href = t.attachment_url.startsWith('http') ? t.attachment_url : `${API_BASE}${t.attachment_url}`;
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-indigo-50 text-[11px] font-medium text-indigo-700 transition"
      >
        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
        </svg>
        <span className="truncate max-w-[180px]">{t.attachment_filename || 'Attachment'}</span>
      </a>
    );
  };

  const renderMyTicketRows = (rows, emptyMsg) => (
    <table className="w-full text-left text-xs text-slate-700">
      <thead className="bg-slate-50 uppercase text-slate-400 font-semibold border-b border-slate-100">
        <tr>
          <th className="px-5 py-3">Ticket Num</th>
          <th className="px-5 py-3">Title</th>
          <th className="px-5 py-3">Category</th>
          <th className="px-5 py-3">Sent To</th>
          <th className="px-5 py-3">Status</th>
          <th className="px-5 py-3">Raised On</th>
          <th className="px-5 py-3 text-right">Action</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.length === 0 ? (
          <tr><td colSpan="7" className="text-center py-8 text-slate-400">{emptyMsg}</td></tr>
        ) : rows.map(t => (
          <tr key={t.id} className="hover:bg-slate-50/60">
            <td className="px-5 py-3 font-mono font-bold text-indigo-600">{t.ticket_code}</td>
            <td className="px-5 py-3 font-semibold text-slate-900">
              <div>{t.subject}</div>
              {renderAttachmentChip(t)}
              {t.resolution_notes && <div className="text-[11px] text-emerald-700 font-normal mt-0.5">Resolution: {t.resolution_notes}</div>}
            </td>
            <td className="px-5 py-3">
              <div className="font-medium text-slate-800">{t.category}</div>
              {t.issue_type && <div className="text-[11px] text-slate-400 mt-0.5">{t.issue_type}</div>}
            </td>
            <td className="px-5 py-3">
              <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
                {t.assigned_team || 'Support'}{t.assigned_to_name ? ` · ${t.assigned_to_name}` : ''}
              </span>
            </td>
            <td className="px-5 py-3"><span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${ticketBadge(t.status)}`}>{t.status.replace('_', ' ')}</span></td>
            <td className="px-5 py-3 text-slate-500">{t.created_at ? new Date(t.created_at).toLocaleDateString() : '—'}</td>
            <td className="px-5 py-3 text-right">
              {t.status !== 'closed' ? (
                <button onClick={() => handleStatusUpdate(t.id, 'closed')} className="text-slate-600 hover:underline font-semibold">Close</button>
              ) : (
                <button onClick={() => handleStatusUpdate(t.id, 'open')} className="text-indigo-600 hover:underline font-semibold">Reopen</button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Help Desk</h2>
        </div>
        <button onClick={openRaiseModal} className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm">
          + Raise Ticket
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm"><div className="text-xs font-semibold text-slate-400">Open</div><div className="text-2xl font-extrabold text-amber-600 mt-1">{openCount}</div></div>
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm"><div className="text-xs font-semibold text-slate-400">In Progress</div><div className="text-2xl font-extrabold text-sky-600 mt-1">{progCount}</div></div>
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm"><div className="text-xs font-semibold text-slate-400">Resolved</div><div className="text-2xl font-extrabold text-emerald-600 mt-1">{resCount}</div></div>
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm"><div className="text-xs font-semibold text-slate-400">Closed</div><div className="text-2xl font-extrabold text-slate-600 mt-1">{closedCount}</div></div>
      </div>

      {showQueue && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="font-bold text-slate-900 text-sm">Support Ticket Queue</h3>
            <div className="flex flex-wrap gap-2">
              <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50">
                <option value="">All Categories</option>
                {categories.map(c => <option key={c.category} value={c.category}>{c.category}</option>)}
              </select>
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50">
                <option value="">All Statuses</option>
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </select>
            </div>
          </div>
          <div className="divide-y divide-slate-100">
            {allTickets.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">No tickets in queue.</div>
            ) : allTickets.map(t => (
              <div key={t.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-indigo-600">{t.ticket_code}</span>
                    <span className="font-bold text-slate-900 text-sm">{t.subject}</span>
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${priorityBadge(t.priority)}`}>{t.priority}</span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${ticketBadge(t.status)}`}>{t.status.replace('_', ' ')}</span>
                  </div>
                  <div className="text-slate-600">
                    {t.category}{t.issue_type ? ` · ${t.issue_type}` : ''} · Raised by <strong>{t.employee_name}</strong> ({t.employee_code || t.employee_email})
                    {t.assigned_team && <> · Sent To: <strong>{t.assigned_team}</strong>{t.assigned_to_name ? ` (${t.assigned_to_name})` : ''}</>}
                  </div>
                  <div className="text-slate-500">{t.description}</div>
                  {renderAttachmentChip(t)}
                  {t.resolution_notes && <div className="text-emerald-700 font-medium">Resolution: {t.resolution_notes}</div>}
                </div>
                <div className="flex flex-wrap gap-2 flex-shrink-0">
                  {t.status === 'open' && (
                    <button onClick={() => handleStatusUpdate(t.id, 'in_progress')} className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold">Start Progress</button>
                  )}
                  {(t.status === 'open' || t.status === 'in_progress') && (
                    <button onClick={() => handleStatusUpdate(t.id, 'resolved')} className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold">Resolve</button>
                  )}
                  {t.status !== 'closed' && (
                    <button onClick={() => handleStatusUpdate(t.id, 'closed')} className="px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-800 text-white font-semibold">Close</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <div className="font-bold text-slate-900 text-sm">Open Tickets</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Tickets currently waiting for support action</div>
        </div>
        <div className="overflow-x-auto">
          {renderMyTicketRows(myOpenTickets, 'No open tickets.')}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <div className="font-bold text-slate-900 text-sm">Closed Tickets</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Resolved and closed support requests</div>
        </div>
        <div className="overflow-x-auto">
          {renderMyTicketRows(myClosedTickets, 'No closed tickets.')}
        </div>
      </div>

      {/* Keka-Inspired Right Slide-Over Drawer for Raising a Ticket */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
          <div className="flex-1" onClick={closeRaiseModal} />
          <div className="w-full max-w-2xl bg-white h-full shadow-2xl flex flex-col border-l border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Raise a ticket</h3>
              <button
                type="button"
                onClick={closeRaiseModal}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreate} noValidate className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-xs">
                {/* Category Selector */}
                <div className="relative">
                  <label className="font-semibold text-slate-700 block mb-1.5">Category</label>
                  <button
                    type="button"
                    onClick={() => setCatPickerOpen(o => !o)}
                    className={`w-full sm:w-96 px-3.5 py-2.5 border rounded-lg bg-white text-left flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                      formErrors.category ? 'border-rose-400' : 'border-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <span className={category ? 'text-slate-900 font-medium truncate' : 'text-slate-400'}>
                      {category ? (issueType ? `${category} › ${issueType}` : category) : 'Select a category'}
                    </span>
                    <span className="text-slate-400">▾</span>
                  </button>
                  {formErrors.category && (
                    <p className="text-[11px] text-rose-600 font-medium mt-1">{formErrors.category}</p>
                  )}

                  {catPickerOpen && (
                    <div className="mt-2 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden">
                      <div className="p-2.5 border-b border-slate-100 bg-slate-50/70">
                        <input
                          type="text"
                          value={catSearch}
                          onChange={e => setCatSearch(e.target.value)}
                          placeholder="Search categories or issues..."
                          autoFocus
                          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 max-h-64">
                        <div className="overflow-y-auto max-h-64 divide-y divide-slate-100">
                          {filteredPickerCategories.length === 0 ? (
                            <div className="p-4 text-center text-slate-400">No matching categories.</div>
                          ) : filteredPickerCategories.map(c => {
                            const isActive = activeCategoryEntry?.category === c.category;
                            return (
                              <button
                                key={c.category}
                                type="button"
                                onMouseEnter={() => setActiveCatPreview(c.category)}
                                onClick={() => setActiveCatPreview(c.category)}
                                className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition ${isActive ? 'bg-indigo-50/80' : 'hover:bg-slate-50'}`}
                              >
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-900 truncate">{c.category}</div>
                                  <div className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">{c.description}</div>
                                </div>
                                <span className="text-slate-400 font-bold flex-shrink-0">›</span>
                              </button>
                            );
                          })}
                        </div>
                        <div className="overflow-y-auto max-h-64 bg-slate-50/40 divide-y divide-slate-100">
                          {activeCategoryEntry ? activeCategoryEntry.issues.map(iss => {
                            const isSelected = category === activeCategoryEntry.category && issueType === iss.name;
                            return (
                              <button
                                key={iss.name}
                                type="button"
                                onClick={() => handleSelectCategoryIssue(activeCategoryEntry.category, iss.name)}
                                className={`w-full px-3.5 py-2.5 text-left transition ${isSelected ? 'bg-indigo-600 text-white' : 'hover:bg-indigo-50 text-slate-800'}`}
                              >
                                <div className="font-semibold">{iss.name}</div>
                                <div className={`text-[10px] mt-0.5 ${isSelected ? 'text-indigo-100' : 'text-slate-500'}`}>
                                  Sent To: {iss.team} · {iss.assigned_to_name}
                                </div>
                              </button>
                            );
                          }) : (
                            <div className="p-4 text-center text-slate-400">Select a category</div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {previewTeam && (
                    <div className="mt-2 px-3 py-2 rounded-lg bg-indigo-50/70 border border-indigo-100 text-[11px] text-indigo-900 inline-block">
                      Sent To: <strong>{previewTeam}</strong> · {previewName}{previewEmail ? ` (${previewEmail})` : ''}
                    </div>
                  )}
                </div>

                {/* Title (Single-Line Subject) */}
                <div>
                  <label className="font-semibold text-slate-700 block mb-1.5">Title</label>
                  <input
                    type="text"
                    placeholder="Subject of the issue in a line"
                    value={subject}
                    onChange={e => {
                      setSubject(e.target.value);
                      if (e.target.value.trim()) setFormErrors(prev => ({ ...prev, subject: '' }));
                    }}
                    onBlur={() => {
                      if (!subject.trim()) setFormErrors(prev => ({ ...prev, subject: 'Ticket title is required' }));
                    }}
                    className={`w-full px-3.5 py-2.5 border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                      formErrors.subject ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  />
                  {formErrors.subject && (
                    <p className="text-[11px] text-rose-600 font-medium mt-1">{formErrors.subject}</p>
                  )}
                </div>

                {/* Priority */}
                <div>
                  <label className="font-semibold text-slate-700 block mb-1.5">Priority</label>
                  <div className="flex flex-wrap gap-2">
                    {['Low', 'Medium', 'High', 'Urgent'].map(p => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPriority(p)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${
                          priority === p
                            ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Plain Description Box (No Rich-Text Formatting Toolbar) */}
                <div>
                  <label className="font-semibold text-slate-700 block mb-1.5">Description</label>
                  <textarea
                    rows="6"
                    placeholder="Describe the issue or request clearly..."
                    value={description}
                    onChange={e => {
                      setDescription(e.target.value);
                      if (e.target.value.trim()) setFormErrors(prev => ({ ...prev, description: '' }));
                    }}
                    className={`w-full px-3.5 py-2.5 border rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y ${
                      formErrors.description ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  />
                  {formErrors.description && (
                    <p className="text-[11px] text-rose-600 font-medium mt-1">{formErrors.description}</p>
                  )}
                </div>

                {/* Attach File */}
                <div className="pt-1">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.log,.csv,.doc,.docx,.xlsx"
                    onChange={handleFilePicked}
                    className="hidden"
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 text-indigo-600 hover:text-indigo-700 font-semibold text-xs hover:underline"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
                      </svg>
                      <span>Attach File</span>
                    </button>
                    <span className="text-[11px] text-slate-400">Optional · Screenshot, PDF, Log, Doc (max 10 MB)</span>
                  </div>

                  {attachmentFile && (
                    <div className="mt-2.5 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-700">
                      <span className="font-medium truncate max-w-[260px]">{attachmentFile.name}</span>
                      <span className="text-[10px] text-slate-400">({Math.max(1, Math.round(attachmentFile.size / 1024))} KB)</span>
                      <button
                        type="button"
                        onClick={() => {
                          setAttachmentFile(null);
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        className="text-slate-400 hover:text-rose-600 font-bold ml-1"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/60 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={closeRaiseModal}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm inline-flex items-center gap-1.5"
                >
                  <span>{submitting ? 'Submitting...' : 'Raise ticket'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
