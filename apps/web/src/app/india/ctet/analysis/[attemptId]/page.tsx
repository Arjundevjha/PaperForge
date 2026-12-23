import type { Metadata } from 'next';
import { IndiaShell } from '../../../../../components/india/IndiaShell';
import { QuestionAnalysis } from '../../../../../components/india/QuestionAnalysis';

export const metadata: Metadata = {
  title: '1-to-1 Question Analysis — PaperForge India',
  description:
    'Inspect every CTET question one-by-one with timing benchmarks, explanations, mistake tagging, and personal revision notes.',
};

export default async function CtetAttemptAnalysisPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const { attemptId } = await params;

  return (
    <IndiaShell maxWidthClass="max-w-6xl">
      <QuestionAnalysis attemptId={attemptId} />
    </IndiaShell>
  );
}
