import type { Metadata } from 'next';
import { IndiaShell } from '../../../components/india/IndiaShell';
import { CtetHub } from '../../../components/india/CtetHub';

export const metadata: Metadata = {
  title: 'CTET Hub — PaperForge India',
  description:
    'Launch CBSE CTET Paper 1 and Paper 2 computer-based mock papers, resume attempts, and track chapter accuracy.',
};

export default function CtetHubPage() {
  return (
    <IndiaShell>
      <CtetHub />
    </IndiaShell>
  );
}
