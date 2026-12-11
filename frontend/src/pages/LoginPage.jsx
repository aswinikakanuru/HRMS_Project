import React, { useState } from 'react';
import { api } from '../api/client';

export default function LoginPage({ onLoginSuccess, showToast }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({ email: '', password: '', form: '' });

  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetStep, setResetStep] = useState(1);
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [issuedCodeInfo, setIssuedCodeInfo] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [resetErrors, setResetErrors] = useState({});

  const openForgotModal = () => {
    setResetEmail(email.trim());
    setResetCode('');
    setIssuedCodeInfo(null);
    setNewPassword('');
    setConfirmPassword('');
    setResetStep(1);
    setResetErrors({});
    setForgotOpen(true);
  };

  const handleRequestReset = async (e) => {
    if (e) e.preventDefault();
    const clean = resetEmail.trim();
    if (!clean) {
      setResetErrors({ resetEmail: 'Please fill the details' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setResetErrors({ resetEmail: 'Invalid email' });
      return;
    }
    setResetErrors({});
    setResetLoading(true);
    try {
      const res = await api('/auth/forgot-password', 'POST', { email: clean });
      setIssuedCodeInfo(res);
      setResetCode(res.reset_code || '');
      setResetStep(2);
      showToast('Password reset code generated', 'success');
    } catch (err) {
      setResetErrors({ resetEmail: err.message || 'Invalid email' });
    } finally {
      setResetLoading(false);
    }
  };

  const handleConfirmReset = async (e) => {
    if (e) e.preventDefault();
    const errs = {};
    if (!resetEmail.trim()) errs.resetEmail = 'Please fill the details';
    if (!resetCode.trim()) errs.resetCode = 'Please fill the details';
    if (!newPassword) errs.newPassword = 'Please fill the details';
    else if (newPassword.length < 6) errs.newPassword = 'Minimum 6 characters required';
    if (!confirmPassword) errs.confirmPassword = 'Please fill the details';
    else if (newPassword && newPassword !== confirmPassword) errs.confirmPassword = 'Passwords do not match';
    if (Object.keys(errs).length > 0) {
      setResetErrors(errs);
      return;
    }
    setResetErrors({});
    setResetLoading(true);
    try {
      await api('/auth/reset-password', 'POST', {
        email: resetEmail.trim(),
        reset_code: resetCode.trim(),
        new_password: newPassword,
      });
      setEmail(resetEmail.trim());
      setPassword('');
      setFieldErrors({ email: '', password: '', form: '' });
      setForgotOpen(false);
      showToast('Password reset successfully. Please sign in.', 'success');
    } catch (err) {
      setResetErrors({ form: err.message });
    } finally {
      setResetLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    const cleanEmail = email.trim();
    const nextErrors = { email: '', password: '', form: '' };

    if (!cleanEmail) {
      nextErrors.email = 'Please fill the details';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      nextErrors.email = 'Invalid email';
    }

    if (!password) {
      nextErrors.password = 'Please fill the details';
    }

    if (nextErrors.email || nextErrors.password) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({ email: '', password: '', form: '' });
    setLoading(true);
    try {
      const res = await api('/auth/login-json', 'POST', { email: cleanEmail, password });
      sessionStorage.setItem('hrms_token', res.access_token);
      const authUser = await api('/auth/getuser');
      let authEmp = null;
      if (!authUser?.must_change_password) {
        try { authEmp = await api('/employees/me'); } catch {}
      }
      onLoginSuccess(res.access_token, authUser, authEmp);
    } catch (err) {
      const msg = err?.message || 'Invalid email or password';
      const lower = msg.toLowerCase();
      if (lower.includes('email') || lower.includes('mail')) {
        setFieldErrors({ email: msg, password: '', form: '' });
      } else if (lower.includes('password')) {
        setFieldErrors({ email: '', password: msg, form: '' });
      } else {
        setFieldErrors({ email: '', password: '', form: msg });
      }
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

        <form onSubmit={handleSubmit} noValidate className="space-y-4 text-xs">
          {fieldErrors.form && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
              {fieldErrors.form}
            </div>
          )}

          <div>
            <label className="font-semibold text-slate-700 block mb-1.5">Email</label>
            <input
              type="email"
              value={email}
              onChange={e => {
                setEmail(e.target.value);
                if (fieldErrors.email || fieldErrors.form) setFieldErrors(prev => ({ ...prev, email: '', form: '' }));
              }}
              placeholder="name@company.com"
              className={`w-full px-3.5 py-2.5 rounded-xl border bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 ${
                fieldErrors.email
                  ? 'border-rose-500 bg-rose-50/40 focus:ring-rose-500'
                  : 'border-slate-200 focus:ring-indigo-500'
              }`}
            />
            {fieldErrors.email && (
              <p className="mt-1.5 text-[11px] font-semibold text-rose-600">{fieldErrors.email}</p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="font-semibold text-slate-700">Password</label>
              <button type="button" onClick={openForgotModal} className="font-semibold text-indigo-600 hover:text-indigo-700 transition">
                Forgot password?
              </button>
            </div>
            <input
              type="password"
              value={password}
              onChange={e => {
                setPassword(e.target.value);
                if (fieldErrors.password || fieldErrors.form) setFieldErrors(prev => ({ ...prev, password: '', form: '' }));
              }}
              placeholder="••••••••"
              className={`w-full px-3.5 py-2.5 rounded-xl border bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 ${
                fieldErrors.password
                  ? 'border-rose-500 bg-rose-50/40 focus:ring-rose-500'
                  : 'border-slate-200 focus:ring-indigo-500'
              }`}
            />
            {fieldErrors.password && (
              <p className="mt-1.5 text-[11px] font-semibold text-rose-600">{fieldErrors.password}</p>
            )}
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
              <form onSubmit={handleRequestReset} noValidate className="space-y-4 text-xs">
                <p className="text-slate-500 leading-relaxed">Enter your registered email address to generate a 6-digit password reset code.</p>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1.5">Account Email</label>
                  <input
                    type="email"
                    value={resetEmail}
                    onChange={e => {
                      setResetEmail(e.target.value);
                      if (resetErrors.resetEmail) setResetErrors(prev => ({ ...prev, resetEmail: '' }));
                    }}
                    placeholder="name@company.com"
                    className={`w-full px-3.5 py-2.5 rounded-xl border bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 ${
                      resetErrors.resetEmail ? 'border-rose-500 focus:ring-rose-500' : 'border-slate-200 focus:ring-indigo-500'
                    }`}
                  />
                  {resetErrors.resetEmail && <p className="mt-1 text-[11px] font-semibold text-rose-600">{resetErrors.resetEmail}</p>}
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
              <form onSubmit={handleConfirmReset} noValidate className="space-y-3.5 text-xs">
                {resetErrors.form && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                    {resetErrors.form}
                  </div>
                )}
                {issuedCodeInfo?.reset_code && (
                  <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800">
                    <div className="font-semibold">Reset Code (valid {issuedCodeInfo.expires_in_minutes || 15} mins)</div>
                    <div className="text-lg font-extrabold tracking-widest mt-0.5">{issuedCodeInfo.reset_code}</div>
                  </div>
                )}
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Account Email</label>
                  <input
                    type="email"
                    value={resetEmail}
                    onChange={e => {
                      setResetEmail(e.target.value);
                      if (resetErrors.resetEmail) setResetErrors(prev => ({ ...prev, resetEmail: '' }));
                    }}
                    className={`w-full px-3.5 py-2.5 rounded-xl border bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 ${
                      resetErrors.resetEmail ? 'border-rose-500 focus:ring-rose-500' : 'border-slate-200 focus:ring-indigo-500'
                    }`}
                  />
                  {resetErrors.resetEmail && <p className="mt-1 text-[11px] font-semibold text-rose-600">{resetErrors.resetEmail}</p>}
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Reset Code</label>
                  <input
                    type="text"
                    value={resetCode}
                    onChange={e => {
                      setResetCode(e.target.value);
                      if (resetErrors.resetCode) setResetErrors(prev => ({ ...prev, resetCode: '' }));
                    }}
                    placeholder="6-digit code"
                    className={`w-full px-3.5 py-2.5 rounded-xl border bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 font-mono tracking-wider ${
                      resetErrors.resetCode ? 'border-rose-500 focus:ring-rose-500' : 'border-slate-200 focus:ring-indigo-500'
                    }`}
                  />
                  {resetErrors.resetCode && <p className="mt-1 text-[11px] font-semibold text-rose-600">{resetErrors.resetCode}</p>}
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">New Password</label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={e => {
                      setNewPassword(e.target.value);
                      if (resetErrors.newPassword) setResetErrors(prev => ({ ...prev, newPassword: '' }));
                    }}
                    placeholder="Min 6 characters"
                    className={`w-full px-3.5 py-2.5 rounded-xl border bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 ${
                      resetErrors.newPassword ? 'border-rose-500 focus:ring-rose-500' : 'border-slate-200 focus:ring-indigo-500'
                    }`}
                  />
                  {resetErrors.newPassword && <p className="mt-1 text-[11px] font-semibold text-rose-600">{resetErrors.newPassword}</p>}
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Confirm New Password</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={e => {
                      setConfirmPassword(e.target.value);
                      if (resetErrors.confirmPassword) setResetErrors(prev => ({ ...prev, confirmPassword: '' }));
                    }}
                    placeholder="Re-enter password"
                    className={`w-full px-3.5 py-2.5 rounded-xl border bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 ${
                      resetErrors.confirmPassword ? 'border-rose-500 focus:ring-rose-500' : 'border-slate-200 focus:ring-indigo-500'
                    }`}
                  />
                  {resetErrors.confirmPassword && <p className="mt-1 text-[11px] font-semibold text-rose-600">{resetErrors.confirmPassword}</p>}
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
