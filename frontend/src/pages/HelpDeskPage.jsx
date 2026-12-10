import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';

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
  const [submitting, setSubmitting] = useState(false);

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
    setActiveCatPreview(category || (categories[0]?.category || ''));
    setModalOpen(true);
  };

  const handleSelectCategoryIssue = (catName, issName) => {
    setCategory(catName);
    setIssueType(issName);
    setCatPickerOpen(false);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!category) return showToast('Please select a category', 'error');
    setSubmitting(true);
    try {
      await api('/helpdesk/', 'POST', {
        category,
        issue_type: issueType || null,
        priority,
        subject,
        description,
      });
      showToast('Ticket raised');
      setModalOpen(false);
      setCategory('');
      setIssueType('');
      setSubject('');
      setDescription('');
      loadTickets();
    } catch (err) { showToast(err.message, 'error'); } finally { setSubmitting(false); }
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

  const renderMyTicketRows = (rows, emptyMsg) => (
    <table className="w-full text-left text-xs text-slate-700">
      <thead className="bg-slate-50 uppercase text-slate-400 font-semibold border-b border-slate-100">
        <tr><th className="px-5 py-3">Ticket Num</th><th className="px-5 py-3">Category</th><th className="px-5 py-3">Issue</th><th className="px-5 py-3">Title</th><th className="px-5 py-3">Sent To</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Raised On</th><th className="px-5 py-3 text-right">Action</th></tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.length === 0 ? (
          <tr><td colSpan="8" className="text-center py-8 text-slate-400">{emptyMsg}</td></tr>
        ) : rows.map(t => (
          <tr key={t.id}>
            <td className="px-5 py-3 font-mono font-bold text-indigo-600">{t.ticket_code}</td>
            <td className="px-5 py-3">{t.category}</td>
            <td className="px-5 py-3 text-slate-600">{t.issue_type || '—'}</td>
            <td className="px-5 py-3 font-semibold text-slate-900">
              {t.subject}
              {t.resolution_notes && <div className="text-[11px] text-emerald-700 font-normal mt-0.5">Resolution: {t.resolution_notes}</div>}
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
        <button onClick={openRaiseModal} className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs">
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
        <div className="px-6 py-4 border-b border-slate-100 font-bold text-slate-900 text-sm">Open Tickets</div>
        <div className="overflow-x-auto">
          {renderMyTicketRows(myOpenTickets, 'No open tickets.')}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 font-bold text-slate-900 text-sm">Closed Tickets</div>
        <div className="overflow-x-auto">
          {renderMyTicketRows(myClosedTickets, 'No closed tickets.')}
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl my-8">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-base font-bold text-slate-900">Raise a ticket</h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 relative">
                  <label className="font-semibold block mb-1">Category</label>
                  <button
                    type="button"
                    onClick={() => setCatPickerOpen(o => !o)}
                    className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50 hover:bg-white text-left flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <span className={category ? 'text-slate-900 font-semibold truncate' : 'text-slate-400'}>
                      {category ? (issueType ? `${category} › ${issueType}` : category) : 'Select a category'}
                    </span>
                    <span className="text-slate-400">▾</span>
                  </button>

                  {catPickerOpen && (
                    <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-2xl z-50 overflow-hidden">
                      <div className="p-2.5 border-b border-slate-100 bg-slate-50/70">
                        <input
                          type="text"
                          value={catSearch}
                          onChange={e => setCatSearch(e.target.value)}
                          placeholder="Search categories"
                          autoFocus
                          className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 max-h-72">
                        <div className="overflow-y-auto max-h-72 divide-y divide-slate-100">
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
                        <div className="overflow-y-auto max-h-72 bg-slate-50/40 divide-y divide-slate-100">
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
                </div>

                <div>
                  <label className="font-semibold block mb-1">Priority</label>
                  <select value={priority} onChange={e => setPriority(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50">
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>
              </div>

              {previewTeam && (
                <div className="px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-100 text-[11px] text-indigo-900">
                  Sent To: <strong>{previewTeam}</strong> · {previewName}{previewEmail ? ` (${previewEmail})` : ''}
                </div>
              )}

              <div>
                <label className="font-semibold block mb-1">Subject</label>
                <input type="text" required placeholder="Brief summary of your issue" value={subject} onChange={e => setSubject(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" />
              </div>
              <div>
                <label className="font-semibold block mb-1">Description</label>
                <textarea required rows="4" placeholder="Describe the issue or request in detail..." value={description} onChange={e => setDescription(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50"></textarea>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold">{submitting ? 'Submitting...' : 'Raise ticket'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

