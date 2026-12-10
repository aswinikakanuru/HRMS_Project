import React, { useState } from 'react';
import { api } from '../api/client';

export default function LoginPage({ onLoginSuccess, showToast }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetStep, setResetStep] = useState(1);
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [issuedCodeInfo, setIssuedCodeInfo] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  const openForgotModal = () => {
    setResetEmail(email.trim());
    setResetCode('');
    setIssuedCodeInfo(null);
    setNewPassword('');
    setConfirmPassword('');
    setResetStep(1);
    setForgotOpen(true);
  };

  const handleRequestReset = async (e) => {
    if (e) e.preventDefault();
    if (!resetEmail.trim()) return showToast('Enter your account email', 'error');
    setResetLoading(true);
    try {
      const res = await api('/auth/forgot-password', 'POST', { email: resetEmail.trim() });
      setIssuedCodeInfo(res);
      setResetCode(res.reset_code || '');
      setResetStep(2);
      showToast('Password reset code generated', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setResetLoading(false);
    }
  };

  const handleConfirmReset = async (e) => {
    if (e) e.preventDefault();
    if (!resetEmail.trim() || !resetCode.trim()) return showToast('Enter your email and reset code', 'error');
    if (newPassword.length < 6) return showToast('New password must be at least 6 characters', 'error');
    if (newPassword !== confirmPassword) return showToast('Passwords do not match', 'error');
    setResetLoading(true);
    try {
      await api('/auth/reset-password', 'POST', {
        email: resetEmail.trim(),
        reset_code: resetCode.trim(),
        new_password: newPassword,
      });
      setEmail(resetEmail.trim());
      setPassword('');
      setForgotOpen(false);
      showToast('Password reset successfully. Please sign in.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setResetLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!email || !password) return showToast('Enter email and password', 'error');
    setLoading(true);
    try {
      const res = await api('/auth/login-json', 'POST', { email, password });
      sessionStorage.setItem('hrms_token', res.access_token);
      const authUser = await api('/auth/getuser');
      let authEmp = null;
      if (!authUser?.must_change_password) {
        try { authEmp = await api('/employees/me'); } catch {}
      }
      onLoginSuccess(res.access_token, authUser, authEmp);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900">
      <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-slate-200/80 p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-400 to-indigo-600 text-white flex items-center justify-center font-extrabold text-sm shadow-md">HR</div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">HRMS Portal</h2>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="font-semibold text-slate-700 block mb-1.5">Email</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="name@company.com" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="font-semibold text-slate-700">Password</label>
              <button type="button" onClick={openForgotModal} className="font-semibold text-indigo-600 hover:text-indigo-700 transition">
                Forgot password?
              </button>
            </div>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} required placeholder="••••••••" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          </div>
          <button type="submit" disabled={loading} className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm shadow-md shadow-indigo-600/20 transition disabled:opacity-50">
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      </div>

      {forgotOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-slate-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-extrabold text-slate-900">Reset Password</h3>
              <button type="button" onClick={() => setForgotOpen(false)} className="text-slate-400 hover:text-slate-600 text-sm font-bold px-2 py-1">✕</button>
            </div>

            {resetStep === 1 ? (
              <form onSubmit={handleRequestReset} className="space-y-4 text-xs">
                <p className="text-slate-500 leading-relaxed">Enter your registered email address to generate a 6-digit password reset code.</p>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1.5">Account Email</label>
                  <input type="email" value={resetEmail} onChange={e => setResetEmail(e.target.value)} required placeholder="name@company.com" className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button type="button" onClick={() => setForgotOpen(false)} className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 transition">
                    Cancel
                  </button>
                  <button type="submit" disabled={resetLoading} className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition disabled:opacity-50">
                    {resetLoading ? 'Generating...' : 'Send Reset Code'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleConfirmReset} className="space-y-3.5 text-xs">
                {issuedCodeInfo?.reset_code && (
                  <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800">
                    <div className="font-semibold">Reset Code (valid {issuedCodeInfo.expires_in_minutes || 15} mins)</div>
                    <div className="text-lg font-extrabold tracking-widest mt-0.5">{issuedCodeInfo.reset_code}</div>
                  </div>
                )}
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Account Email</label>
                  <input type="email" value={resetEmail} onChange={e => setResetEmail(e.target.value)} required className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Reset Code</label>
                  <input type="text" value={resetCode} onChange={e => setResetCode(e.target.value)} required placeholder="6-digit code" className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono tracking-wider" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">New Password</label>
                  <input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required minLength={6} placeholder="Min 6 characters" className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Confirm New Password</label>
                  <input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required minLength={6} placeholder="Re-enter password" className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                </div>
                <div className="flex items-center justify-between pt-1">
                  <button type="button" onClick={handleRequestReset} disabled={resetLoading} className="text-indigo-600 hover:text-indigo-700 font-semibold">
                    Resend code
                  </button>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setResetStep(1)} className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 transition">
                      Back
                    </button>
                    <button type="submit" disabled={resetLoading} className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold transition disabled:opacity-50">
                      {resetLoading ? 'Saving...' : 'Reset Password'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
