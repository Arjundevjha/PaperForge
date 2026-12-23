import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { IndiaShell } from '../../components/india/IndiaShell';

export const metadata: Metadata = {
  title: 'PaperForge India — Competitive Exam Practice',
  description:
    'Computer-based mock tests, topical practice drills, and 1-to-1 post-test analysis for Indian national competitive examinations.',
};

const CTET_STRUCTURE_ROWS = [
  {
    paper: 'Paper 1 (Classes I–V)',
    stage: 'Primary Stage',
    subjects: 'Child Development & Pedagogy, Language I, Language II, Mathematics, EVS',
    questions: '150',
    duration: '150 min',
  },
  {
    paper: 'Paper 2 (Classes VI–VIII)',
    stage: 'Elementary Stage',
    subjects:
      'Child Development & Pedagogy, Language I, Language II, Mathematics & Science or Social Studies',
    questions: '150',
    duration: '150 min',
  },
];

export default function IndiaDirectoryPage() {
  return (
    <IndiaShell>
      <div className="space-y-8">
        <section className="space-y-2 pb-6 border-b border-[#e5e7eb]">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#111827]">
            Indian Competitive Exams
          </h1>
          <p className="text-sm text-[#4b5563] max-w-[65ch] leading-relaxed">
            Structured past-year practice, timed computer-based mocks, and question-by-question
            mistake analysis aligned to official CBSE syllabi.
          </p>
        </section>

        {/* Active Exam Entry */}
        <section className="border border-[#e5e7eb] rounded-lg bg-[#ffffff] divide-y divide-[#e5e7eb]">
          <div className="p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="space-y-1.5 max-w-[62ch]">
              <div className="flex items-center gap-2.5">
                <h2 className="text-lg font-semibold tracking-tight text-[#111827]">
                  Central Teacher Eligibility Test (CTET)
                </h2>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-[#ecfdf5] text-[#047857]">
                  Active
                </span>
              </div>
              <p className="text-sm text-[#4b5563] leading-relaxed">
                CBSE national eligibility examination for Primary (Paper 1) and Elementary (Paper 2)
                teaching posts. 1 mark per question, no negative marking.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
              <Link
                href="/india/ctet"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#1d4ed8] hover:bg-[#1e40af] text-sm font-medium text-white transition-colors"
              >
                <span>Open CTET Hub</span>
                <ArrowRight size={15} />
              </Link>
              <Link
                href="/india/ctet/practice"
                className="inline-flex items-center px-4 py-2.5 rounded-md border border-[#d1d5db] bg-[#ffffff] hover:bg-[#f9fafb] text-sm font-medium text-[#111827] transition-colors"
              >
                Topical Practice
              </Link>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#e5e7eb] bg-[#fafaf8] text-xs font-medium text-[#6b7280]">
                  <th className="py-2.5 px-5">Paper</th>
                  <th className="py-2.5 px-5">Subjects Covered</th>
                  <th className="py-2.5 px-5 text-right">MCQs</th>
                  <th className="py-2.5 px-5 text-right">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5e7eb] text-sm">
                {CTET_STRUCTURE_ROWS.map((row) => (
                  <tr key={row.paper}>
                    <td className="py-3 px-5 whitespace-nowrap">
                      <div className="font-medium text-[#111827]">{row.paper}</div>
                      <div className="text-xs text-[#6b7280]">{row.stage}</div>
                    </td>
                    <td className="py-3 px-5 text-xs sm:text-sm text-[#4b5563] max-w-[440px]">
                      {row.subjects}
                    </td>
                    <td className="py-3 px-5 text-right text-[#111827] tabular-nums whitespace-nowrap">
                      {row.questions}
                    </td>
                    <td className="py-3 px-5 text-right text-[#4b5563] tabular-nums whitespace-nowrap">
                      {row.duration}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </IndiaShell>
  );
}
