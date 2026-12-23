import { NextResponse } from 'next/server';
import { CompetitiveExamIdSchema, CtetPaperCodeSchema } from '@paperforge/competitive';
import { getCompetitiveRepo } from '../../../../lib/supabase/competitive-repo';
import { handleAttemptError, requireCompetitiveSession } from '../_helpers';

export async function GET(request: Request) {
  const auth = await requireCompetitiveSession(request);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const rawExamId = searchParams.get('examId') ?? 'ctet';
  const rawPaperCode = searchParams.get('paperCode');
  const includeTopical = searchParams.get('includeTopical') === 'true';

  const parsedExamId = CompetitiveExamIdSchema.safeParse(rawExamId);
  if (!parsedExamId.success) {
    return NextResponse.json({ error: 'Invalid examId parameter.' }, { status: 400 });
  }

  const parsedPaperCode = rawPaperCode ? CtetPaperCodeSchema.safeParse(rawPaperCode) : null;
  if (rawPaperCode && !parsedPaperCode?.success) {
    return NextResponse.json({ error: 'Invalid paperCode parameter.' }, { status: 400 });
  }

  try {
    const repo = getCompetitiveRepo();
    const [progress, allAttempts] = await Promise.all([
      repo.getCandidateProgress(auth.session.userId, {
        examId: parsedExamId.data,
        paperCode: parsedPaperCode?.data,
        includeTopicalInTrend: includeTopical,
      }),
      repo.listAttemptsByUser(auth.session.userId, parsedExamId.data),
    ]);

    const attempts = parsedPaperCode?.data
      ? allAttempts.filter((a) => a.paperCode === parsedPaperCode.data)
      : allAttempts;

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
