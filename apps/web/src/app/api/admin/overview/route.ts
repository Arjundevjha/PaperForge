import { NextResponse } from 'next/server';
import { getGlobalStore } from '@paperforge/db';
import { SUBJECT_METADATA } from '@paperforge/shared';
import { getAuthenticatedSession } from '../../../../lib/auth/server-role';
import { getCompetitiveRepo } from '../../../../lib/supabase/competitive-repo';
import { syncAllQuestionsFromDb, syncWorksheetsFromDb } from '../../../../lib/supabase/db-sync';

export async function GET(request: Request) {
  const session = await getAuthenticatedSession(request);
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (session.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
  }

  try {
    const sgStore = getGlobalStore();
    if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
      await Promise.all([
        syncAllQuestionsFromDb(sgStore).catch(() => 0),
        syncWorksheetsFromDb(sgStore).catch(() => 0),
      ]);
    }

    const sources = sgStore.listSources();
    const questions = sgStore.listQuestions();
    const worksheets = sgStore.listWorksheets();
    const reviewItems = sgStore.listReviewItems();
    const pendingReviews = reviewItems.filter((item) => item.status === 'PENDING').length;

    const repo = getCompetitiveRepo();
    const india = await repo.getOverviewStats('ctet');

    return NextResponse.json({
      success: true,
      sg: {
        totalSources: sources.length,
        totalQuestions: questions.length,
        totalWorksheets: worksheets.length,
        pendingReviews,
        subjectsCount: Object.keys(SUBJECT_METADATA).length,
      },
      india,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load admin overview.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
