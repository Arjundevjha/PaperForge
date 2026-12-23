import type { Metadata } from 'next';
import { CbtSimulator } from '../../../../../components/india/CbtSimulator';

export const metadata: Metadata = {
  title: 'CTET CBT Simulator — PaperForge India',
  description:
    'Distraction-free CBSE CTET computer-based examination simulator with live countdown timer and 5-state NTA question palette.',
};

export default async function CtetCbtAttemptPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const { attemptId } = await params;
  return <CbtSimulator attemptId={attemptId} />;
}
