import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';

// 8. HOLIDAYS & NOTIFICATIONS
export default function HolidaysPage({ canManageHolidays, showToast }) {
  const [holidays, setHolidays] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [desc, setDesc] = useState('');
  const [formError, setFormError] = useState('');

  const loadHolidays = useCallback(async () => { try { setHolidays(await api('/holidays/')); } catch {} }, []);
  useEffect(() => { loadHolidays(); }, [loadHolidays]);

  const handleAdd = async (e) => {
    e.preventDefault();
    setFormError('');
    try {
      await api('/holidays/', 'POST', { name, holiday_date: date, description: desc || null, is_optional: false });
      showToast('Holiday added');
      setModalOpen(false);
      setName(''); setDate(''); setDesc('');
      loadHolidays();
    } catch (err) {
      setFormError(err.message);
      showToast(err.message, 'error');
    }
  };

  const handleDelete = async (h) => {
    if (!confirm(`Delete holiday "${h.name}"?`)) return;
    try {
      await api(`/holidays/${h.id}`, 'DELETE');
      showToast('Holiday deleted');
      loadHolidays();
    } catch (err) { showToast(err.message, 'error'); }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm flex items-center justify-between">
        <div><h2 className="text-lg font-bold text-slate-900">Holidays</h2></div>
        {canManageHolidays && <button onClick={() => { setFormError(''); setModalOpen(true); }} className="px-4 py-2 bg-indigo-600 text-white text-xs font-semibold rounded-xl">+ Add Holiday</button>}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {holidays.length === 0 ? (
          <div className="col-span-3 bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-400">No holidays added yet.</div>
        ) : holidays.map(h => (
          <div key={h.id} className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-indigo-600">{h.holiday_date}</span>
              <h4 className="font-bold text-slate-900 mt-1">{h.name}</h4>
              <p className="text-xs text-slate-500 mt-1">{h.description || 'Public holiday'}</p>
            </div>
            {canManageHolidays && (
              <div className="flex justify-end">
                <button type="button" onClick={() => handleDelete(h)} className="text-[11px] font-semibold text-rose-600 hover:underline">Delete</button>
              </div>
            )}
          </div>
        ))}
      </div>
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 mb-4">Add Holiday</h3>
            {formError && <div className="mb-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">{formError}</div>}
            <form onSubmit={handleAdd} className="space-y-3 text-xs">
              <input type="text" placeholder="Holiday Name" required value={name} onChange={e => setName(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" />
              <input type="date" required value={date} onChange={e => setDate(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" />
              <input type="text" placeholder="Description" value={desc} onChange={e => setDesc(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" />
              <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button><button type="submit" className="px-4 py-2 bg-indigo-600 text-white rounded-xl font-semibold">Save</button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

