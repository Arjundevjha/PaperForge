import { NextResponse } from 'next/server';
import { CTET_EXAM_CONFIG, CTET_SYLLABUS } from '@paperforge/competitive';
import { getCompetitiveRepo } from '../../../../lib/supabase/competitive-repo';
import { requireCompetitiveSession } from '../_helpers';

export async function GET(request: Request) {
  const auth = await requireCompetitiveSession(request);
  if (auth.error) return auth.error;

  try {
    const repo = getCompetitiveRepo();
    const papers = await repo.listPapers({ examId: 'ctet', status: 'PUBLISHED' });

    return NextResponse.json({
      success: true,
      exam: CTET_EXAM_CONFIG,
      syllabus: CTET_SYLLABUS,
      papers,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load competitive exams.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
