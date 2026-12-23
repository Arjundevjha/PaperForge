'use client';

import React, { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Lock, Mail, AlertCircle, ArrowRight, ShieldCheck, ShieldAlert, User } from 'lucide-react';
import { createClient } from '../../lib/supabase/client';

function resolveSafeInternalRedirect(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/login')) {
    return '/dashboard';
  }
  return raw;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = resolveSafeInternalRedirect(searchParams.get('redirectTo'));
  const urlError = searchParams.get('error');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);

  const supabase = createClient();
  const isSupabaseConfigured = Boolean(supabase);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!isSupabaseConfigured || !supabase) {
      setErrorMsg(
        'Supabase Authentication is required to sign in. Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in your environment.'
      );
      return;
    }

    if (!email.trim() || !password.trim()) {
      setErrorMsg('Please enter both email and password.');
      return;
    }

    setLoading(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) throw error;

      router.push(redirectTo);
      router.refresh();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Authentication failed. Please verify your credentials.';
      setErrorMsg(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-chassis text-[#dee2f1] flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md bg-surface-1 border border-border-subdued rounded-lg p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
              <rect width="40" height="40" rx="8" fill="#111827" />
              <path
                d="M11 9H23L29 15V31H11V9Z"
                stroke="#00E5FF"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="#0c131d"
              />
              <path
                d="M23 9V15H29"
                stroke="#00E5FF"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path d="M16 19H24" stroke="#94A3B8" strokeWidth="1.8" strokeLinecap="round" />
              <path d="M16 23H24" stroke="#94A3B8" strokeWidth="1.8" strokeLinecap="round" />
              <path d="M16 27H21" stroke="#00E5FF" strokeWidth="1.8" strokeLinecap="round" />
              <circle cx="28" cy="28" r="3" fill="#00E5FF" />
            </svg>
          </div>

          <h1 className="text-xl font-semibold text-[#f1f5f9] tracking-tight">PaperForge Admin &amp; Educator</h1>
          <p className="text-xs text-[#94a3b8]">
            Private sign-in for authorized accounts only
          </p>
        </div>

        {!isSupabaseConfigured && (
          <div className="p-4 rounded-lg bg-surface-2 border border-border-subdued space-y-3">
            <div className="flex items-center gap-1.5 text-primary-cyan font-semibold text-xs">
              <ShieldAlert size={15} />
              <span>Supabase Not Configured in .env.local</span>
            </div>
            <p className="text-[11px] leading-relaxed text-[#94a3b8]">
              To connect cloud authentication, add your credentials to{' '}
              <code className="font-mono bg-black/40 px-1 py-0.5 rounded text-white">apps/web/.env.local</code>.
            </p>
            <div className="pt-2.5 border-t border-border-subdued space-y-2">
              <div className="text-[11px] text-[#94a3b8]">Local Development Access</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    document.cookie = 'paperforge_dev_role=ADMIN; path=/; max-age=86400; SameSite=Lax';
                    window.location.href = '/dashboard';
                  }}
                  className="w-full py-2 px-3 rounded bg-primary-cyan text-[#090e18] text-xs font-semibold hover:bg-primary-hover transition-colors text-center flex items-center justify-center gap-1.5"
                >
                  <ShieldCheck size={13} />
                  <span>Enter as Admin</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    document.cookie = 'paperforge_dev_role=TEACHER; path=/; max-age=86400; SameSite=Lax';
                    window.location.href = '/sg';
                  }}
                  className="w-full py-2 px-3 rounded bg-surface-3 text-[#f1f5f9] text-xs font-semibold hover:bg-surface-2 border border-border-subdued transition-colors text-center flex items-center justify-center gap-1.5"
                >
                  <User size={13} />
                  <span>Enter as Teacher</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {urlError === 'supabase_not_configured' && isSupabaseConfigured && (
          <div className="p-3 rounded bg-status-warning/10 border border-status-warning/40 text-xs text-status-warning flex items-center gap-2">
            <AlertCircle size={15} />
            <span>Please sign in with your authorized account.</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded bg-status-error/10 border border-status-error/40 text-xs text-status-error flex items-center gap-2">
            <AlertCircle size={15} className="flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="admin-email" className="block text-xs text-[#94a3b8] mb-1.5">
              Account Email
            </label>
            <div className="relative">
              <Mail size={15} className="absolute left-3 top-2.5 text-[#94a3b8]" />
              <input
                id="admin-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@paperforge.sg"
                className="w-full bg-surface-2 border border-border-subdued focus:border-primary-cyan rounded-lg pl-9 pr-3 py-2 text-xs text-[#f1f5f9] focus:outline-none transition-colors"
              />
            </div>
          </div>

          <div>
            <label htmlFor="admin-password" className="block text-xs text-[#94a3b8] mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock size={15} className="absolute left-3 top-2.5 text-[#94a3b8]" />
              <input
                id="admin-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full bg-surface-2 border border-border-subdued focus:border-primary-cyan rounded-lg pl-9 pr-3 py-2 text-xs text-[#f1f5f9] focus:outline-none transition-colors"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || !isSupabaseConfigured}
            className="w-full mt-2 py-2.5 rounded-lg bg-primary-cyan hover:bg-primary-hover text-[#090e18] text-xs font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <span>
              {loading
                ? 'Signing in...'
                : !isSupabaseConfigured
                ? 'Supabase Configuration Required'
                : 'Sign In'}
            </span>
            <ArrowRight size={14} />
          </button>
        </form>

        <div className="pt-4 border-t border-border-subdued text-center text-[11px] text-[#64748b]">
          Restricted access. Accounts are provisioned by an administrator.
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-chassis" />}>
      <LoginForm />
    </Suspense>
  );
}
