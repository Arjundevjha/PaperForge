import React from 'react';

export interface PaperForgeMarkProps {
  size?: number;
  className?: string;
}

/**
 * Bespoke geometric SVG brand mark for PaperForge:
 * A crisp folded examination sheet resting on a forged diagonal cut —
 * zero generic monogram-in-a-box slop.
 */
export function PaperForgeMark({ size = 28, className = '' }: PaperForgeMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {/* Sheet body */}
      <path
        d="M6 4.5C6 3.67157 6.67157 3 7.5 3H19.25L26 9.75V27.5C26 28.3284 25.3284 29 24.5 29H7.5C6.67157 29 6 28.3284 6 27.5V4.5Z"
        fill="#0F766E"
      />
      {/* Folded top-right corner */}
      <path
        d="M19.25 3V8.25C19.25 9.07843 19.9216 9.75 20.75 9.75H26L19.25 3Z"
        fill="#5EEAD4"
      />
      {/* Ruled exam lines + check stroke */}
      <path
        d="M10.5 14.25H21.5M10.5 18.75H17.5"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M10.5 23.25L12.5 25.1L16.5 21.25"
        stroke="#FDE68A"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
