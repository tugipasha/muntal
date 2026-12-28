-- ============================================================================
-- MUNTAL Applications Database & Strict Row Level Security (Supabase / Postgres)
-- Safe to re-run (idempotent). Run once in Supabase -> SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Admin allowlist table (only managed from Supabase SQL Editor / Dashboard)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email      text NOT NULL UNIQUE,
  role       text NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'super_admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 2. Applications table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.applications (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_type text NOT NULL CHECK (
    application_type IN ('delegate', 'delegation', 'chairboard', 'press', 'administrative')
  ),
  applicant_name   text NOT NULL DEFAULT '' CHECK (char_length(applicant_name) <= 200),
  applicant_email  text NOT NULL DEFAULT '' CHECK (char_length(applicant_email) <= 200),
  applicant_school text NOT NULL DEFAULT '' CHECK (char_length(applicant_school) <= 200),
  payload          jsonb NOT NULL,
  status           text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'reviewing', 'accepted', 'waitlisted', 'rejected')
  ),
  admin_notes      text NOT NULL DEFAULT '' CHECK (char_length(admin_notes) <= 4000),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  updated_by       uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Indexes for fast track & status filtering and chronological sorting
CREATE INDEX IF NOT EXISTS idx_applications_created_at
  ON public.applications (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_applications_type_created_at
  ON public.applications (application_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_applications_status_created_at
  ON public.applications (status, created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. Strict payload validator (matches src/api.js & src/apply.js verbatim)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.applications_payload_valid(p_type text, p_payload jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_allowed_keys  text[];
  v_required_keys text[];
  v_key           text;
  v_val           jsonb;
  v_str           text;
  v_email         text;
  v_email_key     text;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RETURN false;
  END IF;

  -- Hard upper bound on serialized JSON payload size (32 KiB)
  IF octet_length(p_payload::text) > 32768 THEN
    RETURN false;
  END IF;

  CASE p_type
    WHEN 'delegate' THEN
      v_allowed_keys := ARRAY[
        'application_type', 'name_surname', 'email', 'phone', 'date_of_birth',
        'school', 'grade', 'experiences', 'first_committee_preference',
        'second_committee_preference', 'third_committee_preference',
        'motivation_letter', 'references'
      ];
      v_required_keys := ARRAY[
        'name_surname', 'email', 'phone', 'date_of_birth', 'school', 'grade',
        'experiences', 'first_committee_preference',
        'second_committee_preference', 'third_committee_preference',
        'motivation_letter'
      ];
      v_email_key := 'email';

    WHEN 'delegation' THEN
      v_allowed_keys := ARRAY[
        'application_type', 'head_delegate_full_name', 'head_delegate_email',
        'head_delegate_phone', 'head_delegate_date_of_birth',
        'first_committee_preference', 'second_committee_preference',
        'third_committee_preference', 'experiences', 'additional_info',
        'references'
      ];
      v_required_keys := ARRAY[
        'head_delegate_full_name', 'head_delegate_email',
        'head_delegate_phone', 'head_delegate_date_of_birth',
        'first_committee_preference', 'second_committee_preference',
        'third_committee_preference', 'experiences'
      ];
      v_email_key := 'head_delegate_email';

    WHEN 'chairboard' THEN
      v_allowed_keys := ARRAY[
        'application_type', 'full_name', 'email', 'phone', 'date_of_birth',
        'school_name', 'grade_level', 'preferred_role',
        'first_committee_preference', 'second_committee_preference',
        'third_committee_preference', 'experiences', 'chairing_style',
        'motivation_letter', 'references'
      ];
      v_required_keys := ARRAY[
        'full_name', 'email', 'phone', 'date_of_birth', 'school_name',
        'grade_level', 'preferred_role', 'first_committee_preference',
        'second_committee_preference', 'third_committee_preference',
        'experiences', 'chairing_style', 'motivation_letter'
      ];
      v_email_key := 'email';

    WHEN 'press' THEN
      v_allowed_keys := ARRAY[
        'application_type', 'full_name', 'gender', 'email', 'phone',
        'id_address', 'birthday', 'school_name', 'grade',
        'lens_information', 'camera_model', 'past_experiences',
        'reference', 'additional_info'
      ];
      v_required_keys := ARRAY[
        'full_name', 'gender', 'email', 'phone', 'id_address', 'birthday',
        'school_name', 'grade', 'lens_information', 'camera_model',
        'past_experiences'
      ];
      v_email_key := 'email';

    WHEN 'administrative' THEN
      v_allowed_keys := ARRAY[
        'application_type', 'full_name', 'gender', 'email', 'phone',
        'date_of_birth', 'school_name', 'grade_level',
        'chair_or_delegate_problem_response', 'can_stay_until_late_hours',
        'experiences', 'motivation_letter', 'additional_info'
      ];
      v_required_keys := ARRAY[
        'full_name', 'gender', 'email', 'phone', 'date_of_birth',
        'school_name', 'grade_level', 'chair_or_delegate_problem_response',
        'can_stay_until_late_hours', 'experiences', 'motivation_letter'
      ];
      v_email_key := 'email';

    ELSE
      RETURN false;
  END CASE;

  -- Every supplied key must be allowlisted and strictly a bounded string
  FOR v_key, v_val IN SELECT key, value FROM jsonb_each(p_payload) LOOP
    IF NOT (v_key = ANY(v_allowed_keys)) THEN
      RETURN false;
    END IF;
    IF jsonb_typeof(v_val) <> 'string' THEN
      RETURN false;
    END IF;
    IF char_length(v_val #>> '{}') > 4000 THEN
      RETURN false;
    END IF;
  END LOOP;

  -- If application_type is included inside payload, it must match the column
  IF (p_payload ? 'application_type') AND (p_payload->>'application_type') <> p_type THEN
    RETURN false;
  END IF;

  -- All required fields must exist and be non-empty after trim
  FOREACH v_key IN ARRAY v_required_keys LOOP
    v_str := btrim(COALESCE(p_payload->>v_key, ''));
    IF v_str = '' THEN
      RETURN false;
    END IF;
  END LOOP;

  -- Email sanity validation
  v_email := btrim(COALESCE(p_payload->>v_email_key, ''));
  IF char_length(v_email) > 200 OR v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' THEN
    RETURN false;
  END IF;

  RETURN true;
END;
$$;

-- Add CHECK constraint idempotently
ALTER TABLE public.applications
  DROP CONSTRAINT IF EXISTS chk_applications_payload_valid;

ALTER TABLE public.applications
  ADD CONSTRAINT chk_applications_payload_valid
  CHECK (public.applications_payload_valid(application_type, payload));

-- ----------------------------------------------------------------------------
-- 4. Server-side admin check helper (SECURITY DEFINER avoids RLS recursion)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE user_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Triggers: server-authoritative metadata on INSERT & immutability on UPDATE
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.normalize_application_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.id := gen_random_uuid();
  NEW.status := 'pending';
  NEW.admin_notes := '';
  NEW.created_at := now();
  NEW.updated_at := now();
  NEW.updated_by := NULL;

  NEW.applicant_name := left(btrim(COALESCE(
    NEW.payload->>'name_surname',
    NEW.payload->>'head_delegate_full_name',
    NEW.payload->>'full_name',
    ''
  )), 200);

  NEW.applicant_email := left(btrim(COALESCE(
    NEW.payload->>'email',
    NEW.payload->>'head_delegate_email',
    ''
  )), 200);

  NEW.applicant_school := left(btrim(COALESCE(
    NEW.payload->>'school',
    NEW.payload->>'school_name',
    ''
  )), 200);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_applications_normalize_insert ON public.applications;
CREATE TRIGGER trg_applications_normalize_insert
  BEFORE INSERT ON public.applications
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_application_insert();

CREATE OR REPLACE FUNCTION public.protect_application_immutable_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.id               := OLD.id;
  NEW.application_type := OLD.application_type;
  NEW.applicant_name   := OLD.applicant_name;
  NEW.applicant_email  := OLD.applicant_email;
  NEW.applicant_school := OLD.applicant_school;
  NEW.payload          := OLD.payload;
  NEW.created_at       := OLD.created_at;
  NEW.updated_at       := now();
  NEW.updated_by       := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_applications_protect_update ON public.applications;
CREATE TRIGGER trg_applications_protect_update
  BEFORE UPDATE ON public.applications
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_application_immutable_fields();

-- ----------------------------------------------------------------------------
-- 6. Strict Least-Privilege Grants & Forced Row Level Security
-- ----------------------------------------------------------------------------
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users FORCE ROW LEVEL SECURITY;

ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applications FORCE ROW LEVEL SECURITY;

-- Wipe default grants
REVOKE ALL ON TABLE public.admin_users FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.applications FROM PUBLIC, anon, authenticated;

-- admin_users: authenticated users can only check their own admin membership
GRANT SELECT ON TABLE public.admin_users TO authenticated;

DROP POLICY IF EXISTS admin_users_select_self ON public.admin_users;
CREATE POLICY admin_users_select_self
  ON public.admin_users
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- applications: public visitors (anon / authenticated) can ONLY INSERT (never read!)
GRANT INSERT (application_type, payload) ON TABLE public.applications TO anon, authenticated;

-- authenticated admins can SELECT, UPDATE only (status, admin_notes), DELETE
GRANT SELECT ON TABLE public.applications TO authenticated;
GRANT UPDATE (status, admin_notes) ON TABLE public.applications TO authenticated;
GRANT DELETE ON TABLE public.applications TO authenticated;

DROP POLICY IF EXISTS applications_public_insert ON public.applications;
CREATE POLICY applications_public_insert
  ON public.applications
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    public.applications_payload_valid(application_type, payload)
  );

DROP POLICY IF EXISTS applications_admin_select ON public.applications;
CREATE POLICY applications_admin_select
  ON public.applications
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS applications_admin_update ON public.applications;
CREATE POLICY applications_admin_update
  ON public.applications
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS applications_admin_delete ON public.applications;
CREATE POLICY applications_admin_delete
  ON public.applications
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- ============================================================================
-- 7. ADD YOUR FIRST ADMIN (run this AFTER creating your user in Auth -> Users)
-- Replace 'SENIN_MAIL@ORNEK.COM' with your exact Supabase Auth user email.
-- ============================================================================
-- INSERT INTO public.admin_users (user_id, email, role)
-- SELECT id, email, 'super_admin'
-- FROM auth.users
-- WHERE email = 'SENIN_MAIL@ORNEK.COM'
-- ON CONFLICT (user_id) DO NOTHING;
