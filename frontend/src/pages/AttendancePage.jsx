import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import {
  formatArrivalLabel,
  formatBetweenDuration,
  formatClockTime12,
  formatTime12,
  isRecordLate,
} from '../utils/formatters';

export default function AttendancePage({ user, employee, isApprover, showToast }) {
  const getIstNowParts = () => {
    const istDate = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    return {
      year: istDate.getFullYear(),
      month: istDate.getMonth() + 1,
      dayOfWeek: istDate.getDay(), // 0 Sun .. 6 Sat
      dateKey: `${istDate.getFullYear()}-${String(istDate.getMonth() + 1).padStart(2, '0')}-${String(istDate.getDate()).padStart(2, '0')}`,
      displayDate: istDate.toLocaleDateString('en-US', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }),
    };
  };

  const initIst = getIstNowParts();
  const [subTab, setSubTab] = useState('logs');
  const [logRange, setLogRange] = useState('30days'); // '30days' | 'YYYY-MM'
  const [selYear, setSelYear] = useState(initIst.year);
  const [selMonth, setSelMonth] = useState(initIst.month);
  const [history, setHistory] = useState([]);
  const [calendarData, setCalendarData] = useState(null);
  const [teamAttendance, setTeamAttendance] = useState([]);
  const [todayAtt, setTodayAtt] = useState(null);
  const [shiftInfo, setShiftInfo] = useState({ start_time: '09:30', end_time: '18:30', full_day_hours: 9.0 });
  const [clockLoading, setClockLoading] = useState(false);
  const [liveTime12, setLiveTime12] = useState(() =>
    new Date().toLocaleTimeString('en-US', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })
  );
  const [istDateKey, setIstDateKey] = useState(initIst.dateKey);

  const recentMonths = Array.from({ length: 6 }, (_, idx) => {
    const d = new Date(initIst.year, initIst.month - 1 - (idx + 1), 1);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    return {
      key: `${y}-${String(m).padStart(2, '0')}`,
      year: y,
      month: m,
      shortLabel: d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
      fullLabel: d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
    };
  });

  const loadAll = useCallback(async (yr = selYear, mo = selMonth, rangeKey = logRange) => {
    try {
      let logsUrl = `/attendance/logs?year=${yr}&month=${mo}`;
      if (rangeKey === '30days') {
        logsUrl = '/attendance/logs?days=30';
      } else if (rangeKey && rangeKey.includes('-')) {
        const [ry, rm] = rangeKey.split('-').map(n => parseInt(n, 10));
        if (ry && rm) logsUrl = `/attendance/logs?year=${ry}&month=${rm}`;
      }
      const [logs, cal, sum] = await Promise.all([
        api(logsUrl),
        api(`/attendance/calendar?year=${yr}&month=${mo}`),
        api('/dashboard/my-summary'),
      ]);
      setHistory(Array.isArray(logs) ? logs : []);
      if (cal) setCalendarData(cal);
      if (sum?.shift) setShiftInfo(sum.shift);
      try { setTodayAtt(await api('/attendance/today')); } catch { setTodayAtt(null); }

      if (isApprover) {
        setTeamAttendance(await api('/attendance/team'));
      }
    } catch {}
  }, [selYear, selMonth, logRange, isApprover]);

  useEffect(() => { loadAll(selYear, selMonth, logRange); }, [selYear, selMonth, logRange, loadAll]);

  // Keep IST live clock running & auto-sync attendance rows as soon as midnight IST rolls over
  useEffect(() => {
    const id = setInterval(() => {
      const parts = getIstNowParts();
      setLiveTime12(
        new Date().toLocaleTimeString('en-US', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })
      );
      if (parts.dateKey !== istDateKey) {
        setIstDateKey(parts.dateKey);
        setSelYear(parts.year);
        setSelMonth(parts.month);
        loadAll(parts.year, parts.month, logRange);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [istDateKey, logRange, loadAll]);

  const handleClockAction = async (action) => {
    setClockLoading(true);
    try {
      await api(`/attendance/${action}`, 'POST');
      showToast(action === 'clock-in' ? 'Clocked in (Present)' : 'Clocked out');
      loadAll(selYear, selMonth, logRange);
    } catch (err) { showToast(err.message, 'error'); } finally { setClockLoading(false); }
  };

  const shiftMonth = (delta) => {
    let m = selMonth + delta;
    let y = selYear;
    if (m < 1) { m = 12; y -= 1; }
    else if (m > 12) { m = 1; y += 1; }
    setSelYear(y);
    setSelMonth(m);
  };

  const monthLabel = calendarData?.month_label || new Date(selYear, selMonth - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  const shiftStart = shiftInfo?.start_time || '09:30';
  const shiftEnd = shiftInfo?.end_time || '18:30';
  const fullDayHours = Number(shiftInfo?.full_day_hours || 9.0);
  const durH = Math.floor(fullDayHours);
  const durM = Math.round((fullDayHours - durH) * 60);

  const weekPills = [
    { label: 'M', dow: 1, off: false },
    { label: 'T', dow: 2, off: false },
    { label: 'W', dow: 3, off: false },
    { label: 'T', dow: 4, off: false },
    { label: 'F', dow: 5, off: false },
    { label: 'S', dow: 6, off: true },
    { label: 'S', dow: 0, off: true },
  ];
  const currentIstParts = getIstNowParts();

  const attStatusPillClass = (st) => {
    if (st === 'Present') return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200';
    if (st === 'Holiday') return 'bg-violet-50 text-violet-700 ring-1 ring-violet-200';
    if (st === 'Week Off') return 'bg-slate-100 text-slate-600 ring-1 ring-slate-200';
    if (st === 'On Leave') return 'bg-amber-50 text-amber-700 ring-1 ring-amber-200';
    if (st === 'WFH') return 'bg-sky-50 text-sky-700 ring-1 ring-sky-200';
    if (st === 'Scheduled' || st === 'Upcoming') return 'bg-slate-50 text-slate-400';
    return 'bg-rose-50 text-rose-700 ring-1 ring-rose-200';
  };

  const todayDisplayStatus = todayAtt?.status || (todayAtt?.check_in ? 'Present' : 'Absent');
  const startOffset = (new Date(selYear, selMonth - 1, 1).getDay() + 6) % 7;

  return (
    <div className="space-y-6">
      {/* Top Timings & Actions Row (Keka-Style) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">Timings</h2>
            <div className="flex items-center gap-1.5">
              {weekPills.map((wp, idx) => {
                const isTodayDow = wp.dow === currentIstParts.dayOfWeek;
                return (
                  <span
                    key={idx}
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
                      isTodayDow
                        ? 'bg-teal-500 text-white shadow-sm'
                        : wp.off
                        ? 'bg-slate-100 text-slate-400'
                        : 'bg-slate-50 text-slate-600 border border-slate-200'
                    }`}
                  >
                    {wp.label}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700">
              Today ({formatTime12(shiftStart)} - {formatTime12(shiftEnd)})
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full bg-teal-400 rounded-full w-full" />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Duration: {durH}h {durM}m</span>
              <span>{shiftInfo?.name || 'General Shift'}</span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Actions</h2>
              <div className="text-xs text-slate-400 mt-0.5">{currentIstParts.displayDate}</div>
            </div>
            <span className={`px-3 py-1 rounded-full text-[11px] font-bold ${attStatusPillClass(todayDisplayStatus)}`}>
              {todayDisplayStatus}{todayAtt?.holiday_name ? ` · ${todayAtt.holiday_name}` : ''}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-lg font-extrabold text-slate-900 font-mono">{liveTime12}</div>
              <div className="text-[11px] text-slate-400">
                {todayAtt?.check_in
                  ? `Clocked in at ${formatClockTime12(todayAtt.check_in)}`
                  : 'IST Current Time'}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {employee && (!todayAtt?.check_in ? (
                <button onClick={() => handleClockAction('clock-in')} disabled={clockLoading} className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm">
                  Web Clock-in
                </button>
              ) : !todayAtt.check_out ? (
                <button onClick={() => handleClockAction('clock-out')} disabled={clockLoading} className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs shadow-sm">
                  Web Clock-out
                </button>
              ) : (
                <span className="px-3.5 py-2 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold">
                  Clocked Out ({formatBetweenDuration(todayAtt.check_in, todayAtt.check_out, todayAtt.work_hours)})
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Logs & Requests Navigation + Month Switcher */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-5 pt-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setSubTab('logs')}
              className={`pb-3 text-xs font-bold border-b-2 transition ${
                subTab === 'logs' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Attendance Log
            </button>
            <button
              type="button"
              onClick={() => setSubTab('calendar')}
              className={`pb-3 text-xs font-bold border-b-2 transition ${
                subTab === 'calendar' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Calendar
            </button>
            {isApprover && (
              <button
                type="button"
                onClick={() => setSubTab('team')}
                className={`pb-3 text-xs font-bold border-b-2 transition ${
                  subTab === 'team' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Team Attendance
              </button>
            )}
          </div>

          {subTab === 'calendar' && (
            <div className="flex items-center gap-2 pb-3 text-xs">
              <button type="button" onClick={() => shiftMonth(-1)} className="w-7 h-7 rounded-lg border border-slate-200 hover:bg-slate-50 font-bold text-slate-600">
                ‹
              </button>
              <span className="font-bold text-slate-800 min-w-[82px] text-center">{monthLabel}</span>
              <button type="button" onClick={() => shiftMonth(1)} className="w-7 h-7 rounded-lg border border-slate-200 hover:bg-slate-50 font-bold text-slate-600">
                ›
              </button>
            </div>
          )}
        </div>

        {subTab === 'logs' && (
          <div>
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-800">
                {logRange === '30days' ? 'Last 30 Days' : (recentMonths.find(rm => rm.key === logRange)?.fullLabel || monthLabel)}
              </h3>
              <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setLogRange('30days')}
                  className={`px-3 py-1.5 transition ${logRange === '30days' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                >
                  30 DAYS
                </button>
                {recentMonths.map(rm => (
                  <button
                    key={rm.key}
                    type="button"
                    onClick={() => setLogRange(rm.key)}
                    className={`px-3 py-1.5 border-l border-slate-200 transition ${logRange === rm.key ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                  >
                    {rm.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50/70 uppercase text-[10px] tracking-wider text-slate-400 font-bold border-b border-slate-100">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-4 py-3">Clock In</th>
                    <th className="px-4 py-3">Clock Out</th>
                    <th className="px-4 py-3">Effective Hours</th>
                    <th className="px-4 py-3">Arrival</th>
                    <th className="px-5 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.length === 0 ? (
                    <tr><td colSpan="6" className="text-center py-10 text-slate-400">No attendance logs for {logRange === '30days' ? 'Last 30 Days' : monthLabel}.</td></tr>
                  ) : history.map(rec => {
                    const st = rec.status || (rec.check_in ? 'Present' : 'Absent');
                    const dayLabel = rec.attendance_date
                      ? new Date(`${rec.attendance_date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', day: '2-digit', month: 'short' })
                      : '';
                    const isOffRow = !rec.check_in && (st === 'Week Off' || st === 'Holiday');

                    if (isOffRow) {
                      return (
                        <tr key={`${rec.id}-${rec.attendance_date}`} className="bg-[#f5f2ea] text-slate-600">
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <span className="font-semibold text-slate-800">{dayLabel || rec.attendance_date}</span>
                            <span className={`ml-2 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${st === 'Holiday' ? 'bg-violet-200 text-violet-800' : 'bg-stone-300 text-white'}`}>
                              {st === 'Holiday' ? 'HOLIDAY' : 'W-OFF'}
                            </span>
                          </td>
                          <td colSpan="4" className="px-4 py-3.5 text-center text-xs font-medium text-slate-500">
                            {st === 'Week Off' ? 'Full day Weekly-off' : (rec.holiday_name ? `Holiday · ${rec.holiday_name}` : 'Full day Holiday')}
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            {st === 'Week Off' ? null : (
                              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${attStatusPillClass(st)}`}>{st}</span>
                            )}
                          </td>
                        </tr>
                      );
                    }

                    const pendingOut = Boolean(rec.check_in && !rec.check_out);
                    let totalMins = 0;
                    if (rec.check_in && rec.check_out) {
                      const diffMs = Math.max(0, new Date(rec.check_out) - new Date(rec.check_in));
                      totalMins = Math.floor(diffMs / 60000);
                    } else if (rec.work_hours && rec.work_hours > 0) {
                      totalMins = Math.round(rec.work_hours * 60);
                    }
                    const hrsNum = Math.floor(totalMins / 60);
                    const minsNum = totalMins % 60;
                    const effStr = pendingOut ? '0h 0m +' : `${hrsNum}h ${minsNum}m`;
                    const arrivalLabel = rec.check_in ? formatArrivalLabel(rec.is_late, rec.late_minutes, rec.late_seconds) : '—';
                    const isLateRow = Boolean(rec.check_in && isRecordLate(rec));
                    const isCompletedRow = Boolean(rec.check_in && rec.check_out);

                    return (
                      <tr key={`${rec.id}-${rec.attendance_date}`} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <span className="font-semibold text-slate-800">{dayLabel || rec.attendance_date}</span>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-slate-700 whitespace-nowrap">{formatClockTime12(rec.check_in)}</td>
                        <td className="px-4 py-3.5 font-mono text-slate-700 whitespace-nowrap">{formatClockTime12(rec.check_out)}</td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="flex items-center gap-2 font-medium text-slate-700">
                            <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                              isCompletedRow ? 'bg-teal-400' : pendingOut ? 'border-2 border-indigo-400 bg-white' : 'bg-slate-200'
                            }`}></span>
                            <span>{effStr}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {rec.check_in ? (
                            isLateRow ? (
                              <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                                <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                                <span>{arrivalLabel}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                                <span className="text-emerald-600 font-bold">✓</span>
                                <span>On Time</span>
                              </span>
                            )
                          ) : (
                            <span className="text-slate-400">{st !== 'Absent' ? st : '—'}</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${attStatusPillClass(st)}`}>{st}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {subTab === 'calendar' && (
          <div className="p-5">
            <div className="grid grid-cols-7 border-t border-l border-slate-200 rounded-xl overflow-hidden">
              {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map(d => (
                <div key={d} className="bg-slate-50 border-r border-b border-slate-200 py-2.5 px-3 text-[11px] font-bold text-slate-500">
                  {d}
                </div>
              ))}
              {Array.from({ length: startOffset }).map((_, idx) => (
                <div key={`blank-${idx}`} className="min-h-[92px] bg-slate-50/40 border-r border-b border-slate-200" />
              ))}
              {(calendarData?.days || []).map(day => {
                const dayNum = parseInt(String(day.date).split('-')[2], 10);
                return (
                  <div
                    key={day.date}
                    className={`min-h-[96px] p-3 border-r border-b border-slate-200 relative flex flex-col justify-between ${
                      day.is_today ? 'bg-indigo-50/25' : day.is_holiday ? 'bg-violet-50/35' : day.is_week_off ? 'bg-slate-50/60' : 'bg-white'
                    }`}
                  >
                    {day.is_today && (
                      <span className="absolute top-0 left-0 w-0 h-0 border-t-[16px] border-t-indigo-600 border-r-[16px] border-r-transparent" title="Today" />
                    )}
                    <div className="flex items-start justify-between">
                      <span className={`text-xs font-bold ${day.is_today ? 'text-indigo-700 pl-2' : day.is_week_off ? 'text-slate-400' : 'text-slate-700'}`}>
                        {dayNum}
                      </span>
                    </div>
                    {(day.is_holiday || day.is_week_off) && (
                      <div className="mt-2">
                        {day.is_holiday ? (
                          <div className="text-[10px] font-semibold text-violet-700 truncate" title={day.holiday_name || 'Holiday'}>
                            {day.holiday_name || 'Holiday'}
                          </div>
                        ) : (
                          <div className="text-[10px] font-medium text-slate-400">Week Off</div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {subTab === 'team' && isApprover && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50 uppercase text-slate-400 font-semibold border-b border-slate-100">
                <tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Department</th><th className="px-5 py-3">Date</th><th className="px-5 py-3">Clock In</th><th className="px-5 py-3">Clock Out</th><th className="px-5 py-3">Total Hours</th><th className="px-5 py-3">Arrival</th><th className="px-5 py-3">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {teamAttendance.length === 0 ? (
                  <tr><td colSpan="8" className="text-center py-8 text-slate-400">No team records found.</td></tr>
                ) : teamAttendance.map(t => {
                  const st = t.status || (t.check_in ? 'Present' : 'Absent');
                  const arrivalLabel = t.check_in ? formatArrivalLabel(t.is_late, t.late_minutes, t.late_seconds) : '—';
                  return (
                    <tr key={t.id}>
                      <td className="px-5 py-3 font-semibold text-slate-900">{t.employee_name} <span className="text-slate-400 font-mono">({t.employee_code})</span></td>
                      <td className="px-5 py-3">{t.department_name}</td>
                      <td className="px-5 py-3">{t.attendance_date}</td>
                      <td className="px-5 py-3 font-mono">{formatClockTime12(t.check_in)}</td>
                      <td className="px-5 py-3 font-mono">{formatClockTime12(t.check_out)}</td>
                      <td className="px-5 py-3 font-semibold">{formatBetweenDuration(t.check_in, t.check_out, t.work_hours)}</td>
                      <td className="px-5 py-3">
                        {t.check_in ? (
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            !isRecordLate(t)
                              ? 'bg-teal-50 text-teal-700 ring-1 ring-teal-200'
                              : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                          }`}>{arrivalLabel}</span>
                        ) : '—'}
                      </td>
                      <td className="px-5 py-3"><span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${attStatusPillClass(st)}`}>{st}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// 4. LEAVES TAB
