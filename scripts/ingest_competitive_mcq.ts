import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import {
  IngestPaperPackSchema,
  buildCtetStarterSeed,
  computeQuestionTextHash,
  type CompetitivePaper,
  type CompetitiveQuestion,
  type CompetitiveRepository,
} from '../packages/competitive/src/index';
import { getCompetitiveRepo } from '../apps/web/src/lib/supabase/competitive-repo';

export interface IngestValidationIssue {
  path: string;
  message: string;
}

export class IngestValidationError extends Error {
  readonly issues: IngestValidationIssue[];

  constructor(issues: IngestValidationIssue[]) {
    super(
      `Invalid competitive MCQ pack (${issues.length} issue${issues.length === 1 ? '' : 's'}): ${issues
        .map((i) => `${i.path || '<root>'}: ${i.message}`)
        .join('; ')}`,
    );
    this.name = 'IngestValidationError';
    this.issues = issues;
  }
}

export interface IngestPackOptions {
  dryRun?: boolean;
}

export interface IngestPackResult {
  examId: string;
  dryRun: boolean;
  papersUpserted: number;
  totalInputQuestions: number;
  inserted: number;
  updated: number;
  skippedDuplicates: number;
}

export function buildStarterIngestPack(): {
  examId: 'ctet';
  papers: CompetitivePaper[];
  questions: CompetitiveQuestion[];
} {
  const seed = buildCtetStarterSeed();
  return {
    examId: 'ctet',
    papers: seed.papers,
    questions: seed.questions,
  };
}

export async function ingestCompetitivePack(
  rawPack: unknown,
  repo: CompetitiveRepository,
  options: IngestPackOptions = {},
): Promise<IngestPackResult> {
  const dryRun = options.dryRun ?? false;
  const parsed = IngestPaperPackSchema.safeParse(rawPack);
  if (!parsed.success) {
    const issues: IngestValidationIssue[] = parsed.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    throw new IngestValidationError(issues);
  }

  const pack = parsed.data;
  const now = new Date().toISOString();

  const normalizedPapers: CompetitivePaper[] = pack.papers.map((p) => ({
    id: p.id,
    examId: p.examId ?? pack.examId,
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
    orgId: p.orgId ?? null,
    createdAt: p.createdAt ?? now,
    updatedAt: p.updatedAt ?? now,
  }));

  const existingQuestions = await repo.listQuestions({ examId: pack.examId });
  const existingHashes = new Set(existingQuestions.map((q) => q.textHash));
  const seenHashesInPack = new Set<string>();

  const uniqueQuestions: CompetitiveQuestion[] = [];
  let skippedDuplicates = 0;

  for (const q of pack.questions) {
    const textHash = q.textHash ?? computeQuestionTextHash(q.content.en.stem);
    if (seenHashesInPack.has(textHash) || existingHashes.has(textHash)) {
      skippedDuplicates += 1;
      continue;
    }
    seenHashesInPack.add(textHash);

    const examId = q.examId ?? pack.examId;
    const id =
      q.id ?? `${examId}-${q.paperCode.toLowerCase()}-${q.subjectId}-${textHash.slice(0, 12)}`;

    uniqueQuestions.push({
      id,
      examId,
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
      textHash,
      status: q.status,
      orgId: q.orgId ?? null,
      createdAt: q.createdAt ?? now,
      updatedAt: q.updatedAt ?? now,
    });
  }

  if (dryRun) {
    return {
      examId: pack.examId,
      dryRun: true,
      papersUpserted: normalizedPapers.length,
      totalInputQuestions: pack.questions.length,
      inserted: uniqueQuestions.length,
      updated: 0,
      skippedDuplicates,
    };
  }

  for (const paper of normalizedPapers) {
    await repo.upsertPaper(paper);
  }

  const upsertResult =
    uniqueQuestions.length > 0
      ? await repo.upsertQuestions(uniqueQuestions)
      : { inserted: 0, updated: 0, total: 0 };

  return {
    examId: pack.examId,
    dryRun: false,
    papersUpserted: normalizedPapers.length,
    totalInputQuestions: pack.questions.length,
    inserted: upsertResult.inserted,
    updated: upsertResult.updated,
    skippedDuplicates,
  };
}

function parseCliArgs(argv: string[]): {
  filePath?: string;
  seedStarter: boolean;
  dryRun: boolean;
} {
  let filePath: string | undefined;
  let seedStarter = false;
  let dryRun = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--file' && argv[i + 1]) {
      filePath = argv[i + 1];
      i += 1;
    } else if (arg === '--seed-starter') {
      seedStarter = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    }
  }

  return { filePath, seedStarter, dryRun };
}

async function runCli(): Promise<void> {
  const { filePath, seedStarter, dryRun } = parseCliArgs(process.argv.slice(2));
  if (!filePath && !seedStarter) {
    console.error(
      'Usage: npm run ingest:competitive -- --file <path.json> [--dry-run] | --seed-starter [--dry-run]',
    );
    process.exitCode = 1;
    return;
  }

  const rawPack: unknown = seedStarter
    ? buildStarterIngestPack()
    : JSON.parse(readFileSync(resolve(process.cwd(), filePath!), 'utf8'));

  const repo = getCompetitiveRepo();
  const result = await ingestCompetitivePack(rawPack, repo, { dryRun });

  console.log(
    JSON.stringify(
      {
        status: 'ok',
        ...result,
      },
      null,
      2,
    ),
  );
}

const isMain =
  process.argv[1] !== undefined &&
  basename(resolve(process.argv[1])) === 'ingest_competitive_mcq.ts';

if (isMain) {
  runCli().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
