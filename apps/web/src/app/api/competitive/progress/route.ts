import { NextResponse } from 'next/server';
import { CompetitiveExamIdSchema } from '@paperforge/competitive';
import { getCompetitiveRepo } from '../../../../lib/supabase/competitive-repo';
import { handleAttemptError, requireCompetitiveSession } from '../_helpers';

export async function GET(request: Request) {
  const auth = await requireCompetitiveSession(request);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const rawExamId = searchParams.get('examId') ?? 'ctet';
  const includeTopical = searchParams.get('includeTopical') === 'true';

  const parsedExamId = CompetitiveExamIdSchema.safeParse(rawExamId);
  if (!parsedExamId.success) {
    return NextResponse.json({ error: 'Invalid examId parameter.' }, { status: 400 });
  }

  try {
    const repo = getCompetitiveRepo();
    const [progress, attempts] = await Promise.all([
      repo.getCandidateProgress(auth.session.userId, {
        examId: parsedExamId.data,
        includeTopicalInTrend: includeTopical,
      }),
      repo.listAttemptsByUser(auth.session.userId, parsedExamId.data),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        ...progress,
        accuracy: progress.overallAccuracyPct,
        attempts,
      },
    });
  } catch (err) {
    return handleAttemptError(err);
  }
}
