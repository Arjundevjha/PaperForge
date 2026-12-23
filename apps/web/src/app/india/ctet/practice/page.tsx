import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { IndiaShell } from '../../../../components/india/IndiaShell';
import { TopicalPractice } from '../../../../components/india/TopicalPractice';

export const metadata: Metadata = {
  title: 'CTET Topical Practice — PaperForge India',
  description:
    'Practice CBSE CTET questions filtered by Paper 1 or Paper 2, subject, chapter, and difficulty with instant feedback or timed CBT mode.',
};

export default function CtetPracticePage() {
  return (
    <IndiaShell>
      <Suspense
        fallback={
          <div className="py-12 text-sm text-[#6b7280]">Loading topical practice workspace...</div>
        }
      >
        <TopicalPractice />
      </Suspense>
    </IndiaShell>
  );
}
