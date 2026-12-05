-- =====================================================
-- ROLLBACK for supabase/migrations/20261120_security_hardening.sql
--
-- Kept outside supabase/migrations/ on purpose so it is never applied automatically.
-- Run manually, in one transaction, only if the hardening migration must be undone.
-- It restores the exact pre-migration state captured in the local rehearsal:
--   * removes the protected-column trigger and its function,
--   * restores PUBLIC/anon EXECUTE on the two legacy helpers and has_active_enrollment's
--     original (unset) search_path,
--   * restores the anonymous SELECT (listing) policies on the thumbnails/promotions buckets
--     and removes "Admin Access Thumbnails",
--   * drops the failed-login lookup index.
-- No table data is touched.
--
-- IMPORTANT: after this rollback students can again change protected columns on their own
-- profile row (is_active, session lock, must_change_password, email). Keep the application
-- version that writes must_change_password with the service role either way; it works with
-- and without the migration.
-- =====================================================

BEGIN;

-- 1. Protected profile columns
DROP TRIGGER IF EXISTS profiles_guard_protected_columns ON public.profiles;
DROP FUNCTION IF EXISTS public.guard_profile_protected_columns();

-- 2. Legacy SECURITY DEFINER helpers (pre-migration ACL: PUBLIC, anon, authenticated, service_role)
DO $$
BEGIN
  IF to_regprocedure('public.has_active_enrollment(uuid)') IS NOT NULL THEN
    ALTER FUNCTION public.has_active_enrollment(uuid) RESET search_path;
    GRANT EXECUTE ON FUNCTION public.has_active_enrollment(uuid) TO PUBLIC, anon;
  END IF;

  IF to_regprocedure('public.has_valid_enrollment(uuid, uuid, date)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.has_valid_enrollment(uuid, uuid, date) TO PUBLIC, anon;
  END IF;
END;
$$;

-- 3. Storage listing policies (as created by 20260328_storage_buckets.sql and 20260502_promotional_popups.sql)
DROP POLICY IF EXISTS "Admin Access Thumbnails" ON storage.objects;

DROP POLICY IF EXISTS "Public Access Thumbnails" ON storage.objects;
CREATE POLICY "Public Access Thumbnails"
ON storage.objects FOR SELECT
USING ( bucket_id = 'thumbnails' );

DROP POLICY IF EXISTS "Public Access Promotions" ON storage.objects;
CREATE POLICY "Public Access Promotions"
ON storage.objects FOR SELECT
USING ( bucket_id = 'promotions' );

-- 4. Failed-login lookup index
DROP INDEX IF EXISTS public.idx_audit_logs_login_failures;

COMMIT;
