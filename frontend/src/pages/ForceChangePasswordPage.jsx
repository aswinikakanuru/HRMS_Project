import React, { useState } from 'react';
import { api } from '../api/client';

export default function ForceChangePasswordPage({ user, token, onPasswordChanged, onLogout, showToast }) {
  const [otpPassword, setOtpPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (newPassword.length < 6) return showToast('New password must be at least 6 characters', 'error');
    if (newPassword !== confirmPassword) return showToast('New passwords do not match', 'error');
    if (newPassword === otpPassword) return showToast('Choose a private password different from your one-time password', 'error');
    setSaving(true);
    try {
      await api('/auth/change-password', 'POST', {
        current_password: otpPassword,
        new_password: newPassword,
      });
      const updatedUser = await api('/auth/getuser');
      let authEmp = null;
      try { authEmp = await api('/employees/me'); } catch {}
      showToast('Private password set! Entering HRMS Portal...');
      onPasswordChanged(token, updatedUser, authEmp);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200/80 p-8">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-400 to-indigo-600 text-white flex items-center justify-center font-extrabold text-sm shadow-md">OTP</div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 tracking-tight">Set Your Private Password</h2>
            <p className="text-[11px] text-slate-500">{user?.email}</p>
          </div>
        </div>
        <div className="mb-5 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
          Your account was created by Admin with a one-time password. Because passwords are private, you must set your own password before accessing the HRMS Portal.
        </div>
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="font-semibold text-slate-700 block mb-1.5">One-Time Password (from Admin)</label>
            <input type="password" required value={otpPassword} onChange={e => setOtpPassword(e.target.value)} placeholder="Enter one-time password" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1.5">New Private Password</label>
            <input type="password" required minLength="6" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="Min 6 characters" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1.5">Confirm New Password</label>
            <input type="password" required minLength="6" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Re-enter new password" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          </div>
          <div className="flex items-center gap-2 pt-1">
            <button type="button" onClick={onLogout} className="px-4 py-3 rounded-xl border border-slate-200 text-slate-600 font-semibold text-xs hover:bg-slate-50">
              Sign Out
            </button>
            <button type="submit" disabled={saving} className="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm shadow-md shadow-indigo-600/20 transition disabled:opacity-50">
              {saving ? 'Saving...' : 'Save Private Password & Continue'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
