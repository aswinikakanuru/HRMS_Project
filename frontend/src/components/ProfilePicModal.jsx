import React, { useState } from 'react';
import { API_BASE, api } from '../api/client';

export default function ProfilePicModal({ employee, user, onClose, onSaved, showToast }) {
  const currentSrc = employee?.profile_pic
    ? (employee.profile_pic.startsWith('http') ? employee.profile_pic : `${API_BASE}${employee.profile_pic}`)
    : null;
  const [previewUrl, setPreviewUrl] = useState(currentSrc);
  const [selectedFile, setSelectedFile] = useState(null);
  const [saving, setSaving] = useState(false);

  const handleFilePick = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => setPreviewUrl(ev.target.result);
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!selectedFile) return showToast('Select a photo first', 'info');
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile, selectedFile.name || 'profile.png');
      const updated = await api('/employees/me/profile-pic', 'POST', fd);
      onSaved(updated);
      showToast('Profile photo updated');
      onClose();
    } catch (err) {
      showToast(err.message, 'error');
    } finally { setSaving(false); }
  };

  const handleRemove = async () => {
    setSaving(true);
    try {
      const updated = await api('/employees/me/profile-pic', 'DELETE');
      onSaved(updated);
      showToast('Profile photo removed');
      onClose();
    } catch (err) {
      showToast(err.message, 'error');
    } finally { setSaving(false); }
  };

  const displayName = employee ? `${employee.firstname} ${employee.lastname}`.trim() : (user?.name || 'Profile');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-base font-bold text-slate-900">Profile Photo</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">✕</button>
        </div>

        <div className="flex flex-col items-center gap-4">
          <div className="w-36 h-36 rounded-full overflow-hidden border-4 border-indigo-100 shadow-inner bg-slate-100 flex items-center justify-center">
            {previewUrl ? (
              <img src={previewUrl} alt={displayName} className="w-full h-full object-cover" />
            ) : (
              <span className="text-4xl font-extrabold text-indigo-600">{(displayName.charAt(0) || 'U').toUpperCase()}</span>
            )}
          </div>

          <label className="cursor-pointer px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold text-xs transition">
            {previewUrl ? 'Change Photo' : 'Upload Photo'}
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleFilePick} className="hidden" />
          </label>
        </div>

        <div className="flex items-center justify-between gap-2 mt-6 pt-3 border-t border-slate-100 text-xs">
          {employee?.profile_pic ? (
            <button type="button" disabled={saving} onClick={handleRemove} className="px-3 py-2 text-rose-600 hover:bg-rose-50 rounded-xl font-semibold">
              Remove
            </button>
          ) : <span></span>}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-slate-600 font-semibold">Cancel</button>
            <button type="button" disabled={saving || !selectedFile} onClick={handleSave} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-xl font-semibold">
              {saving ? 'Saving...' : 'Save Photo'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
