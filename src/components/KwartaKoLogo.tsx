import React from 'react';

export function KwartaKoLogo() {
  return (
    <div className="flex items-center gap-2.5">
      <svg
        width="34"
        height="34"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 shadow-xs"
      >
        <rect width="36" height="36" rx="8" fill="#00A651" />
        <path d="M10 8H13V16.5L19.5 8H23.5L16 17.5L24 28H20L13 18.5V28H10V8Z" fill="white" />
        <rect x="11.5" y="13" width="5.5" height="1.75" fill="#00A651" rx="0.5" />
        <rect x="11.5" y="16.5" width="5.5" height="1.75" fill="#00A651" rx="0.5" />
      </svg>
      <span className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
        Kwarta<span className="text-[#00A651]">Ko</span>
      </span>
    </div>
  );
}
