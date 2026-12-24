import { NextResponse } from 'next/server';
import { requireCompetitiveSession } from '../_helpers';

type OptionKey = 'A' | 'B' | 'C' | 'D';

interface ExplainRequest {
  questionId: string;
  stem: string;
  options: Array<{ key: OptionKey; text: string }>;
  correctOption: OptionKey;
  selectedOption: OptionKey | null;
  subjectName?: string;
  chapterName?: string;
  sourceCitation?: string;
}

interface StructuredAiExplanation {
  summary: string;
  steps: string[];
  whyOthersWrong: string[];
  takeaway: string;
}

function isOptionKey(v: unknown): v is OptionKey {
  return v === 'A' || v === 'B' || v === 'C' || v === 'D';
}

function parseExplainRequest(body: unknown): ExplainRequest | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (typeof b.questionId !== 'string' || !b.questionId.trim() || b.questionId.length > 160) {
    return null;
  }
  if (typeof b.stem !== 'string' || !b.stem.trim() || b.stem.length > 4000) {
    return null;
  }
  if (!isOptionKey(b.correctOption)) return null;

  const rawOptions = Array.isArray(b.options) ? b.options.slice(0, 4) : [];
  const options: Array<{ key: OptionKey; text: string }> = [];
  for (const item of rawOptions) {
    if (
      item &&
      typeof item === 'object' &&
      isOptionKey((item as Record<string, unknown>).key) &&
      typeof (item as Record<string, unknown>).text === 'string'
    ) {
      options.push({
        key: (item as Record<string, unknown>).key as OptionKey,
        text: String((item as Record<string, unknown>).text).slice(0, 1000),
      });
    }
  }

  return {
    questionId: b.questionId.trim(),
    stem: b.stem.trim(),
    options,
    correctOption: b.correctOption,
    selectedOption: isOptionKey(b.selectedOption) ? b.selectedOption : null,
    subjectName: typeof b.subjectName === 'string' ? b.subjectName.slice(0, 160) : undefined,
    chapterName: typeof b.chapterName === 'string' ? b.chapterName.slice(0, 160) : undefined,
    sourceCitation:
      typeof b.sourceCitation === 'string' ? b.sourceCitation.slice(0, 240) : undefined,
  };
}

const KEY_TO_NUM: Record<'A' | 'B' | 'C' | 'D', string> = {
  A: '1',
  B: '2',
  C: '3',
  D: '4',
};

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';

// Lightweight per-instance cache to avoid redundant LLM calls within a session
const explanationCache = new Map<string, StructuredAiExplanation>();

function normalizeExplanationText(raw: string): string {
  if (!raw) return '';
  const base = raw
    .replace(/\r\n/g, '\n')
    .replace(/[\u202f\u00a0]/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+([,.;:?!])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  // Guard against unbalanced single-$ LaTeX delimiters so KaTeX renders cleanly
  return base
    .split('\n')
    .map((line) => {
      const stripped = line.replace(/\$\$/g, '');
      const dollarCount = (stripped.match(/\$/g) || []).length;
      if (dollarCount % 2 === 1) {
        const idx = line.lastIndexOf('$');
        if (idx !== -1) {
          const tail = line.slice(idx + 1);
          const m = tail.match(/([,;.]|\s+[a-zA-Z]{2,})/);
          if (m && typeof m.index === 'number' && m.index > 0) {
            return `${line.slice(0, idx + 1 + m.index)}$${tail.slice(m.index)}`;
          }
          return `${line.slice(0, idx)}${tail}`;
        }
      }
      return line;
    })
    .join('\n');
}

export async function POST(request: Request) {
  const auth = await requireCompetitiveSession(request);
  if (auth.error) return auth.error;

  const body = await request.json().catch(() => null);
  const input = parseExplainRequest(body);
  if (!input) {
    return NextResponse.json({ error: 'Invalid explanation request.' }, { status: 400 });
  }
  const cached = explanationCache.get(input.questionId);
  if (cached) {
    return NextResponse.json({ success: true, data: cached, cached: true });
  }

  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: 'AI explanation provider (GROQ_API_KEY) is not configured.' },
      { status: 503 },
    );
  }

  const correctNum = KEY_TO_NUM[input.correctOption];
  const selectedNum = input.selectedOption ? KEY_TO_NUM[input.selectedOption] : null;
  const optionsText = input.options
    .map((o) => `(${KEY_TO_NUM[o.key]}) ${o.text}`)
    .join('\n');

  const systemPrompt = [
    'You are an expert CBSE CTET exam coach (Child Development & Pedagogy, Mathematics, EVS, Science, Social Studies, and English Pedagogy).',
    'Explain the official CBSE answer clearly, concisely, and accurately.',
    'Strict formatting rules:',
    '- Return ONLY valid JSON matching the schema.',
    '- Use clean, properly spaced English sentences. Never insert spaces before punctuation.',
    '- For any math expressions, equations, fractions, powers, or symbols, wrap standard LaTeX in single $...$ (inline) or $$...$$ (display), ensuring every $ is properly closed.',
    '- Always refer to options as Option (1), Option (2), Option (3), Option (4) matching CBSE.',
    '- Keep summary to 1-2 crisp sentences.',
    '- Keep steps to 2-4 concise steps (worked math steps or CDP theory references).',
    '- Keep whyOthersWrong to 1 short line per distractor option.',
    '- Keep takeaway to 1 memorable exam tip.',
  ].join('\n');

  const userPrompt = [
    `Source: ${input.sourceCitation || 'CBSE CTET'}`,
    `Subject / Chapter: ${input.subjectName || 'CTET'} — ${input.chapterName || ''}`,
    `Question:\n${input.stem}`,
    optionsText ? `\nOptions:\n${optionsText}` : '',
    `\nOfficial CBSE Final Answer Key: Option (${correctNum})`,
    selectedNum ? `Candidate selected: Option (${selectedNum})` : '',
    '\nGenerate the structured JSON explanation now.',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const upstream = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        temperature: 0.2,
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'ctet_explanation',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                summary: { type: 'string' },
                steps: { type: 'array', items: { type: 'string' } },
                whyOthersWrong: { type: 'array', items: { type: 'string' } },
                takeaway: { type: 'string' },
              },
              required: ['summary', 'steps', 'whyOthersWrong', 'takeaway'],
              additionalProperties: false,
            },
          },
        },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    if (!upstream.ok) {
      return NextResponse.json(
        { error: `AI explanation request failed (${upstream.status}).` },
        { status: 502 },
      );
    }

    const upstreamJson = (await upstream.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = upstreamJson.choices?.[0]?.message?.content;
    if (!content) {
      return NextResponse.json(
        { error: 'AI provider returned an empty explanation.' },
        { status: 502 },
      );
    }

    const rawParsed = JSON.parse(content) as Partial<StructuredAiExplanation>;
    const normalized: StructuredAiExplanation = {
      summary: normalizeExplanationText(String(rawParsed.summary ?? '')),
      steps: Array.isArray(rawParsed.steps)
        ? rawParsed.steps.map((s) => normalizeExplanationText(String(s))).filter(Boolean)
        : [],
      whyOthersWrong: Array.isArray(rawParsed.whyOthersWrong)
        ? rawParsed.whyOthersWrong.map((w) => normalizeExplanationText(String(w))).filter(Boolean)
        : [],
      takeaway: normalizeExplanationText(String(rawParsed.takeaway ?? '')),
    };

    explanationCache.set(input.questionId, normalized);
    return NextResponse.json({ success: true, data: normalized, cached: false });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to generate AI explanation.';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
