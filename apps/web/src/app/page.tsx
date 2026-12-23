import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { getAuthenticatedSession, getDefaultHomeForRole } from '../lib/auth/server-role';

export default async function HomePage() {
  const session = await getAuthenticatedSession();

  if (session) {
    redirect(getDefaultHomeForRole(session.role));
  }

  return (
    <div className="min-h-screen bg-[#fafaf8] text-[#111827] flex flex-col justify-between px-6 py-10">
      <header className="w-full max-w-3xl mx-auto flex items-center justify-between pb-6 border-b border-[#e5e7eb]">
        <span className="text-base font-semibold tracking-tight text-[#111827]">PaperForge</span>
        <span className="text-xs text-[#6b7280]">Examination Practice &amp; Resource Platform</span>
      </header>

      <main className="w-full max-w-3xl mx-auto my-12 space-y-8">
        <div className="space-y-2 max-w-xl">
          <h1 className="text-3xl font-semibold tracking-tight text-[#111827]">
            Select your examination workspace
          </h1>
          <p className="text-sm text-[#4b5563] leading-relaxed">
            Sign in to the region corresponding to your curriculum. Each workspace maintains
            dedicated question banks, mock tests, and account permissions.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Link
            href="/india/login"
            className="group bg-[#ffffff] border border-[#e5e7eb] hover:border-[#1d4ed8] rounded-lg p-6 transition-colors flex flex-col justify-between gap-6"
          >
            <div className="space-y-2">
              <h2 className="text-lg font-semibold text-[#111827]">India — CTET</h2>
              <p className="text-sm text-[#4b5563] leading-relaxed">
                Timed Paper I &amp; Paper II mock tests, section-wise PYQ practice, and bilingual
                English/Hindi explanations for candidates.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1d4ed8] group-hover:text-[#1e40af]">
              <span>Candidate Sign In</span>
              <ArrowRight size={15} />
            </div>
          </Link>

          <Link
            href="/login"
            className="group bg-[#ffffff] border border-[#e5e7eb] hover:border-[#111827] rounded-lg p-6 transition-colors flex flex-col justify-between gap-6"
          >
            <div className="space-y-2">
              <h2 className="text-lg font-semibold text-[#111827]">Singapore — GCE A-Level</h2>
              <p className="text-sm text-[#4b5563] leading-relaxed">
                Topical question bank, print-ready worksheet compiler, and marking scheme archive
                for Junior College educators.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 text-sm font-medium text-[#111827] group-hover:text-[#374151]">
              <span>Educator Sign In</span>
              <ArrowRight size={15} />
            </div>
          </Link>
        </div>
      </main>

      <footer className="w-full max-w-3xl mx-auto pt-6 border-t border-[#e5e7eb] text-xs text-[#6b7280]">
        Account required to access examination archives and practice attempts.
      </footer>
    </div>
  );
}
