export function formatTime12(hhmm) {
  if (!hhmm) return '';
  const [hStr, mStr] = hhmm.split(':');
  let h = parseInt(hStr, 10);
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${mStr} ${ampm}`;
}

export function formatClockTime12(dt) {
  if (!dt) return '—';
  return new Date(dt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
}

export function formatPunctualityLabel(isLate, lateMinutes, lateSeconds) {
  const totalSecs = (lateSeconds != null && lateSeconds > 0)
    ? lateSeconds
    : (lateMinutes && lateMinutes > 0 ? lateMinutes * 60 : 0);
  if (!isLate || totalSecs <= 0) return 'On Time';
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s late`;
}

export function formatArrivalLabel(isLate, lateMinutes, lateSeconds) {
  const totalSecs = (lateSeconds != null && lateSeconds > 0)
    ? lateSeconds
    : (lateMinutes && lateMinutes > 0 ? lateMinutes * 60 : 0);
  if (!isLate || totalSecs <= 0) return 'On Time';
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} late`;
}

export function isRecordLate(rec) {
  return Boolean(rec?.is_late) && ((rec?.late_seconds || 0) > 0 || (rec?.late_minutes || 0) > 0);
}

export function formatBetweenDuration(checkIn, checkOut, fallbackHours = 0) {
  if (checkIn && checkOut) {
    const diffMs = Math.max(0, new Date(checkOut) - new Date(checkIn));
    const totalMins = Math.floor(diffMs / 60000);
    const hrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  if (fallbackHours > 0) {
    const totalMins = Math.round(fallbackHours * 60);
    const hrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  return '0h 00m';
}

export function formatStatusLabel(st) {
  if (st === 'pending_manager' || st === 'pending_hr' || st === 'pending_leadership' || st === 'pending') return 'Pending';
  if (st === 'approved') return 'Approved';
  if (st === 'rejected') return 'Rejected';
  return st;
}

export function statusPillClass(st) {
  if (st === 'approved') return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200';
  if (st === 'rejected') return 'bg-rose-50 text-rose-700 ring-1 ring-rose-200';
  return 'bg-amber-50 text-amber-700 ring-1 ring-amber-200';
}

export function formatShortCelebrationDate(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('-');
  if (parts.length !== 3) return dateStr;
  const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
