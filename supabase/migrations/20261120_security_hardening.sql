-- =====================================================
-- MIGRATION: SECURITY HARDENING
-- Date: 2026-11-20
--
-- APPLY ONLY AFTER the matching application code is deployed. That code writes
-- `must_change_password` with the service role instead of the student's own session;
-- applying this first would make the student change-password step fail to clear the flag.
--
-- 1. Students can no longer change protected columns on their own profile row
--    (is_active, role, must_change_password, session lock, UA hash, email).
--    full_name and phone remain editable from the profile page.
-- 2. Lock down two legacy SECURITY DEFINER helpers (not used by the app or any policy).
-- 3. Stop anonymous LISTING of the public thumbnails/promotions buckets. Public file URLs
--    keep working: public buckets serve objects without a SELECT policy.
-- 4. Index for the per-email failed-login throttle (audit_logs lookups).
-- Nothing here changes which recordings or materials a student can access.
-- =====================================================


-- -----------------------------------------------------
-- 1. Protected profile columns
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_profile_protected_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  jwt_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  );
BEGIN
  -- Service role (server code), database owners / SQL editor (no JWT), and admins are trusted.
  IF jwt_role IS NULL OR jwt_role = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.is_active IS DISTINCT FROM OLD.is_active
     OR NEW.must_change_password IS DISTINCT FROM OLD.must_change_password
     OR NEW.current_session_lock IS DISTINCT FROM OLD.current_session_lock
     OR NEW.current_session_user_agent_hash IS DISTINCT FROM OLD.current_session_user_agent_hash
     OR NEW.email IS DISTINCT FROM OLD.email
  THEN
    RAISE EXCEPTION 'Not allowed to change protected profile fields'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_guard_protected_columns ON public.profiles;
CREATE TRIGGER profiles_guard_protected_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_protected_columns();

REVOKE EXECUTE ON FUNCTION public.guard_profile_protected_columns() FROM PUBLIC, anon, authenticated;


-- -----------------------------------------------------
-- 2. Legacy SECURITY DEFINER helpers
-- -----------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('public.has_active_enrollment(uuid)') IS NOT NULL THEN
    ALTER FUNCTION public.has_active_enrollment(uuid) SET search_path = public;
    REVOKE EXECUTE ON FUNCTION public.has_active_enrollment(uuid) FROM PUBLIC, anon;
  END IF;

  IF to_regprocedure('public.has_valid_enrollment(uuid, uuid, date)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.has_valid_enrollment(uuid, uuid, date) FROM PUBLIC, anon;
  END IF;
END;
$$;


-- -----------------------------------------------------
-- 3. Public buckets: no anonymous listing
-- -----------------------------------------------------
DROP POLICY IF EXISTS "Public Access Thumbnails" ON storage.objects;
DROP POLICY IF EXISTS "Public Access Promotions" ON storage.objects;

-- Admins keep full access to thumbnails (promotions already has "Admin Access Promotions").
DROP POLICY IF EXISTS "Admin Access Thumbnails" ON storage.objects;
CREATE POLICY "Admin Access Thumbnails"
ON storage.objects FOR ALL
TO authenticated
USING ( bucket_id = 'thumbnails' AND public.is_admin() )
WITH CHECK ( bucket_id = 'thumbnails' AND public.is_admin() );


-- -----------------------------------------------------
-- 4. Failed-login throttle lookup
-- -----------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_audit_logs_login_failures
  ON public.audit_logs (actor_email, created_at DESC)
  WHERE action = 'USER_LOGIN_FAILED';
