import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  CompetitiveDifficultySchema,
  LocalizedQuestionContentSchema,
  McqOptionKeySchema,
  computeQuestionTextHash,
  type CompetitiveQuestion,
} from '@paperforge/competitive';
import { getCompetitiveRepo } from '../../../../../../lib/supabase/competitive-repo';
import { requireAdminSession } from '../../_auth';

const UpdateQuestionSchema = z.object({
  status: z.enum(['DRAFT', 'PUBLISHED', 'FLAGGED']).optional(),
  difficulty: CompetitiveDifficultySchema.optional(),
  subjectId: z.string().min(1).optional(),
  chapterId: z.string().min(1).optional(),
  topic: z.string().min(1).optional(),
  correctOption: McqOptionKeySchema.optional(),
  sourceCitation: z.string().min(1).optional(),
  content: LocalizedQuestionContentSchema.optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminSession(request);
  if (auth.error) return auth.error;

  try {
    const { id } = await context.params;
    const repo = getCompetitiveRepo();
    const [existing] = await repo.getQuestionsByIds([id]);
    if (!existing) {
      return NextResponse.json({ error: `Question ${id} not found.` }, { status: 404 });
    }

    const body = await request.json();
    const parsed = UpdateQuestionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Invalid update payload.',
          details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
        },
        { status: 400 },
      );
    }

    const patch = parsed.data;
    const nextContent = patch.content ?? existing.content;
    const updated: CompetitiveQuestion = {
      ...existing,
      status: patch.status ?? existing.status,
      difficulty: patch.difficulty ?? existing.difficulty,
      subjectId: patch.subjectId ?? existing.subjectId,
      chapterId: patch.chapterId ?? existing.chapterId,
      topic: patch.topic ?? existing.topic,
      correctOption: patch.correctOption ?? existing.correctOption,
      sourceCitation: patch.sourceCitation ?? existing.sourceCitation,
      content: nextContent,
      textHash: patch.content
        ? computeQuestionTextHash(nextContent.en.stem)
        : existing.textHash,
      updatedAt: new Date().toISOString(),
    };

    await repo.upsertQuestions([updated]);

    return NextResponse.json({
      success: true,
      question: updated,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update CTET question.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
