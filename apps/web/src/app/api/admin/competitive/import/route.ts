import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  IngestPaperPackSchema,
  computeQuestionTextHash,
  type CompetitivePaper,
  type CompetitiveQuestion,
} from '@paperforge/competitive';
import { getCompetitiveRepo } from '../../../../../lib/supabase/competitive-repo';
import { requireAdminSession } from '../_auth';

export async function POST(request: Request) {
  const auth = await requireAdminSession(request);
  if (auth.error) return auth.error;

  try {
    const body = (await request.json()) as { pack?: unknown; dryRun?: boolean };
    const dryRun = Boolean(body?.dryRun);
    const rawPack = body?.pack ?? body;

    const parsed = IngestPaperPackSchema.safeParse(rawPack);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Pack validation failed.',
          details: parsed.error.issues.map((i) => `${i.path.join('.') || 'root'}: ${i.message}`),
        },
        { status: 400 },
      );
    }

    const pack = parsed.data;
    const repo = getCompetitiveRepo();
    const existingQuestions = await repo.listQuestions({ examId: pack.examId });
    const existingHashes = new Set(existingQuestions.map((q) => q.textHash));

    const now = new Date().toISOString();
    const normalizedPapers: CompetitivePaper[] = pack.papers.map((p) => ({
      id: p.id,
      examId: p.examId,
      paperCode: p.paperCode,
      title: p.title,
      cycle: p.cycle,
      year: p.year,
      shift: p.shift ?? null,
      setCode: p.setCode ?? null,
      totalQuestions: p.totalQuestions,
      durationMinutes: p.durationMinutes,
      isOfficialPyq: p.isOfficialPyq,
      status: p.status,
      orgId: null,
      createdAt: p.createdAt ?? now,
      updatedAt: now,
    }));

    const seenInPack = new Set<string>();
    const newQuestions: CompetitiveQuestion[] = [];
    let duplicateQuestions = 0;

    for (const q of pack.questions) {
      const hash = q.textHash ?? computeQuestionTextHash(q.content.en.stem);
      if (existingHashes.has(hash) || seenInPack.has(hash)) {
        duplicateQuestions += 1;
        continue;
      }
      seenInPack.add(hash);

      newQuestions.push({
        id: q.id ?? `ctet-q-${randomUUID().slice(0, 12)}`,
        examId: q.examId,
        paperId: q.paperId ?? null,
        paperCode: q.paperCode,
        subjectId: q.subjectId,
        chapterId: q.chapterId,
        topic: q.topic,
        questionNumber: q.questionNumber ?? null,
        questionType: q.questionType,
        difficulty: q.difficulty,
        marks: q.marks,
        negativeMarks: q.negativeMarks,
        content: q.content,
        correctOption: q.correctOption,
        diagramUrl: q.diagramUrl ?? null,
        sourceCitation: q.sourceCitation,
        textHash: hash,
        status: q.status,
        orgId: null,
        createdAt: q.createdAt ?? now,
        updatedAt: now,
      });
    }

    if (dryRun) {
      return NextResponse.json({
        success: true,
        dryRun: true,
        papersCount: normalizedPapers.length,
        incomingQuestions: pack.questions.length,
        newQuestions: newQuestions.length,
        duplicateQuestions,
      });
    }

    for (const paper of normalizedPapers) {
      await repo.upsertPaper(paper);
    }

    const upsertResult = await repo.upsertQuestions(newQuestions);

    return NextResponse.json({
      success: true,
      dryRun: false,
      papersCount: normalizedPapers.length,
      incomingQuestions: pack.questions.length,
      newQuestions: newQuestions.length,
      duplicateQuestions,
      inserted: upsertResult.inserted,
      updated: upsertResult.updated,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to import CTET question pack.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
