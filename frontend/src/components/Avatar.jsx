import React from 'react';
import { API_BASE } from '../api/client';

export default function Avatar({
  name,
  src,
  sizeClass = 'w-9 h-9 text-xs',
  ringClass = 'bg-gradient-to-tr from-indigo-600 to-violet-500 text-white',
}) {
  const initial = ((name || 'U').trim().charAt(0) || 'U').toUpperCase();
  if (src) {
    const fullSrc = src.startsWith('http') || src.startsWith('data:') ? src : `${API_BASE}${src}`;
    return <img src={fullSrc} alt={name || 'Profile'} className={`${sizeClass} rounded-full object-cover flex-shrink-0`} />;
  }
  return (
    <div className={`${sizeClass} ${ringClass} rounded-full font-bold flex items-center justify-center flex-shrink-0`}>
      {initial}
    </div>
  );
}
