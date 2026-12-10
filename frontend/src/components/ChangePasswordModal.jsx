import React, { useState } from 'react';
import { api } from '../api/client';

export default function ChangePasswordModal({ onClose, showToast }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (newPassword.length < 6) return showToast('New password must be at least 6 characters', 'error');
    if (newPassword !== confirmPassword) return showToast('New passwords do not match', 'error');
    setSaving(true);
    try {
      await api('/auth/change-password', 'POST', {
        current_password: currentPassword,
        new_password: newPassword,
      });
      showToast('Private password updated successfully');
      onClose();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-slate-900">Change Private Password</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">✕</button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Current Password</label>
            <input type="password" required value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" />
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1">New Private Password</label>
            <input type="password" required minLength="6" value={newPassword} onChange={e => setNewPassword(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" />
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Confirm New Password</label>
            <input type="password" required minLength="6" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold">
              {saving ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
