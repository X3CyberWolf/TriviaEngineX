import React from 'react';

export function BrandMark({ className = '', decorative = true }: { className?: string; decorative?: boolean }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden={decorative} role={decorative ? undefined : 'img'} aria-label={decorative ? undefined : 'Xeno emblem'}>
      <path d="M5 5h13l9 13-7 9L5 5Zm27 0h11L28 26l-7-10L32 5ZM5 43l14-20 7 10-7 10H5Zm23-17 15 17H30l-9-12 7-5Z" fill="currentColor" />
      <path d="M39 5h5v5M4 38v6h6" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}
