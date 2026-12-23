-- ==============================================================================
-- PaperForge — Enable B2C Candidate Sign-ups & Tighten public.users RLS
-- Replaces legacy single-email handle_new_user() gate with role-safe B2C trigger
-- and adds SELECT-only self-read + admin-only write RLS on public.users.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  user_full_name TEXT;
  assigned_role TEXT;
BEGIN
  user_full_name := COALESCE(
    NULLIF(TRIM(new.raw_user_meta_data->>'full_name'), ''),
    NULLIF(SPLIT_PART(COALESCE(new.email, ''), '@', 1), ''),
    'PaperForge User'
  );

  IF LOWER(COALESCE(new.email, '')) = 'arjundevjha111@gmail.com' THEN
    assigned_role := 'ADMIN';
  ELSE
    assigned_role := 'CANDIDATE';
  END IF;

  INSERT INTO public.users (id, email, name, role, avatar_url, created_at, updated_at)
  VALUES (
    new.id::TEXT,
    new.email,
    user_full_name,
    assigned_role,
    new.raw_user_meta_data->>'avatar_url',
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    name = EXCLUDED.name,
    role = CASE
      WHEN LOWER(COALESCE(EXCLUDED.email, '')) = 'arjundevjha111@gmail.com' THEN 'ADMIN'
      ELSE public.users.role
    END,
    avatar_url = EXCLUDED.avatar_url,
    updated_at = NOW();

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT OR UPDATE ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Row-Level Security on public.users:
-- Authenticated users may only SELECT their own row; only ADMINs may mutate.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own profile" ON public.users;
CREATE POLICY "Users can read own profile"
  ON public.users FOR SELECT
  TO authenticated
  USING (id = auth.uid()::text OR public.is_admin());

DROP POLICY IF EXISTS "Admins can manage users" ON public.users;
CREATE POLICY "Admins can manage users"
  ON public.users FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
