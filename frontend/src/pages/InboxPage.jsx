import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';

export default function InboxPage({ onUpdate, onSetUnreadCount, showToast }) {
  const [notifications, setNotifications] = useState([]);
  const [selectedId, setSelectedId] = useState(null);

  const syncUnreadCount = useCallback((list) => {
    const unread = list.filter(n => !n.is_read).length;
    if (onSetUnreadCount) onSetUnreadCount(unread);
  }, [onSetUnreadCount]);

  const openNotification = useCallback(async (notif) => {
    if (!notif) return;
    setSelectedId(notif.id);
    if (!notif.is_read) {
      setNotifications(prev => {
        const next = prev.map(item => (item.id === notif.id ? { ...item, is_read: true } : item));
        syncUnreadCount(next);
        return next;
      });
      try {
        await api(`/notifications/${notif.id}`);
        if (onUpdate) onUpdate();
      } catch {}
    }
  }, [onUpdate, syncUnreadCount]);

  const deleteNotification = async (notifId, e) => {
    if (e) e.stopPropagation();
    try {
      await api(`/notifications/${notifId}`, 'DELETE');
      setNotifications(prev => {
        const next = prev.filter(item => item.id !== notifId);
        syncUnreadCount(next);
        if (selectedId === notifId) {
          setSelectedId(null);
        }
        return next;
      });
      if (onUpdate) onUpdate();
      showToast('Notification deleted', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const clearAllNotifications = async () => {
    try {
      await api('/notifications/', 'DELETE');
      setNotifications([]);
      setSelectedId(null);
      syncUnreadCount([]);
      if (onUpdate) onUpdate();
      showToast('All notifications cleared', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const loadNotifications = useCallback(async () => {
    try {
      const list = await api('/notifications/');
      setNotifications(list);
      syncUnreadCount(list);
    } catch {}
  }, [syncUnreadCount]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const pendingCount = notifications.filter(n => !n.is_read).length;
  const selectedNotif = notifications.find(n => n.id === selectedId) || null;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 flex flex-wrap justify-between items-center gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-lg font-bold text-slate-900">Inbox</h2>
          {pendingCount > 0 && (
            <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-rose-500 text-white text-xs font-bold inline-flex items-center justify-center">
              {pendingCount}
            </span>
          )}
        </div>
        {notifications.length > 0 && (
          <button onClick={clearAllNotifications} className="px-3 py-1.5 text-xs font-semibold text-rose-600 border border-rose-200 rounded-xl hover:bg-rose-50">
            Clear All
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-xs text-slate-400">No notifications.</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden max-h-[540px] overflow-y-auto">
            {notifications.map(n => {
              const isSelected = selectedNotif && selectedNotif.id === n.id;
              return (
                <div
                  key={n.id}
                  onClick={() => openNotification(n)}
                  className={`w-full text-left p-4 transition flex items-start gap-3 cursor-pointer ${isSelected ? 'bg-indigo-50/70 border-l-4 border-l-indigo-600' : !n.is_read ? 'bg-rose-50/30 hover:bg-slate-50' : 'hover:bg-slate-50'}`}
                >
                  <span className={`mt-1.5 w-2.5 h-2.5 rounded-full flex-shrink-0 ${n.is_read ? 'bg-transparent' : 'bg-rose-500'}`}></span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className={`text-xs truncate ${n.is_read ? 'font-medium text-slate-700' : 'font-bold text-slate-900'}`}>{n.title}</div>
                      <button
                        type="button"
                        title="Delete notification"
                        onClick={(e) => deleteNotification(n.id, e)}
                        className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition flex-shrink-0"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                      </button>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 line-clamp-2">{n.message}</div>
                    {n.created_at && (
                      <div className="text-[10px] text-slate-400 mt-1.5">{new Date(n.created_at).toLocaleString()}</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-6 min-h-[280px] flex flex-col justify-between">
            {selectedNotif ? (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{selectedNotif.title}</h3>
                    {selectedNotif.created_at && (
                      <div className="text-xs text-slate-400 mt-1">{new Date(selectedNotif.created_at).toLocaleString()}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteNotification(selectedNotif.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-600 border border-rose-200 rounded-xl hover:bg-rose-50 transition"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    <span>Delete</span>
                  </button>
                </div>
                <div className="mt-5 text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                  {selectedNotif.message}
                </div>
              </div>
            ) : (
              <div className="text-center text-xs text-slate-400 my-auto">Click any notification to view it.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

