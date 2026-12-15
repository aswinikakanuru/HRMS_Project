import React, { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import Avatar from '../components/Avatar';
import ProfilePicModal from '../components/ProfilePicModal';
import ChangePasswordModal from '../components/ChangePasswordModal';

export default function PortalLayout({
  user,
  employee,
  unreadNotifsCount,
  displayMode,
  setDisplayMode,
  themeColor,
  setThemeColor,
  onEmployeeUpdated,
  onLogout,
  showToast,
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [picModalOpen, setPicModalOpen] = useState(false);
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [profileMenuSection, setProfileMenuSection] = useState('main');
  const [prefsModalOpen, setPrefsModalOpen] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();

  const navItems = [
    { path: '/home', label: 'Home', icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6' },
    { path: '/attendance', label: 'Attendance', icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z' },
    { path: '/leaves', label: 'Leaves', icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' },
    { path: '/wfh', label: 'Work From Home', icon: 'M3 12l9-9 9 9M4 10v10a1 1 0 001 1h14a1 1 0 001-1V10' },
    { path: '/employees', label: 'My Team', icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z' },
    { path: '/helpdesk', label: 'Help Desk', icon: 'M18.364 5.636l-3.536 3.536m0 5.656l3.536 3.536M9.172 9.172L5.636 5.636m3.536 9.192l-3.536 3.536M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-5 0a4 4 0 11-8 0 4 4 0 018 0z' },
    { path: '/holidays', label: 'Holidays', icon: 'M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z' },
    { path: '/organization', label: 'Organization', icon: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4' },
    { path: '/engage', label: 'Engage', icon: 'M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z' },
    { path: '/notifications', label: 'Inbox', badge: unreadNotifsCount, icon: 'M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9' },
    { path: '/performance', label: 'Performance', icon: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6' },
    { path: '/finances', label: 'My Finances', icon: 'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z' },
  ];

  const roleBadge = user?.leadership_title ? `${user.role} · ${user.leadership_title}` : user?.role;
  const fullName = employee ? `${employee.firstname} ${employee.lastname}`.trim() : (user?.name || user?.email);
  const routeTitles = [
    { match: '/home/personal-details', label: 'Personal Details', exact: false },
    { match: '/home/documents', label: 'Documents', exact: false },
    { match: '/home/dashboard', label: 'Dashboard', exact: false },
    { match: '/home', label: 'Home', exact: true },
  ];
  const matchedSubTitle = routeTitles.find(rt =>
    rt.exact
      ? location.pathname === rt.match || location.pathname === `${rt.match}/`
      : location.pathname.startsWith(rt.match)
  )?.label;
  const currentPageTitle = matchedSubTitle || navItems.find(n => location.pathname.startsWith(n.path))?.label || 'HRMS Portal';

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Left Sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 hrms-sidebar text-slate-300 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${mobileNavOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-sky-400 to-indigo-500 text-white font-extrabold flex items-center justify-center text-sm shadow-lg">HR</div>
            <div>
              <div className="text-white font-bold text-sm tracking-tight leading-none">HRMS Portal</div>
            </div>
          </div>
          <button onClick={() => setMobileNavOpen(false)} className="lg:hidden text-slate-400 hover:text-white">✕</button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
          {navItems.map(item => (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={() => setMobileNavOpen(false)}
              className={({ isActive }) =>
                `w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                  isActive ? 'bg-white/15 text-white shadow-sm' : 'text-slate-300/80 hover:bg-white/5 hover:text-white'
                }`
              }
            >
              <span className="flex items-center gap-3">
                <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d={item.icon} />
                </svg>
                {item.label}
              </span>
              {item.badge > 0 && (
                <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-rose-500 text-white">{item.badge}</span>
              )}
            </NavLink>
          ))}
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200/80 px-4 sm:px-8 flex items-center justify-between sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => setMobileNavOpen(true)} className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100">☰</button>
            <span className="inline-flex items-center px-3 py-1 rounded-lg border border-indigo-200 bg-indigo-50/70 text-indigo-800 text-xs font-extrabold tracking-wide whitespace-nowrap">
              LETITBEX AI Solutions
            </span>
            <div className="h-5 w-px bg-slate-200 hidden sm:block" />
            <div className="min-w-0">
              <h1 className="text-sm font-bold text-slate-900 truncate">{currentPageTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center px-3 py-1 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 ring-1 ring-indigo-100">
              {roleBadge}
            </span>
            <button onClick={() => navigate('/notifications')} className="relative p-2 rounded-xl text-slate-500 hover:bg-slate-100 transition" title="Notifications">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.9" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
              </svg>
              {unreadNotifsCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
                  {unreadNotifsCount}
                </span>
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => { setProfileMenuOpen(o => !o); setProfileMenuSection('main'); }}
                className="flex items-center gap-1.5 p-1 rounded-full hover:bg-slate-100 transition focus:outline-none"
                title={fullName}
                aria-label="Profile Menu"
              >
                <Avatar name={fullName} src={employee?.profile_pic} sizeClass="w-8 h-8 text-xs border border-indigo-200" />
              </button>

              {profileMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setProfileMenuOpen(false)}></div>
                  <div className="absolute right-0 mt-2 w-60 bg-white rounded-2xl shadow-2xl border border-slate-200/90 py-2 z-50 text-xs text-slate-700">
                    {profileMenuSection === 'main' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            navigate('/home/personal-details');
                            setProfileMenuOpen(false);
                          }}
                          className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-slate-50 text-left font-medium transition"
                        >
                          <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                          </svg>
                          <span>My profile</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setProfileMenuSection('display')}
                          className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-slate-50 text-left font-medium transition"
                        >
                          <span className="flex items-center gap-3">
                            <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
                            </svg>
                            <span>Display mode</span>
                          </span>
                          <span className="text-slate-400 text-sm">›</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setProfileMenuSection('theme')}
                          className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-slate-50 text-left font-medium transition"
                        >
                          <span className="flex items-center gap-3">
                            <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
                            </svg>
                            <span>Theme color</span>
                          </span>
                          <span className="text-slate-400 text-sm">›</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => { setPrefsModalOpen(true); setProfileMenuOpen(false); }}
                          className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-slate-50 text-left font-medium transition"
                        >
                          <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          </svg>
                          <span>User preferences</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => { setPwModalOpen(true); setProfileMenuOpen(false); }}
                          className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-slate-50 text-left font-medium transition"
                        >
                          <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                          </svg>
                          <span>Change password</span>
                        </button>

                        <div className="my-1 border-t border-slate-100" />

                        <button
                          type="button"
                          onClick={() => { setProfileMenuOpen(false); onLogout(); }}
                          className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-rose-50 text-rose-600 text-left font-medium transition"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                          </svg>
                          <span>Logout</span>
                        </button>
                      </>
                    )}

                    {profileMenuSection === 'display' && (
                      <div className="px-3 py-1 space-y-1">
                        <button type="button" onClick={() => setProfileMenuSection('main')} className="text-[11px] text-indigo-600 font-semibold px-1 py-1">‹ Back</button>
                        <div className="px-1 text-[11px] font-bold text-slate-400 uppercase">Display mode</div>
                        {[
                          { id: 'light', label: 'Light' },
                          { id: 'dark', label: 'Dark' },
                        ].map(opt => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => { setDisplayMode(opt.id); showToast(`${opt.label} mode enabled`); setProfileMenuOpen(false); }}
                            className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left font-medium ${displayMode === opt.id ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'hover:bg-slate-50'}`}
                          >
                            <span>{opt.label}</span>
                            {displayMode === opt.id && <span>✓</span>}
                          </button>
                        ))}
                      </div>
                    )}

                    {profileMenuSection === 'theme' && (
                      <div className="px-3 py-1 space-y-1">
                        <button type="button" onClick={() => setProfileMenuSection('main')} className="text-[11px] text-indigo-600 font-semibold px-1 py-1">‹ Back</button>
                        <div className="px-1 text-[11px] font-bold text-slate-400 uppercase">Theme color</div>
                        {[
                          { id: 'indigo', label: 'Indigo', swatch: 'bg-indigo-600' },
                          { id: 'violet', label: 'Violet', swatch: 'bg-violet-600' },
                          { id: 'teal', label: 'Teal', swatch: 'bg-teal-600' },
                          { id: 'blue', label: 'Blue', swatch: 'bg-blue-600' },
                        ].map(opt => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => { setThemeColor(opt.id); showToast(`${opt.label} theme applied`); setProfileMenuOpen(false); }}
                            className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left font-medium ${themeColor === opt.id ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'hover:bg-slate-50'}`}
                          >
                            <span className="flex items-center gap-2.5">
                              <span className={`w-3.5 h-3.5 rounded-full ${opt.swatch}`} />
                              <span>{opt.label}</span>
                            </span>
                            {themeColor === opt.id && <span>✓</span>}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6">
          <Outlet context={{ onOpenPicModal: () => setPicModalOpen(true) }} />
        </main>
      </div>

      {picModalOpen && (
        <ProfilePicModal
          employee={employee}
          user={user}
          onClose={() => setPicModalOpen(false)}
          onSaved={onEmployeeUpdated}
          showToast={showToast}
        />
      )}

      {pwModalOpen && (
        <ChangePasswordModal
          onClose={() => setPwModalOpen(false)}
          showToast={showToast}
        />
      )}

      {prefsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">User Preferences</h3>
              <button type="button" onClick={() => setPrefsModalOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1.5">Display Mode</label>
              <div className="grid grid-cols-2 gap-2">
                {['light', 'dark'].map(m => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDisplayMode(m)}
                    className={`py-2 rounded-xl border font-semibold capitalize transition ${displayMode === m ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'}`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1.5">Theme Color</label>
              <div className="grid grid-cols-4 gap-2">
                {['indigo', 'violet', 'teal', 'blue'].map(c => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setThemeColor(c)}
                    className={`py-2 rounded-xl border font-semibold capitalize transition ${themeColor === c ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'}`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
            <div className="pt-1 flex items-center justify-between gap-2">
              <button type="button" onClick={() => { setPrefsModalOpen(false); setPicModalOpen(true); }} className="px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-700 font-semibold hover:bg-indigo-100">
                Edit Profile Photo
              </button>
              <button type="button" onClick={() => setPrefsModalOpen(false)} className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold">
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
