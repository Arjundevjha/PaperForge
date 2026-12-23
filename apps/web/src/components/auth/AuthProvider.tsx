'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ALLOWED_ADMIN_EMAIL, UserProfile, UserRole } from '@paperforge/shared';
import { createClient } from '../../lib/supabase/client';

interface AuthContextType {
  user: UserProfile | null;
  role: UserRole | null;
  isAdmin: boolean;
  isTeacher: boolean;
  isCandidate: boolean;
  isLoading: boolean;
  isSupabaseConfigured: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  role: null,
  isAdmin: false,
  isTeacher: false,
  isCandidate: false,
  isLoading: true,
  isSupabaseConfigured: false,
  signOut: async () => {},
});

function readClientDevRole(): UserRole | null {
  if (typeof document === 'undefined' || process.env.NODE_ENV !== 'development') {
    return null;
  }
  const raw = document.cookie
    .split('; ')
    .find((row) => row.startsWith('paperforge_dev_role='))
    ?.split('=')[1];

  if (raw === 'ADMIN' || raw === 'TEACHER' || raw === 'CANDIDATE') {
    return raw;
  }
  return null;
}

function buildClientDevProfile(role: UserRole): UserProfile {
  const adminEmail = (process.env.ADMIN_DEFAULT_EMAIL || ALLOWED_ADMIN_EMAIL).toLowerCase();
  if (role === 'ADMIN') {
    return {
      id: 'dev-admin-01',
      email: adminEmail,
      name: 'Local Admin (Dev)',
      role: 'ADMIN',
    };
  }
  if (role === 'TEACHER') {
    return {
      id: 'dev-teacher-01',
      email: 'teacher@paperforge.local',
      name: 'Local Teacher (Dev)',
      role: 'TEACHER',
    };
  }
  return {
    id: 'dev-candidate-01',
    email: 'candidate@paperforge.in',
    name: 'Local Candidate (Dev)',
    role: 'CANDIDATE',
  };
}

function resolveClientRole(email: string | null | undefined, dbRole: string | null | undefined): UserRole {
  const adminEmail = (process.env.ADMIN_DEFAULT_EMAIL || ALLOWED_ADMIN_EMAIL).trim().toLowerCase();
  const normalizedEmail = email?.trim().toLowerCase() ?? '';
  if (normalizedEmail && normalizedEmail === adminEmail) {
    return 'ADMIN';
  }
  const normalizedDbRole = dbRole?.trim().toUpperCase();
  if (normalizedDbRole === 'TEACHER' || normalizedDbRole === 'ADMIN') {
    return 'TEACHER';
  }
  return 'CANDIDATE';
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isConfigured, setIsConfigured] = useState<boolean>(false);

  useEffect(() => {
    const devRole = readClientDevRole();
    const supabase = createClient();

    if (devRole) {
      setIsConfigured(Boolean(supabase));
      setUser(buildClientDevProfile(devRole));
      setIsLoading(false);
      return;
    }

    if (!supabase) {
      setIsConfigured(false);
      setUser(null);
      setIsLoading(false);
      return;
    }

    setIsConfigured(true);

    const resolveUserProfile = async (sbUser: {
      id: string;
      email?: string | null;
      user_metadata?: Record<string, unknown>;
    }): Promise<UserProfile> => {
      let dbRole: string | null = null;
      try {
        const { data } = await supabase
          .from('users')
          .select('role')
          .eq('id', sbUser.id)
          .maybeSingle();
        if (data && typeof data.role === 'string') {
          dbRole = data.role;
        }
      } catch {
        dbRole = null;
      }

      const role = resolveClientRole(sbUser.email, dbRole);

      return {
        id: sbUser.id,
        email: sbUser.email || '',
        name:
          (typeof sbUser.user_metadata?.full_name === 'string' && sbUser.user_metadata.full_name) ||
          sbUser.email?.split('@')[0] ||
          'User',
        role,
        avatarUrl:
          typeof sbUser.user_metadata?.avatar_url === 'string'
            ? sbUser.user_metadata.avatar_url
            : undefined,
      };
    };

    let active = true;

    supabase.auth.getUser().then(async ({ data: { user: sbUser }, error }) => {
      if (!active) return;
      if (!error && sbUser) {
        const profile = await resolveUserProfile(sbUser);
        if (active) setUser(profile);
      } else {
        setUser(null);
      }
      if (active) setIsLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        resolveUserProfile(session.user).then((profile) => {
          if (active) {
            setUser(profile);
            setIsLoading(false);
          }
        });
      } else if (active) {
        setUser(null);
        setIsLoading(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleSignOut = async () => {
    const previousRole = user?.role;
    if (typeof document !== 'undefined') {
      document.cookie = 'paperforge_dev_role=; path=/; max-age=0;';
    }
    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    router.push(previousRole === 'CANDIDATE' ? '/india/login' : '/login');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        role: user?.role || null,
        isAdmin: user?.role === 'ADMIN',
        isTeacher: user?.role === 'TEACHER',
        isCandidate: user?.role === 'CANDIDATE',
        isLoading,
        isSupabaseConfigured: isConfigured,
        signOut: handleSignOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
