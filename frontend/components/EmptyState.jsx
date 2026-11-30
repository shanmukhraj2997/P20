'use client';

import React from 'react';

export default function EmptyState({
  title = 'No Records Found',
  description,
  message = 'No records found matching your search criteria.',
  onReset,
}) {
  const displayDescription = description || message;
  return (
    <div className="bg-white rounded-2xl border border-[#E5E5E5] p-12 text-center max-w-md mx-auto my-8 shadow-2xs">
      <div className="w-12 h-12 rounded-full bg-[#FFF3E6] text-[#F58220] flex items-center justify-center mx-auto mb-3">
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
      </div>
      <h4 className="text-sm font-bold text-[#111111]">{title}</h4>
      <p className="text-xs text-[#6B6B6B] mt-1">{displayDescription}</p>
      {onReset && (
        <button
          onClick={onReset}
          className="mt-4 px-4 py-2 bg-[#F58220] hover:bg-[#D96A0B] text-white text-xs font-semibold rounded-lg shadow-xs transition-all focus:ring-2 focus:ring-[#F58220] cursor-pointer"
        >
          Reset Search Filters
        </button>
      )}
    </div>
  );
}
