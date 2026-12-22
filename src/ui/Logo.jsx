import React from 'react';

// La T de Takana: los brazos caen como orejas y el palo es el hocico.
export default function Logo({ className = 'w-9 h-9' }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="12" fill="#ffcb14" />
      <path fill="#171b18" d="M20 13h24c7 0 11 5 11 12v9c0 5-3 8-6.500 8S42 39 42 34v-8h-3v19c0 5-3 8-7 8s-7-3-7-8V26h-3v8c0 5-3 8-6.500 8S9 39 9 34v-9c0-7 4-12 11-12z" />
      <circle cx="27" cy="21" r="2.200" fill="#ffcb14" />
      <circle cx="37" cy="21" r="2.200" fill="#ffcb14" />
    </svg>
  );
}
