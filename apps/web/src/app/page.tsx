import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getAuthenticatedSession, getDefaultHomeForRole } from '../lib/auth/server-role';
import { getCompetitiveRepo } from '../lib/supabase/competitive-repo';
import { PublicCtetLanding } from '../components/india/PublicCtetLanding';

export const metadata: Metadata = {
  title: 'PaperForge India — CBSE CTET CBT Mock Tests & 1-to-1 Analysis',
  description:
    'Practice CBSE CTET Paper 1 and Paper 2 computer-based mocks, chapter-wise topical drills, and 1-to-1 post-test mistake analysis.',
};

export default async function HomePage() {
  const session = await getAuthenticatedSession();

  if (session) {
    redirect(getDefaultHomeForRole(session.role));
  }

  let publishedQuestions = 0;
  let publishedPapers = 0;
  try {
    const repo = getCompetitiveRepo();
    const stats = await repo.getOverviewStats('ctet');
    publishedQuestions = stats.publishedQuestions;
    publishedPapers = stats.publishedPapers;
  } catch {
    // Fallback safely if DB is unreachable during static/offline render
  }

  return (
    <PublicCtetLanding
      publishedQuestions={publishedQuestions}
      publishedPapers={publishedPapers}
    />
  );
}
