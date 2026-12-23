'use client';

import React, { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowRight, CheckCircle2, Lock, Mail, User } from 'lucide-react';
import { createClient } from '../../../lib/supabase/client';

function resolveSafeIndiaRedirect(raw: string | null): string {
  if (!raw || (raw !== '/india' && !raw.startsWith('/india/')) || raw.startsWith('/india/login')) {
    return '/india/ctet';
  }
  return raw;
}

function IndiaLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = resolveSafeIndiaRedirect(searchParams.get('redirectTo'));
  const urlError = searchParams.get('error');

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [loading, setLoading] = useState(false);

  const supabase = createClient();
  const isSupabaseConfigured = Boolean(supabase);
  const isDev = process.env.NODE_ENV === 'development';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (!isSupabaseConfigured || !supabase) {
      setErrorMsg(
        'Authentication service is not configured in this environment. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to sign in.',
      );
      return;
    }

    if (!email.trim() || !password.trim()) {
      setErrorMsg('Please enter both your email address and password.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        const displayName = fullName.trim() || email.trim().split('@')[0];
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              role: 'CANDIDATE',
              full_name: displayName,
            },
          },
        });

        if (error) throw error;

        if (data.user && data.session) {
          // Best-effort profile record; server-side role guard defaults to CANDIDATE regardless.
          try {
            await supabase.from('users').upsert(
              {
                id: data.user.id,
                email: email.trim().toLowerCase(),
                name: displayName,
                role: 'CANDIDATE',
              },
              { onConflict: 'id' },
            );
          } catch {
            // Non-blocking: RLS or trigger may manage the users row server-side.
          }

          router.push(redirectTo);
          router.refresh();
        } else {
          setInfoMsg(
            'Account created. Check your inbox to verify your email address, then sign in to begin CTET practice.',
          );
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) throw error;

        router.push(redirectTo);
        router.refresh();
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unable to sign in. Please check your credentials.';
      setErrorMsg(message);
    } finally {
      setLoading(false);
    }
  };

  const handleDevCandidateLogin = () => {
    document.cookie = 'paperforge_dev_role=CANDIDATE; path=/; max-age=86400; SameSite=Lax';
    window.location.href = redirectTo;
  };

  return (
    <div className="min-h-screen bg-[#fafaf8] text-[#111827] flex flex-col justify-between px-4 py-8 sm:py-12">
      <header className="w-full max-w-md mx-auto flex items-center justify-between pb-6 border-b border-[#e5e7eb]">
        <Link href="/" className="text-base font-semibold tracking-tight text-[#111827]">
          PaperForge India
        </Link>
        <span className="text-xs font-medium text-[#4b5563]">CTET Practice Desk</span>
      </header>

      <main className="w-full max-w-md mx-auto my-8 bg-[#ffffff] border border-[#e5e7eb] rounded-lg p-6 sm:p-8 shadow-sm space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-[#111827]">
            {mode === 'signin' ? 'Sign in to CTET practice' : 'Create a candidate account'}
          </h1>
          <p className="text-sm text-[#4b5563] leading-relaxed">
            Practice Paper I and Paper II past-year questions, review NCERT-grounded explanations,
            and track your section accuracy.
          </p>
        </div>

        <div
          className="grid grid-cols-2 border border-[#e5e7eb] rounded-md p-1 bg-[#fafaf8]"
          role="tablist"
          aria-label="Authentication mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            onClick={() => {
              setMode('signin');
              setErrorMsg('');
              setInfoMsg('');
            }}
            className={`py-2 text-xs font-medium rounded transition-colors ${
              mode === 'signin'
                ? 'bg-[#ffffff] text-[#111827] shadow-xs border border-[#e5e7eb]'
                : 'text-[#4b5563] hover:text-[#111827]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => {
              setMode('signup');
              setErrorMsg('');
              setInfoMsg('');
            }}
            className={`py-2 text-xs font-medium rounded transition-colors ${
              mode === 'signup'
                ? 'bg-[#ffffff] text-[#111827] shadow-xs border border-[#e5e7eb]'
                : 'text-[#4b5563] hover:text-[#111827]'
            }`}
          >
            Create Account
          </button>
        </div>

        {urlError === 'supabase_not_configured' && !isSupabaseConfigured && (
          <div className="p-3 rounded-md bg-[#fafaf8] border border-[#e5e7eb] text-xs text-[#4b5563] flex items-start gap-2">
            <AlertCircle size={15} className="mt-0.5 flex-shrink-0 text-[#b45309]" />
            <span>
              Supabase credentials are not set in this local environment. Use local candidate
              sign-in below to continue testing.
            </span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-md bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b] flex items-start gap-2"
          >
            <AlertCircle size={15} className="mt-0.5 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="p-3 rounded-md bg-[#f0fdf4] border border-[#bbf7d0] text-xs text-[#166534] flex items-start gap-2">
            <CheckCircle2 size={15} className="mt-0.5 flex-shrink-0" />
            <span>{infoMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label htmlFor="india-fullname" className="block text-xs font-medium text-[#111827] mb-1.5">
                Full Name
              </label>
              <div className="relative">
                <User size={15} className="absolute left-3 top-3 text-[#6b7280]" />
                <input
                  id="india-fullname"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ananya Sharma"
                  className="w-full bg-[#ffffff] border border-[#d1d5db] focus:border-[#1d4ed8] focus:ring-1 focus:ring-[#1d4ed8] rounded-md pl-9 pr-3 py-2.5 text-sm text-[#111827] placeholder:text-[#9ca3af] focus:outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="india-email" className="block text-xs font-medium text-[#111827] mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail size={15} className="absolute left-3 top-3 text-[#6b7280]" />
              <input
                id="india-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full bg-[#ffffff] border border-[#d1d5db] focus:border-[#1d4ed8] focus:ring-1 focus:ring-[#1d4ed8] rounded-md pl-9 pr-3 py-2.5 text-sm text-[#111827] placeholder:text-[#9ca3af] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="india-password" className="block text-xs font-medium text-[#111827] mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock size={15} className="absolute left-3 top-3 text-[#6b7280]" />
              <input
                id="india-password"
                type="password"
                required
                minLength={6}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-[#ffffff] border border-[#d1d5db] focus:border-[#1d4ed8] focus:ring-1 focus:ring-[#1d4ed8] rounded-md pl-9 pr-3 py-2.5 text-sm text-[#111827] placeholder:text-[#9ca3af] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !isSupabaseConfigured}
            className="w-full py-2.5 px-4 rounded-md bg-[#1d4ed8] hover:bg-[#1e40af] text-[#ffffff] text-sm font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <span>
              {loading
                ? 'Please wait...'
                : mode === 'signup'
                ? 'Create Candidate Account'
                : 'Sign In'}
            </span>
            <ArrowRight size={15} />
          </button>
        </form>

        {isDev && (
          <div className="pt-4 border-t border-[#e5e7eb] space-y-2.5">
            <p className="text-xs text-[#4b5563]">
              Local development mode: sign in with a test CTET candidate session.
            </p>
            <button
              type="button"
              onClick={handleDevCandidateLogin}
              className="w-full py-2 px-3 rounded-md bg-[#fafaf8] hover:bg-[#f3f4f6] border border-[#d1d5db] text-xs font-medium text-[#111827] transition-colors"
            >
              Continue as Local Candidate (Dev)
            </button>
          </div>
        )}
      </main>

      <footer className="w-full max-w-md mx-auto pt-4 border-t border-[#e5e7eb] flex items-center justify-between text-xs text-[#6b7280]">
        <span>CBSE CTET Paper I &amp; Paper II</span>
        <Link href="/" className="hover:text-[#111827] transition-colors">
          Switch Region
        </Link>
      </footer>
    </div>
  );
}

export default function IndiaLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#fafaf8]" />}>
      <IndiaLoginForm />
    </Suspense>
  );
}
