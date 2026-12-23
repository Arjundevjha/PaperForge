import type { Metadata } from 'next';
import { IndiaShell } from '../../../../components/india/IndiaShell';
import { ProgressDashboard } from '../../../../components/india/ProgressDashboard';

export const metadata: Metadata = {
  title: 'CTET Progress Tracker — PaperForge India',
  description:
    'Review CBSE CTET score trends, subject and chapter mastery, mistake patterns, and launch targeted mistake retry drills.',
};

export default function CtetProgressPage() {
  return (
    <IndiaShell>
      <ProgressDashboard />
    </IndiaShell>
  );
}
