import React, { useCallback, useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { api } from './api/client';
import PortalLayout from './layouts/PortalLayout';
import LoginPage from './pages/LoginPage';
import ForceChangePasswordPage from './pages/ForceChangePasswordPage';
import DashboardPage from './pages/DashboardPage';
import AttendancePage from './pages/AttendancePage';
import LeavesPage from './pages/LeavesPage';
import WFHPage from './pages/WFHPage';
import TeamPage from './pages/TeamPage';
import HelpDeskPage from './pages/HelpDeskPage';
import HolidaysPage from './pages/HolidaysPage';
import OrganizationPage from './pages/OrganizationPage';
import EngagePage from './pages/EngagePage';
import InboxPage from './pages/InboxPage';
import PerformancePage from './pages/PerformancePage';
import FinancesPage from './pages/FinancesPage';

function ToastBanner({ toast }) {
  if (!toast) return null;
  return (
    <div
      className={`fixed bottom-5 right-5 z-[100] px-4 py-3 rounded-xl shadow-xl text-white text-xs font-semibold flex items-center gap-2 ${
        toast.type === 'error' ? 'bg-rose-600' : toast.type === 'info' ? 'bg-slate-800' : 'bg-emerald-600'
      }`}
    >
      <span>{toast.message}</span>
    </div>
  );
}

export default function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem('hrms_token') || '');
  const [user, setUser] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem('hrms_user')) || null; } catch { return null; }
  });
  const [employee, setEmployee] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem('hrms_employee')) || null; } catch { return null; }
  });

  const [toast, setToast] = useState(null);
  const [unreadNotifsCount, setUnreadNotifsCount] = useState(0);
  const [displayMode, setDisplayMode] = useState(() => localStorage.getItem('hrms_display_mode') || 'light');
  const [themeColor, setThemeColor] = useState(() => localStorage.getItem('hrms_theme_color') || 'indigo');

  useEffect(() => {
    document.body.classList.toggle('hrms-dark', displayMode === 'dark');
    localStorage.setItem('hrms_display_mode', displayMode);
  }, [displayMode]);

  useEffect(() => {
    const palettes = {
      indigo: {
        sidebar: 'linear-gradient(180deg, #0f172a 0%, #1e1b4b 100%)',
        hero: 'linear-gradient(120deg, #1d4ed8 0%, #4338ca 55%, #6d28d9 100%)',
      },
      violet: {
        sidebar: 'linear-gradient(180deg, #1e1b4b 0%, #3b0764 100%)',
        hero: 'linear-gradient(120deg, #6d28d9 0%, #7c3aed 55%, #a21caf 100%)',
      },
      teal: {
        sidebar: 'linear-gradient(180deg, #042f2e 0%, #0f172a 100%)',
        hero: 'linear-gradient(120deg, #0f766e 0%, #0d9488 55%, #0284c7 100%)',
      },
      blue: {
        sidebar: 'linear-gradient(180deg, #0c192c 0%, #172554 100%)',
        hero: 'linear-gradient(120deg, #1e40af 0%, #2563eb 55%, #0284c7 100%)',
      },
    };
    const pal = palettes[themeColor] || palettes.indigo;
    document.documentElement.style.setProperty('--hrms-sidebar-bg', pal.sidebar);
    document.documentElement.style.setProperty('--hrms-hero-bg', pal.hero);
    localStorage.setItem('hrms_theme_color', themeColor);
  }, [themeColor]);

  const handleEmployeeUpdate = (updatedEmp) => {
    setEmployee(updatedEmp);
    sessionStorage.setItem('hrms_employee', JSON.stringify(updatedEmp));
  };

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3800);
  };

  const handleLoginSuccess = (authToken, authUser, authEmp) => {
    setToken(authToken);
    setUser(authUser);
    setEmployee(authEmp);
    sessionStorage.setItem('hrms_token', authToken);
    sessionStorage.setItem('hrms_user', JSON.stringify(authUser));
    sessionStorage.setItem('hrms_employee', JSON.stringify(authEmp));
    if (authUser?.must_change_password) {
      showToast('Please change your one-time password to continue', 'info');
    } else {
      showToast(`Welcome back, ${authEmp ? authEmp.firstname : authUser.name}`);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem('hrms_token');
    sessionStorage.removeItem('hrms_user');
    sessionStorage.removeItem('hrms_employee');
    sessionStorage.removeItem('hrms_active_tab');
    localStorage.removeItem('hrms_token');
    localStorage.removeItem('hrms_user');
    localStorage.removeItem('hrms_employee');
    setToken('');
    setUser(null);
    setEmployee(null);
    showToast('Signed out', 'info');
  };

  useEffect(() => {
    const onUnauthorized = () => {
      sessionStorage.removeItem('hrms_token');
      sessionStorage.removeItem('hrms_user');
      sessionStorage.removeItem('hrms_employee');
      sessionStorage.removeItem('hrms_active_tab');
      setToken('');
      setUser(null);
      setEmployee(null);
    };
    window.addEventListener('hrms-unauthorized', onUnauthorized);
    return () => window.removeEventListener('hrms-unauthorized', onUnauthorized);
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const refreshSession = async () => {
      try {
        const res = await api('/auth/refresh', 'POST');
        if (!cancelled && res && res.access_token) {
          sessionStorage.setItem('hrms_token', res.access_token);
          setToken(res.access_token);
        }
      } catch {}
    };
    const refreshInterval = setInterval(refreshSession, 10 * 60 * 1000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refreshSession();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      cancelled = true;
      clearInterval(refreshInterval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [token]);

  const fetchNotificationCount = useCallback(async () => {
    if (!token || user?.must_change_password) return;
    try {
      const data = await api('/notifications/');
      setUnreadNotifsCount(data.filter(n => !n.is_read).length);
    } catch {}
  }, [token, user]);

  useEffect(() => {
    if (token && !user?.must_change_password) {
      fetchNotificationCount();
      const interval = setInterval(fetchNotificationCount, 15000);
      return () => clearInterval(interval);
    }
  }, [token, user, fetchNotificationCount]);

  if (!token) {
    return (
      <HashRouter>
        <ToastBanner toast={toast} />
        <Routes>
          <Route path="/login" element={<LoginPage onLoginSuccess={handleLoginSuccess} showToast={showToast} />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </HashRouter>
    );
  }

  if (user?.must_change_password) {
    return (
      <HashRouter>
        <ToastBanner toast={toast} />
        <Routes>
          <Route
            path="/change-password"
            element={(
              <ForceChangePasswordPage
                user={user}
                token={token}
                onPasswordChanged={handleLoginSuccess}
                onLogout={handleLogout}
                showToast={showToast}
              />
            )}
          />
          <Route path="*" element={<Navigate to="/change-password" replace />} />
        </Routes>
      </HashRouter>
    );
  }

  const isAdminOnly = user && user.role === 'Admin';
  const isHROnly = user && user.role === 'HR';
  const isApprover = user && ['Leadership', 'Admin', 'Manager', 'HR'].includes(user.role);

  return (
    <HashRouter>
      <ToastBanner toast={toast} />
      <Routes>
        <Route
          path="/"
          element={(
            <PortalLayout
              user={user}
              employee={employee}
              unreadNotifsCount={unreadNotifsCount}
              displayMode={displayMode}
              setDisplayMode={setDisplayMode}
              themeColor={themeColor}
              setThemeColor={setThemeColor}
              onEmployeeUpdated={handleEmployeeUpdate}
              onLogout={handleLogout}
              showToast={showToast}
            />
          )}
        >
          <Route index element={<Navigate to="/home" replace />} />
          <Route
            path="home/*"
            element={(
              <DashboardPage
                user={user}
                employee={employee}
                showToast={showToast}
                onEmployeeUpdated={handleEmployeeUpdate}
                onNotifsUpdated={fetchNotificationCount}
              />
            )}
          />
          <Route path="dashboard" element={<Navigate to="/home/dashboard" replace />} />
          <Route path="personal-details" element={<Navigate to="/home/personal-details" replace />} />
          <Route path="documents" element={<Navigate to="/home/documents" replace />} />
          <Route path="attendance" element={<AttendancePage user={user} employee={employee} isApprover={isApprover} showToast={showToast} />} />
          <Route path="leaves" element={<LeavesPage user={user} employee={employee} isManager={isApprover} showToast={showToast} />} />
          <Route path="wfh" element={<WFHPage user={user} employee={employee} isManager={isApprover} showToast={showToast} />} />
          <Route path="employees" element={<TeamPage user={user} employee={employee} isAdminOnly={isAdminOnly} isHROnly={isHROnly} onNotifsUpdated={fetchNotificationCount} showToast={showToast} />} />
          <Route path="helpdesk" element={<HelpDeskPage user={user} employee={employee} showToast={showToast} />} />
          <Route path="holidays" element={<HolidaysPage canManageHolidays={isHROnly} showToast={showToast} />} />
          <Route path="organization" element={<OrganizationPage user={user} showToast={showToast} />} />
          <Route path="engage" element={<EngagePage user={user} employee={employee} showToast={showToast} />} />
          <Route path="notifications" element={<InboxPage onUpdate={fetchNotificationCount} onSetUnreadCount={setUnreadNotifsCount} showToast={showToast} />} />
          <Route path="performance" element={<PerformancePage user={user} employee={employee} isApprover={isApprover} showToast={showToast} />} />
          <Route path="finances/*" element={<FinancesPage />} />
          <Route path="*" element={<Navigate to="/home" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
