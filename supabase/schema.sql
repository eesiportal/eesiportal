/* ============================================================
   EESI Elevators Inc. — Complete Supabase PostgreSQL Schema
   Aligned 100% with frontend queries, RPCs, Storage & Realtime
   Safe to paste and run directly in Supabase SQL Editor
   ============================================================ */

CREATE EXTENSION IF NOT EXISTS pgcrypto;

/* 1. PROFILES & ROLES */
CREATE TABLE IF NOT EXISTS public.profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT,
  id_no TEXT,
  address TEXT,
  team TEXT,
  phone TEXT,
  area TEXT,
  avatar_url TEXT,
  cover_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  app_role TEXT NOT NULL DEFAULT 'employee'
    CHECK (app_role IN ('admin', 'representative', 'technician', 'employee')),
  approval_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (approval_status IN ('pending', 'approved', 'rejected', 'declined')),
  area TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.registration_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  requested_role TEXT NOT NULL DEFAULT 'employee',
  id_no TEXT,
  address TEXT,
  team TEXT,
  phone TEXT,
  area TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id)
);

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS full_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS id_no TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS team TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS area TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cover_url TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.user_roles ADD COLUMN IF NOT EXISTS app_role TEXT NOT NULL DEFAULT 'employee';
ALTER TABLE public.user_roles ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE public.user_roles ADD COLUMN IF NOT EXISTS area TEXT;
ALTER TABLE public.user_roles ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.user_roles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.registration_requests ADD COLUMN IF NOT EXISTS requested_role TEXT NOT NULL DEFAULT 'employee';
ALTER TABLE public.registration_requests ADD COLUMN IF NOT EXISTS id_no TEXT;
ALTER TABLE public.registration_requests ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE public.registration_requests ADD COLUMN IF NOT EXISTS team TEXT;
ALTER TABLE public.registration_requests ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.registration_requests ADD COLUMN IF NOT EXISTS area TEXT;
ALTER TABLE public.registration_requests ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE public.registration_requests ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.registration_requests ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
BEGIN
  DELETE FROM public.registration_requests a
  USING public.registration_requests b
  WHERE a.user_id = b.user_id
    AND a.ctid < b.ctid;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.registration_requests'::regclass
      AND contype IN ('u', 'p')
      AND conname = 'registration_requests_user_id_key'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_index i
    JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
    WHERE i.indrelid = 'public.registration_requests'::regclass
      AND i.indisunique
      AND array_length(i.indkey, 1) = 1
      AND a.attname = 'user_id'
  ) THEN
    ALTER TABLE public.registration_requests ADD CONSTRAINT registration_requests_user_id_key UNIQUE (user_id);
  END IF;
END $$;

ALTER TABLE public.user_roles DROP CONSTRAINT IF EXISTS user_roles_approval_status_check;
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_approval_status_check CHECK (approval_status IN ('pending', 'approved', 'rejected', 'declined'));
ALTER TABLE public.registration_requests DROP CONSTRAINT IF EXISTS registration_requests_status_check;
ALTER TABLE public.registration_requests ADD CONSTRAINT registration_requests_status_check CHECK (status IN ('pending', 'approved', 'rejected', 'declined'));

/* 2. OPERATIONS TABLES */
CREATE TABLE IF NOT EXISTS public.announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  author_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.announcements ADD COLUMN IF NOT EXISTS author_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.announcements ADD COLUMN IF NOT EXISTS author_name TEXT;

CREATE TABLE IF NOT EXISTS public.sites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  address TEXT,
  city TEXT,
  region TEXT DEFAULT 'Visayas',
  thumbnail_url TEXT,
  status TEXT NOT NULL DEFAULT 'Operational',
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.sites ADD COLUMN IF NOT EXISTS city TEXT;
ALTER TABLE public.sites ADD COLUMN IF NOT EXISTS region TEXT DEFAULT 'Visayas';
ALTER TABLE public.sites ADD COLUMN IF NOT EXISTS thumbnail_url TEXT;
ALTER TABLE public.sites ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'Operational';
ALTER TABLE public.sites ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;
ALTER TABLE public.sites ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;

CREATE TABLE IF NOT EXISTS public.site_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  unit_name TEXT NOT NULL,
  unit_type TEXT NOT NULL DEFAULT 'elevator',
  status TEXT NOT NULL DEFAULT 'Operational',
  brand_model TEXT,
  serial_no TEXT,
  capacity_floors TEXT,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);
ALTER TABLE public.site_units ADD COLUMN IF NOT EXISTS brand_model TEXT;
ALTER TABLE public.site_units ADD COLUMN IF NOT EXISTS serial_no TEXT;
ALTER TABLE public.site_units ADD COLUMN IF NOT EXISTS capacity_floors TEXT;
ALTER TABLE public.site_units ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.site_units ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.site_units ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.site_units ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.touch_site_units_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_site_units_updated_at ON public.site_units;
CREATE TRIGGER trg_site_units_updated_at
  BEFORE UPDATE ON public.site_units
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_site_units_updated_at();

CREATE TABLE IF NOT EXISTS public.schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  region TEXT,
  scheduled_date DATE,
  scheduled_time TEXT,
  time_in TEXT,
  time_out TEXT,
  priority TEXT NOT NULL DEFAULT 'Normal',
  notes TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);
ALTER TABLE public.schedules ADD COLUMN IF NOT EXISTS region TEXT;
ALTER TABLE public.schedules ADD COLUMN IF NOT EXISTS scheduled_date DATE;
ALTER TABLE public.schedules ADD COLUMN IF NOT EXISTS scheduled_time TEXT;
ALTER TABLE public.schedules ADD COLUMN IF NOT EXISTS time_in TEXT;
ALTER TABLE public.schedules ADD COLUMN IF NOT EXISTS time_out TEXT;
ALTER TABLE public.schedules ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'Normal';
ALTER TABLE public.schedules ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.schedules ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.schedules ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.schedules ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.touch_schedules_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_schedules_updated_at ON public.schedules;
CREATE TRIGGER trg_schedules_updated_at
  BEFORE UPDATE ON public.schedules
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_schedules_updated_at();

CREATE TABLE IF NOT EXISTS public.service_delivery_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_type TEXT NOT NULL DEFAULT 'service'
    CHECK (report_type IN ('service', 'delivery')),
  site_id UUID REFERENCES public.sites(id) ON DELETE SET NULL,
  report_date DATE NOT NULL DEFAULT CURRENT_DATE,
  title TEXT NOT NULL,
  details TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pms_checklist_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id UUID REFERENCES public.sites(id) ON DELETE SET NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  unit_type TEXT NOT NULL DEFAULT 'elevator'
    CHECK (unit_type IN ('elevator', 'escalator')),
  checklist_date DATE NOT NULL DEFAULT CURRENT_DATE,
  items_passed INTEGER NOT NULL DEFAULT 0,
  items_total INTEGER NOT NULL DEFAULT 0,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dtr_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  work_date DATE NOT NULL DEFAULT CURRENT_DATE,
  location TEXT,
  job TEXT,
  time_in TEXT,
  time_out TEXT,
  overtime_approved BOOLEAN NOT NULL DEFAULT TRUE,
  approved_by TEXT,
  nightshift_repair BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.dtr_entries ADD COLUMN IF NOT EXISTS approved_by TEXT;
ALTER TABLE public.dtr_entries ADD COLUMN IF NOT EXISTS nightshift_repair BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.dtr_entries ALTER COLUMN overtime_approved SET DEFAULT TRUE;
ALTER TABLE public.dtr_entries ALTER COLUMN location DROP NOT NULL;
ALTER TABLE public.dtr_entries ALTER COLUMN job DROP NOT NULL;
ALTER TABLE public.dtr_entries ALTER COLUMN time_in DROP NOT NULL;
ALTER TABLE public.dtr_entries ALTER COLUMN time_out DROP NOT NULL;

CREATE TABLE IF NOT EXISTS public.dtr_time_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_name TEXT,
  mode TEXT NOT NULL CHECK (mode IN ('time_in', 'time_out')),
  work_date DATE NOT NULL DEFAULT CURRENT_DATE,
  time_24 TEXT,
  time_12 TEXT,
  location TEXT,
  unit TEXT,
  note TEXT,
  ai_summary TEXT,
  image_url TEXT,
  dtr_entry_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.dtr_time_logs ADD COLUMN IF NOT EXISTS sender_name TEXT;
ALTER TABLE public.dtr_time_logs ADD COLUMN IF NOT EXISTS dtr_entry_id TEXT;

CREATE TABLE IF NOT EXISTS public.payslips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  employee_name TEXT NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  dtr_cutoff_start DATE,
  dtr_cutoff_end DATE,
  basic_pay NUMERIC(12,2) NOT NULL DEFAULT 0,
  overtime_hours NUMERIC(8,2) NOT NULL DEFAULT 0,
  overtime_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  night_diff_hours NUMERIC(8,2) NOT NULL DEFAULT 0,
  night_diff_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  allowance NUMERIC(12,2) NOT NULL DEFAULT 0,
  sss NUMERIC(12,2) NOT NULL DEFAULT 0,
  philhealth NUMERIC(12,2) NOT NULL DEFAULT 0,
  pagibig NUMERIC(12,2) NOT NULL DEFAULT 0,
  cash_advance NUMERIC(12,2) NOT NULL DEFAULT 0,
  absent NUMERIC(12,2) NOT NULL DEFAULT 0,
  abuloy NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_earnings NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_deductions NUMERIC(12,2) NOT NULL DEFAULT 0,
  net_pay NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.payslips ADD COLUMN IF NOT EXISTS dtr_cutoff_start DATE;
ALTER TABLE public.payslips ADD COLUMN IF NOT EXISTS dtr_cutoff_end DATE;
ALTER TABLE public.payslips ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.recommendations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  condition TEXT,
  part TEXT NOT NULL,
  reason TEXT,
  site TEXT,
  specific_location TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.recommendations ADD COLUMN IF NOT EXISTS specific_location TEXT;

CREATE TABLE IF NOT EXISTS public.recommendation_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recommendation_id UUID NOT NULL REFERENCES public.recommendations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  comment TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL DEFAULT 'vacation'
    CHECK (leave_type IN ('sick', 'emergency', 'vacation', 'others')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  calendar_days INTEGER NOT NULL DEFAULT 1,
  workdays INTEGER NOT NULL DEFAULT 1,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.leave_requests DROP CONSTRAINT IF EXISTS leave_requests_leave_type_check;
ALTER TABLE public.leave_requests ADD CONSTRAINT leave_requests_leave_type_check CHECK (leave_type IN ('sick', 'emergency', 'vacation', 'others'));
ALTER TABLE public.leave_requests ADD COLUMN IF NOT EXISTS calendar_days INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.leave_requests ADD COLUMN IF NOT EXISTS workdays INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.leave_requests ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE public.leave_requests ADD COLUMN IF NOT EXISTS review_note TEXT;

/* 3. CHAT, REACTIONS, NOTIFICATIONS, TELEMETRY & PUSH */
CREATE TABLE IF NOT EXISTS public.threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL DEFAULT 'direct'
    CHECK (kind IN ('direct', 'group')),
  title TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.threads ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'direct';

CREATE TABLE IF NOT EXISTS public.thread_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL REFERENCES public.threads(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  last_read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(thread_id, user_id)
);
ALTER TABLE public.thread_members ADD COLUMN IF NOT EXISTS last_read_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS public.messages (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  thread_id UUID NOT NULL REFERENCES public.threads(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_name TEXT,
  body TEXT DEFAULT '',
  attachment_url TEXT,
  attachment_name TEXT,
  attachment_type TEXT,
  reply_to_id BIGINT REFERENCES public.messages(id) ON DELETE SET NULL,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  edited_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS sender_name TEXT;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.message_reactions (
  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  message_id BIGINT NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(message_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS public.user_blocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(blocker_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS public.app_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID REFERENCES public.service_delivery_reports(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$
DECLARE
  v_rep_type TEXT;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'app_notifications' AND column_name = 'report_id'
  ) THEN
    SELECT format_type(a.atttypid, a.atttypmod) INTO v_rep_type
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'service_delivery_reports' AND a.attname = 'id' AND NOT a.attisdropped;

    IF v_rep_type IS NOT NULL THEN
      EXECUTE format(
        'ALTER TABLE public.app_notifications ADD COLUMN report_id %s REFERENCES public.service_delivery_reports(id) ON DELETE CASCADE',
        v_rep_type
      );
    ELSE
      ALTER TABLE public.app_notifications ADD COLUMN report_id TEXT;
    END IF;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.approval_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notification_dismissals (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  notice_key TEXT NOT NULL,
  dismissed BOOLEAN NOT NULL DEFAULT TRUE,
  is_read BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, notice_key)
);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT,
  auth TEXT,
  user_agent TEXT,
  platform TEXT NOT NULL DEFAULT 'android',
  sound_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sound_name TEXT NOT NULL DEFAULT 'bright',
  vibration_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  is_installed BOOLEAN NOT NULL DEFAULT FALSE,
  installed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS platform TEXT NOT NULL DEFAULT 'android';
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS sound_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS sound_name TEXT NOT NULL DEFAULT 'bright';
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS vibration_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS is_installed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS installed_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.employee_locations (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.stories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_name TEXT,
  sender_name TEXT,
  media_url TEXT,
  media_type TEXT NOT NULL DEFAULT 'image' CHECK (media_type IN ('image', 'video', 'text')),
  caption TEXT,
  bg_color TEXT DEFAULT '#1e6cf2',
  bg_style TEXT DEFAULT 'linear-gradient(135deg,#1e6cf2,#0d2549)',
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.stories ADD COLUMN IF NOT EXISTS sender_name TEXT;
ALTER TABLE public.stories ADD COLUMN IF NOT EXISTS bg_style TEXT;

/* 4. SECURITY HELPER FUNCTIONS */
CREATE OR REPLACE FUNCTION public.is_approved_user()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND approval_status = 'approved'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND approval_status = 'approved'
      AND app_role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_manager()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND approval_status = 'approved'
      AND app_role IN ('admin', 'representative')
  );
$$;

DROP FUNCTION IF EXISTS public.is_thread_member(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.is_thread_member(BIGINT) CASCADE;
DROP FUNCTION IF EXISTS public.is_thread_member(INTEGER) CASCADE;
DO $$
DECLARE
  v_tid_type TEXT;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod) INTO v_tid_type
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'threads' AND a.attname = 'id' AND NOT a.attisdropped;

  v_tid_type := COALESCE(v_tid_type, 'uuid');

  EXECUTE replace($fn$
    CREATE OR REPLACE FUNCTION public.is_thread_member(p_thread_id __TID_TYPE__)
    RETURNS BOOLEAN
    LANGUAGE SQL
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $body$
      SELECT EXISTS (
        SELECT 1 FROM public.thread_members
        WHERE thread_id = p_thread_id AND user_id = auth.uid()
      );
    $body$;
  $fn$, '__TID_TYPE__', v_tid_type);
END $$;

DROP FUNCTION IF EXISTS public.can_comment_recommendation(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.can_comment_recommendation(BIGINT) CASCADE;
DROP FUNCTION IF EXISTS public.can_comment_recommendation(INTEGER) CASCADE;
DO $$
DECLARE
  v_rec_type TEXT;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod) INTO v_rec_type
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'recommendations' AND a.attname = 'id' AND NOT a.attisdropped;

  v_rec_type := COALESCE(v_rec_type, 'uuid');

  EXECUTE replace($fn$
    CREATE OR REPLACE FUNCTION public.can_comment_recommendation(rec_id __REC_ID_TYPE__)
    RETURNS BOOLEAN
    LANGUAGE SQL
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS $body$
      SELECT EXISTS (
        SELECT 1
        FROM public.recommendations r
        LEFT JOIN public.profiles p ON p.user_id = auth.uid()
        WHERE r.id = rec_id
          AND (
            r.user_id = auth.uid()
            OR public.is_manager()
            OR (
              COALESCE(p.full_name, '') <> ''
              AND (
                COALESCE(r.reason, '') ILIKE ('%' || p.full_name || '%')
                OR COALESCE(r.reason, '') ILIKE ('%@' || p.full_name || '%')
              )
            )
          )
      );
    $body$;
  $fn$, '__REC_ID_TYPE__', v_rec_type);
END $$;

/* 5. RPC FUNCTIONS */
DROP FUNCTION IF EXISTS public.submit_registration_request(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);
CREATE OR REPLACE FUNCTION public.submit_registration_request(
  p_user_id UUID,
  p_full_name TEXT,
  p_email TEXT,
  p_requested_role TEXT DEFAULT 'employee',
  p_id_no TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_team TEXT DEFAULT NULL,
  p_phone TEXT DEFAULT NULL,
  p_area TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT := COALESCE(NULLIF(TRIM(p_full_name), ''), SPLIT_PART(COALESCE(p_email, 'Member'), '@', 1), 'Member');
  v_email TEXT := NULLIF(TRIM(COALESCE(p_email, '')), '');
  v_id_no TEXT := NULLIF(TRIM(COALESCE(p_id_no, '')), '');
  v_address TEXT := NULLIF(TRIM(COALESCE(p_address, '')), '');
  v_team TEXT := NULLIF(TRIM(COALESCE(p_team, '')), '');
  v_phone TEXT := NULLIF(TRIM(COALESCE(p_phone, '')), '');
  v_area TEXT := NULLIF(TRIM(COALESCE(p_area, '')), '');
BEGIN
  IF p_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'User account not found';
  END IF;

  UPDATE public.profiles
  SET
    full_name = v_name,
    email = COALESCE(v_email, email),
    id_no = COALESCE(v_id_no, id_no),
    address = COALESCE(v_address, address),
    team = COALESCE(v_team, team),
    phone = COALESCE(v_phone, phone),
    area = COALESCE(v_area, area),
    updated_at = NOW()
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    INSERT INTO public.profiles (user_id, full_name, email, id_no, address, team, phone, area)
    VALUES (p_user_id, v_name, v_email, v_id_no, v_address, v_team, v_phone, v_area)
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  -- New registrations always start as Employee; Admin/Representative assigns final designation after approval
  INSERT INTO public.user_roles (user_id, app_role, approval_status, area)
  VALUES (p_user_id, 'employee', 'pending', v_area)
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.registration_requests
  SET
    full_name = v_name,
    email = COALESCE(v_email, email, ''),
    requested_role = 'employee',
    id_no = COALESCE(v_id_no, id_no),
    address = COALESCE(v_address, address),
    team = COALESCE(v_team, team),
    phone = COALESCE(v_phone, phone),
    area = COALESCE(v_area, area),
    status = 'pending',
    updated_at = NOW()
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    INSERT INTO public.registration_requests (user_id, full_name, email, requested_role, id_no, address, team, phone, area, status)
    VALUES (p_user_id, v_name, COALESCE(v_email, ''), 'employee', v_id_no, v_address, v_team, v_phone, v_area, 'pending');
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_registration_request(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

DROP FUNCTION IF EXISTS public.save_push_subscription(TEXT, TEXT, TEXT, TEXT);
CREATE OR REPLACE FUNCTION public.save_push_subscription(
  p_endpoint TEXT,
  p_p256dh TEXT DEFAULT NULL,
  p_auth TEXT DEFAULT NULL,
  p_user_agent TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, updated_at)
  VALUES (auth.uid(), p_endpoint, p_p256dh, p_auth, p_user_agent, NOW())
  ON CONFLICT (endpoint) DO UPDATE SET
    user_id = auth.uid(),
    p256dh = COALESCE(EXCLUDED.p256dh, public.push_subscriptions.p256dh),
    auth = COALESCE(EXCLUDED.auth, public.push_subscriptions.auth),
    user_agent = COALESCE(EXCLUDED.user_agent, public.push_subscriptions.user_agent),
    updated_at = NOW();
END;
$$;

DROP FUNCTION IF EXISTS public.register_android_device_prefs(TEXT, BOOLEAN, TEXT, BOOLEAN, BOOLEAN, TEXT);
CREATE OR REPLACE FUNCTION public.register_android_device_prefs(
  p_platform TEXT DEFAULT 'android',
  p_sound_enabled BOOLEAN DEFAULT TRUE,
  p_sound_name TEXT DEFAULT 'bright',
  p_vibration_enabled BOOLEAN DEFAULT TRUE,
  p_is_installed BOOLEAN DEFAULT FALSE,
  p_user_agent TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_endpoint TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;
  v_endpoint := 'device:' || auth.uid()::TEXT || ':' || COALESCE(NULLIF(TRIM(p_platform), ''), 'android');
  INSERT INTO public.push_subscriptions (
    user_id, endpoint, user_agent, platform, sound_enabled, sound_name, vibration_enabled, is_installed, installed_at, updated_at
  )
  VALUES (
    auth.uid(),
    v_endpoint,
    p_user_agent,
    COALESCE(NULLIF(TRIM(p_platform), ''), 'android'),
    COALESCE(p_sound_enabled, TRUE),
    COALESCE(NULLIF(TRIM(p_sound_name), ''), 'bright'),
    COALESCE(p_vibration_enabled, TRUE),
    COALESCE(p_is_installed, FALSE),
    CASE WHEN COALESCE(p_is_installed, FALSE) THEN NOW() ELSE NULL END,
    NOW()
  )
  ON CONFLICT (endpoint) DO UPDATE SET
    user_id = auth.uid(),
    user_agent = COALESCE(EXCLUDED.user_agent, public.push_subscriptions.user_agent),
    platform = EXCLUDED.platform,
    sound_enabled = EXCLUDED.sound_enabled,
    sound_name = EXCLUDED.sound_name,
    vibration_enabled = EXCLUDED.vibration_enabled,
    is_installed = EXCLUDED.is_installed OR public.push_subscriptions.is_installed,
    installed_at = COALESCE(public.push_subscriptions.installed_at, EXCLUDED.installed_at),
    updated_at = NOW();
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_android_device_prefs(TEXT, BOOLEAN, TEXT, BOOLEAN, BOOLEAN, TEXT) TO authenticated;

DROP FUNCTION IF EXISTS public.get_or_create_direct_thread(UUID);
CREATE OR REPLACE FUNCTION public.get_or_create_direct_thread(other_user_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_thread_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT t.id INTO v_thread_id
  FROM public.threads t
  JOIN public.thread_members m1 ON m1.thread_id = t.id AND m1.user_id = auth.uid()
  JOIN public.thread_members m2 ON m2.thread_id = t.id AND m2.user_id = other_user_id
  WHERE t.kind = 'direct'
  LIMIT 1;

  IF v_thread_id IS NOT NULL THEN
    RETURN v_thread_id;
  END IF;

  INSERT INTO public.threads (kind, title)
  VALUES ('direct', NULL)
  RETURNING id INTO v_thread_id;

  INSERT INTO public.thread_members (thread_id, user_id)
  VALUES (v_thread_id, auth.uid()), (v_thread_id, other_user_id)
  ON CONFLICT DO NOTHING;

  RETURN v_thread_id;
END;
$$;

DROP FUNCTION IF EXISTS public.create_group_thread(TEXT, UUID[]);
CREATE OR REPLACE FUNCTION public.create_group_thread(p_title TEXT, p_member_ids UUID[])
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_thread_id UUID;
  v_uid UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  INSERT INTO public.threads (kind, title)
  VALUES ('group', COALESCE(NULLIF(TRIM(p_title), ''), 'Team Chat'))
  RETURNING id INTO v_thread_id;

  INSERT INTO public.thread_members (thread_id, user_id)
  VALUES (v_thread_id, auth.uid())
  ON CONFLICT DO NOTHING;

  IF p_member_ids IS NOT NULL THEN
    FOREACH v_uid IN ARRAY p_member_ids LOOP
      IF v_uid IS NOT NULL THEN
        INSERT INTO public.thread_members (thread_id, user_id)
        VALUES (v_thread_id, v_uid)
        ON CONFLICT DO NOTHING;
      END IF;
    END LOOP;
  END IF;

  RETURN v_thread_id;
END;
$$;

DROP FUNCTION IF EXISTS public.react_to_message(BIGINT, TEXT);
CREATE OR REPLACE FUNCTION public.react_to_message(p_message_id BIGINT, p_emoji TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tid UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  SELECT thread_id INTO v_tid FROM public.messages WHERE id = p_message_id;
  IF v_tid IS NULL OR NOT public.is_thread_member(v_tid) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.message_reactions
    WHERE message_id = p_message_id AND user_id = auth.uid() AND emoji = p_emoji
  ) THEN
    DELETE FROM public.message_reactions
    WHERE message_id = p_message_id AND user_id = auth.uid() AND emoji = p_emoji;
  ELSE
    INSERT INTO public.message_reactions (message_id, user_id, emoji)
    VALUES (p_message_id, auth.uid(), p_emoji)
    ON CONFLICT DO NOTHING;
  END IF;
END;
$$;

DROP FUNCTION IF EXISTS public.mark_thread_messages_delivered(UUID);
CREATE OR REPLACE FUNCTION public.mark_thread_messages_delivered(p_thread_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;
  UPDATE public.thread_members
  SET last_read_at = NOW()
  WHERE thread_id = p_thread_id AND user_id = auth.uid();
END;
$$;

DROP FUNCTION IF EXISTS public.get_payroll_dtr_cutoff(DATE, DATE);
CREATE OR REPLACE FUNCTION public.get_payroll_dtr_cutoff(
  p_period_start DATE,
  p_period_end DATE
)
RETURNS TABLE(dtr_start DATE, dtr_end DATE, rule_label TEXT)
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_month_start DATE;
BEGIN
  IF p_period_start IS NULL OR p_period_end IS NULL THEN
    RETURN QUERY SELECT p_period_start, p_period_end, 'Direct range'::TEXT;
    RETURN;
  END IF;

  v_month_start := DATE_TRUNC('month', p_period_start)::DATE;

  -- Pay period 1 to 15 (15th Payout) counts DTR from 26 of previous month to 10 of same month
  IF EXTRACT(DAY FROM p_period_start) = 1
     AND EXTRACT(DAY FROM p_period_end) = 15
     AND v_month_start = DATE_TRUNC('month', p_period_end)::DATE THEN
    RETURN QUERY SELECT
      (v_month_start - INTERVAL '1 month' + INTERVAL '25 days')::DATE,
      (v_month_start + INTERVAL '9 days')::DATE,
      'For 15th Payout -> DTR 26-10'::TEXT;
    RETURN;
  END IF;

  -- Direct DTR 26 to 10 counts toward 15th Payout
  IF EXTRACT(DAY FROM p_period_start) = 26
     AND EXTRACT(DAY FROM p_period_end) = 10 THEN
    RETURN QUERY SELECT
      p_period_start,
      p_period_end,
      'DTR 26-10 -> For 15th Payout'::TEXT;
    RETURN;
  END IF;

  -- Pay period 16 to 30/end of month (30th Payout) counts DTR from 11 to 25 of same month
  IF EXTRACT(DAY FROM p_period_start) = 16
     AND EXTRACT(DAY FROM p_period_end) BETWEEN 28 AND 31
     AND v_month_start = DATE_TRUNC('month', p_period_end)::DATE THEN
    RETURN QUERY SELECT
      (v_month_start + INTERVAL '10 days')::DATE,
      (v_month_start + INTERVAL '24 days')::DATE,
      'For 30th Payout -> DTR 11-25'::TEXT;
    RETURN;
  END IF;

  -- Direct DTR 11 to 25 counts toward 30th Payout
  IF EXTRACT(DAY FROM p_period_start) = 11
     AND EXTRACT(DAY FROM p_period_end) = 25
     AND v_month_start = DATE_TRUNC('month', p_period_end)::DATE THEN
    RETURN QUERY SELECT
      p_period_start,
      p_period_end,
      'DTR 11-25 -> For 30th Payout'::TEXT;
    RETURN;
  END IF;

  RETURN QUERY SELECT p_period_start, p_period_end, 'Direct range'::TEXT;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_payroll_dtr_cutoff(DATE, DATE) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_payslip_dtr_cutoff()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_cut RECORD;
BEGIN
  IF NEW.dtr_cutoff_start IS NULL OR NEW.dtr_cutoff_end IS NULL THEN
    SELECT * INTO v_cut FROM public.get_payroll_dtr_cutoff(NEW.period_start, NEW.period_end);
    NEW.dtr_cutoff_start := COALESCE(NEW.dtr_cutoff_start, v_cut.dtr_start);
    NEW.dtr_cutoff_end := COALESCE(NEW.dtr_cutoff_end, v_cut.dtr_end);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_payslips_dtr_cutoff ON public.payslips;
CREATE TRIGGER trg_payslips_dtr_cutoff
  BEFORE INSERT OR UPDATE ON public.payslips
  FOR EACH ROW
  EXECUTE FUNCTION public.set_payslip_dtr_cutoff();

/* 6. ENABLE ROW LEVEL SECURITY & POLICIES */
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registration_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_delivery_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pms_checklist_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dtr_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dtr_time_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recommendation_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.thread_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_dismissals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_locations ENABLE ROW LEVEL SECURITY;

/* Profiles */
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles FOR SELECT USING (auth.uid() = user_id OR public.is_approved_user());
DROP POLICY IF EXISTS profiles_upsert ON public.profiles;
CREATE POLICY profiles_upsert ON public.profiles FOR ALL USING (auth.uid() = user_id OR public.is_admin()) WITH CHECK (auth.uid() = user_id OR public.is_admin());
DROP POLICY IF EXISTS profiles_manager_insert ON public.profiles;
CREATE POLICY profiles_manager_insert ON public.profiles FOR INSERT WITH CHECK (public.is_manager());
DROP POLICY IF EXISTS profiles_manager_update ON public.profiles;
CREATE POLICY profiles_manager_update ON public.profiles FOR UPDATE
  USING (
    public.is_manager() AND NOT EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = public.profiles.user_id
        AND ur.app_role IN ('admin', 'representative')
    )
  )
  WITH CHECK (public.is_manager());

/* User roles */
DROP POLICY IF EXISTS user_roles_select ON public.user_roles;
CREATE POLICY user_roles_select ON public.user_roles FOR SELECT USING (auth.uid() = user_id OR public.is_approved_user());
DROP POLICY IF EXISTS user_roles_admin ON public.user_roles;
CREATE POLICY user_roles_admin ON public.user_roles FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS user_roles_manager_insert ON public.user_roles;
CREATE POLICY user_roles_manager_insert ON public.user_roles FOR INSERT
  WITH CHECK (public.is_manager() AND app_role IN ('employee', 'technician'));
DROP POLICY IF EXISTS user_roles_manager_update ON public.user_roles;
CREATE POLICY user_roles_manager_update ON public.user_roles FOR UPDATE
  USING (public.is_manager() AND app_role IN ('employee', 'technician'))
  WITH CHECK (public.is_manager() AND app_role IN ('employee', 'technician'));
DROP POLICY IF EXISTS user_roles_own_pending_insert ON public.user_roles;
CREATE POLICY user_roles_own_pending_insert ON public.user_roles FOR INSERT
  WITH CHECK (auth.uid() = user_id AND app_role = 'employee' AND approval_status = 'pending');

/* Registration requests */
DROP POLICY IF EXISTS reg_req_select ON public.registration_requests;
CREATE POLICY reg_req_select ON public.registration_requests FOR SELECT USING (auth.uid() = user_id OR public.is_admin() OR public.is_manager());
DROP POLICY IF EXISTS reg_req_own_insert ON public.registration_requests;
CREATE POLICY reg_req_own_insert ON public.registration_requests FOR INSERT WITH CHECK (auth.uid() = user_id AND status = 'pending');
DROP POLICY IF EXISTS reg_req_own_update ON public.registration_requests;
CREATE POLICY reg_req_own_update ON public.registration_requests FOR UPDATE
  USING (auth.uid() = user_id AND status = 'pending')
  WITH CHECK (auth.uid() = user_id AND status = 'pending');
DROP POLICY IF EXISTS reg_req_admin ON public.registration_requests;
CREATE POLICY reg_req_admin ON public.registration_requests FOR ALL USING (public.is_manager()) WITH CHECK (public.is_manager());

/* Announcements */
DROP POLICY IF EXISTS announcements_select ON public.announcements;
CREATE POLICY announcements_select ON public.announcements FOR SELECT USING (public.is_approved_user());
DROP POLICY IF EXISTS announcements_manage ON public.announcements;
CREATE POLICY announcements_manage ON public.announcements FOR ALL USING (public.is_manager()) WITH CHECK (public.is_manager());

/* Sites & Site Units */
DROP POLICY IF EXISTS sites_select ON public.sites;
CREATE POLICY sites_select ON public.sites FOR SELECT USING (public.is_approved_user());
DROP POLICY IF EXISTS sites_manage ON public.sites;
CREATE POLICY sites_manage ON public.sites FOR ALL USING (public.is_approved_user()) WITH CHECK (public.is_approved_user());

DROP POLICY IF EXISTS site_units_select ON public.site_units;
CREATE POLICY site_units_select ON public.site_units FOR SELECT USING (public.is_approved_user());
DROP POLICY IF EXISTS site_units_manage ON public.site_units;
CREATE POLICY site_units_manage ON public.site_units FOR ALL USING (public.is_approved_user()) WITH CHECK (public.is_approved_user());

/* Schedules */
DROP POLICY IF EXISTS schedules_select ON public.schedules;
CREATE POLICY schedules_select ON public.schedules FOR SELECT USING (public.is_approved_user());
DROP POLICY IF EXISTS schedules_manage ON public.schedules;
CREATE POLICY schedules_manage ON public.schedules FOR ALL USING (public.is_manager() OR auth.uid() = created_by) WITH CHECK (public.is_manager() OR auth.uid() = created_by);

/* Service / Delivery Reports */
DROP POLICY IF EXISTS reports_select ON public.service_delivery_reports;
CREATE POLICY reports_select ON public.service_delivery_reports FOR SELECT USING (public.is_approved_user());
DROP POLICY IF EXISTS reports_insert ON public.service_delivery_reports;
CREATE POLICY reports_insert ON public.service_delivery_reports FOR INSERT WITH CHECK (public.is_approved_user());
DROP POLICY IF EXISTS reports_modify ON public.service_delivery_reports;
CREATE POLICY reports_modify ON public.service_delivery_reports FOR UPDATE USING (public.is_manager() OR auth.uid() = created_by) WITH CHECK (public.is_manager() OR auth.uid() = created_by);
DROP POLICY IF EXISTS reports_delete ON public.service_delivery_reports;
CREATE POLICY reports_delete ON public.service_delivery_reports FOR DELETE USING (public.is_manager() OR auth.uid() = created_by);

/* PMS Checklist Records */
DROP POLICY IF EXISTS pms_select ON public.pms_checklist_records;
CREATE POLICY pms_select ON public.pms_checklist_records FOR SELECT USING (public.is_approved_user());
DROP POLICY IF EXISTS pms_insert ON public.pms_checklist_records;
CREATE POLICY pms_insert ON public.pms_checklist_records FOR INSERT WITH CHECK (public.is_approved_user());
DROP POLICY IF EXISTS pms_modify ON public.pms_checklist_records;
CREATE POLICY pms_modify ON public.pms_checklist_records FOR DELETE USING (public.is_manager() OR auth.uid() = user_id);

/* DTR Entries (Time In / Time Out slots per employee) */
DROP POLICY IF EXISTS dtr_select ON public.dtr_entries;
CREATE POLICY dtr_select ON public.dtr_entries FOR SELECT USING (public.is_manager() OR auth.uid() = user_id);
DROP POLICY IF EXISTS dtr_insert ON public.dtr_entries;
CREATE POLICY dtr_insert ON public.dtr_entries FOR INSERT WITH CHECK (public.is_approved_user() AND (auth.uid() = user_id OR public.is_manager()));
DROP POLICY IF EXISTS dtr_update ON public.dtr_entries;
CREATE POLICY dtr_update ON public.dtr_entries FOR UPDATE USING (public.is_manager() OR auth.uid() = user_id) WITH CHECK (public.is_manager() OR auth.uid() = user_id);
DROP POLICY IF EXISTS dtr_delete ON public.dtr_entries;
CREATE POLICY dtr_delete ON public.dtr_entries FOR DELETE USING (public.is_manager() OR auth.uid() = user_id);

/* Shared Time In / Out Photo Logs */
DROP POLICY IF EXISTS dtr_time_logs_select ON public.dtr_time_logs;
CREATE POLICY dtr_time_logs_select ON public.dtr_time_logs FOR SELECT USING (public.is_approved_user());
DROP POLICY IF EXISTS dtr_time_logs_insert ON public.dtr_time_logs;
CREATE POLICY dtr_time_logs_insert ON public.dtr_time_logs FOR INSERT WITH CHECK (public.is_approved_user() AND auth.uid() = user_id);
DROP POLICY IF EXISTS dtr_time_logs_delete ON public.dtr_time_logs;
CREATE POLICY dtr_time_logs_delete ON public.dtr_time_logs FOR DELETE USING (auth.uid() = user_id OR public.is_manager());

/* Payslips */
DROP POLICY IF EXISTS payslips_select ON public.payslips;
CREATE POLICY payslips_select ON public.payslips FOR SELECT USING (public.is_manager() OR auth.uid() = user_id);
DROP POLICY IF EXISTS payslips_insert ON public.payslips;
CREATE POLICY payslips_insert ON public.payslips FOR INSERT WITH CHECK (public.is_approved_user() AND (public.is_manager() OR auth.uid() = user_id));
DROP POLICY IF EXISTS payslips_update ON public.payslips;
CREATE POLICY payslips_update ON public.payslips FOR UPDATE USING (public.is_manager() OR auth.uid() = user_id) WITH CHECK (public.is_manager() OR auth.uid() = user_id);
DROP POLICY IF EXISTS payslips_delete ON public.payslips;
CREATE POLICY payslips_delete ON public.payslips FOR DELETE USING (public.is_manager() OR auth.uid() = user_id);

/* Notes */
DROP POLICY IF EXISTS notes_select ON public.notes;
CREATE POLICY notes_select ON public.notes FOR SELECT USING (auth.uid() = user_id OR public.is_manager());
DROP POLICY IF EXISTS notes_manage ON public.notes;
CREATE POLICY notes_manage ON public.notes FOR ALL USING (auth.uid() = user_id OR public.is_admin()) WITH CHECK (auth.uid() = user_id OR public.is_admin());

/* Recommendations & Comments */
DROP POLICY IF EXISTS recs_select ON public.recommendations;
CREATE POLICY recs_select ON public.recommendations FOR SELECT USING (public.is_approved_user());
DROP POLICY IF EXISTS recs_insert ON public.recommendations;
CREATE POLICY recs_insert ON public.recommendations FOR INSERT WITH CHECK (public.is_approved_user());
DROP POLICY IF EXISTS recs_modify ON public.recommendations;
CREATE POLICY recs_modify ON public.recommendations FOR ALL USING (public.is_manager() OR auth.uid() = user_id) WITH CHECK (public.is_manager() OR auth.uid() = user_id);

DROP POLICY IF EXISTS rec_comments_select ON public.recommendation_comments;
CREATE POLICY rec_comments_select ON public.recommendation_comments FOR SELECT USING (public.is_approved_user());
DROP POLICY IF EXISTS rec_comments_insert ON public.recommendation_comments;
CREATE POLICY rec_comments_insert ON public.recommendation_comments FOR INSERT WITH CHECK (public.is_approved_user() AND auth.uid() = user_id AND public.can_comment_recommendation(recommendation_id));
DROP POLICY IF EXISTS rec_comments_delete ON public.recommendation_comments;
CREATE POLICY rec_comments_delete ON public.recommendation_comments FOR DELETE USING (auth.uid() = user_id OR public.is_manager());

/* Leave Requests */
DROP POLICY IF EXISTS leave_select ON public.leave_requests;
CREATE POLICY leave_select ON public.leave_requests FOR SELECT USING (public.is_manager() OR auth.uid() = user_id);
DROP POLICY IF EXISTS leave_insert ON public.leave_requests;
CREATE POLICY leave_insert ON public.leave_requests FOR INSERT WITH CHECK (public.is_approved_user() AND auth.uid() = user_id);
DROP POLICY IF EXISTS leave_update ON public.leave_requests;
CREATE POLICY leave_update ON public.leave_requests FOR UPDATE
  USING (public.is_manager() OR (auth.uid() = user_id AND status = 'pending'))
  WITH CHECK (public.is_manager() OR (auth.uid() = user_id AND status = 'pending'));
DROP POLICY IF EXISTS leave_delete ON public.leave_requests;
CREATE POLICY leave_delete ON public.leave_requests FOR DELETE
  USING (public.is_manager() OR (auth.uid() = user_id AND status = 'pending'));

/* Threads, Members, Messages, Reactions */
DROP POLICY IF EXISTS threads_select ON public.threads;
CREATE POLICY threads_select ON public.threads FOR SELECT USING (public.is_thread_member(id));
DROP POLICY IF EXISTS threads_manage ON public.threads;
CREATE POLICY threads_manage ON public.threads FOR ALL USING (public.is_thread_member(id)) WITH CHECK (public.is_approved_user());

DROP POLICY IF EXISTS thread_members_select ON public.thread_members;
CREATE POLICY thread_members_select ON public.thread_members FOR SELECT USING (public.is_thread_member(thread_id));
DROP POLICY IF EXISTS thread_members_manage ON public.thread_members;
CREATE POLICY thread_members_manage ON public.thread_members FOR ALL USING (public.is_thread_member(thread_id)) WITH CHECK (public.is_approved_user());

DROP POLICY IF EXISTS messages_select ON public.messages;
CREATE POLICY messages_select ON public.messages FOR SELECT USING (public.is_thread_member(thread_id));
DROP POLICY IF EXISTS messages_insert ON public.messages;
CREATE POLICY messages_insert ON public.messages FOR INSERT WITH CHECK (public.is_approved_user() AND auth.uid() = user_id AND public.is_thread_member(thread_id));
DROP POLICY IF EXISTS messages_update ON public.messages;
CREATE POLICY messages_update ON public.messages FOR UPDATE USING (public.is_thread_member(thread_id)) WITH CHECK (public.is_thread_member(thread_id));

DROP POLICY IF EXISTS reactions_select ON public.message_reactions;
CREATE POLICY reactions_select ON public.message_reactions FOR SELECT USING (EXISTS (SELECT 1 FROM public.messages m WHERE m.id = message_id AND public.is_thread_member(m.thread_id)));
DROP POLICY IF EXISTS reactions_manage ON public.message_reactions;
CREATE POLICY reactions_manage ON public.message_reactions FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

/* User Blocks, Notifications, Push, Locations */
DROP POLICY IF EXISTS user_blocks_manage ON public.user_blocks;
CREATE POLICY user_blocks_manage ON public.user_blocks FOR ALL USING (auth.uid() = blocker_id) WITH CHECK (auth.uid() = blocker_id);

DROP POLICY IF EXISTS app_notif_manage ON public.app_notifications;
CREATE POLICY app_notif_manage ON public.app_notifications FOR ALL USING (public.is_approved_user()) WITH CHECK (public.is_approved_user());

DROP POLICY IF EXISTS appr_notif_manage ON public.approval_notifications;
CREATE POLICY appr_notif_manage ON public.approval_notifications FOR ALL USING (public.is_manager() OR auth.uid() = recipient_user_id) WITH CHECK (public.is_approved_user());

DROP POLICY IF EXISTS notif_dismiss_manage ON public.notification_dismissals;
CREATE POLICY notif_dismiss_manage ON public.notification_dismissals FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS push_sub_manage ON public.push_subscriptions;
CREATE POLICY push_sub_manage ON public.push_subscriptions FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS emp_loc_select ON public.employee_locations;
CREATE POLICY emp_loc_select ON public.employee_locations FOR SELECT USING (public.is_approved_user());
DROP POLICY IF EXISTS emp_loc_upsert ON public.employee_locations;
CREATE POLICY emp_loc_upsert ON public.employee_locations FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

/* Chat Stories / My Day / Reels */
ALTER TABLE public.stories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS stories_select ON public.stories;
CREATE POLICY stories_select ON public.stories FOR SELECT USING (public.is_approved_user());
DROP POLICY IF EXISTS stories_insert ON public.stories;
CREATE POLICY stories_insert ON public.stories FOR INSERT WITH CHECK (public.is_approved_user() AND auth.uid() = user_id);
DROP POLICY IF EXISTS stories_delete ON public.stories;
CREATE POLICY stories_delete ON public.stories FOR DELETE USING (auth.uid() = user_id OR public.is_manager());

/* 7. STORAGE BUCKETS & POLICIES */
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('avatars', 'avatars', TRUE),
  ('covers', 'covers', TRUE),
  ('reports', 'reports', TRUE),
  ('chat', 'chat', TRUE)
ON CONFLICT (id) DO UPDATE SET public = TRUE;

DROP POLICY IF EXISTS storage_public_read ON storage.objects;
CREATE POLICY storage_public_read ON storage.objects FOR SELECT USING (bucket_id IN ('avatars', 'covers', 'reports', 'chat'));

DROP POLICY IF EXISTS storage_auth_insert ON storage.objects;
CREATE POLICY storage_auth_insert ON storage.objects FOR INSERT WITH CHECK (bucket_id IN ('avatars', 'covers', 'reports', 'chat') AND auth.role() = 'authenticated');

DROP POLICY IF EXISTS storage_auth_update ON storage.objects;
CREATE POLICY storage_auth_update ON storage.objects FOR UPDATE USING (bucket_id IN ('avatars', 'covers', 'reports', 'chat') AND auth.role() = 'authenticated');

DROP POLICY IF EXISTS storage_auth_delete ON storage.objects;
CREATE POLICY storage_auth_delete ON storage.objects FOR DELETE USING (bucket_id IN ('avatars', 'covers', 'reports', 'chat') AND auth.role() = 'authenticated');

/* 8. REALTIME PUBLICATION */
DO $$
DECLARE
  t TEXT;
  tables TEXT[] := ARRAY[
    'announcements',
    'schedules',
    'sites',
    'site_units',
    'service_delivery_reports',
    'pms_checklist_records',
    'dtr_entries',
    'dtr_time_logs',
    'recommendations',
    'recommendation_comments',
    'leave_requests',
    'threads',
    'thread_members',
    'messages',
    'message_reactions',
    'app_notifications',
    'approval_notifications',
    'notification_dismissals',
    'employee_locations',
    'stories',
    'payslips'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;

/* 9. PERFORMANCE INDEXES */
CREATE INDEX IF NOT EXISTS idx_schedules_date ON public.schedules (scheduled_date);
CREATE INDEX IF NOT EXISTS idx_site_units_site_id ON public.site_units (site_id);
CREATE INDEX IF NOT EXISTS idx_site_units_site_status ON public.site_units (site_id, status);
CREATE INDEX IF NOT EXISTS idx_pms_site_date ON public.pms_checklist_records (site_id, checklist_date DESC);
CREATE INDEX IF NOT EXISTS idx_dtr_entries_user_date ON public.dtr_entries (user_id, work_date DESC);
CREATE INDEX IF NOT EXISTS idx_dtr_time_logs_created_at ON public.dtr_time_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dtr_time_logs_user_date ON public.dtr_time_logs (user_id, work_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_recommendations_created_at ON public.recommendations (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stories_expires_at ON public.stories (expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_thread_created ON public.messages (thread_id, created_at);
CREATE INDEX IF NOT EXISTS idx_thread_members_user ON public.thread_members (user_id, thread_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_user ON public.leave_requests (user_id, created_at DESC);
ALTER TABLE public.employee_locations ADD COLUMN IF NOT EXISTS accuracy DOUBLE PRECISION;
CREATE INDEX IF NOT EXISTS idx_employee_locations_updated ON public.employee_locations (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_app_notifications_created ON public.app_notifications (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_date_created ON public.service_delivery_reports (report_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pms_date_created ON public.pms_checklist_records (checklist_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notif_dismissals_user ON public.notification_dismissals (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payslips_user_period ON public.payslips (user_id, period_end DESC, created_at DESC);

/* 10. REMOVE EXISTING MITSUBISHI BRAND UNITS IN AYALA MALLS CENTRAL BLOC (AMCB) */
DELETE FROM public.site_units su
USING public.sites s
WHERE su.site_id = s.id
  AND (LOWER(s.name) LIKE '%ayala%central bloc%' OR UPPER(TRIM(s.name)) = 'AMCB')
  AND LOWER(COALESCE(su.brand_model, '')) LIKE '%mitsubishi%';

/* 11. REMOVE UNIT-LEVEL PMS LINKAGE & RESTRICT ADMIN FROM UNIT PMS CHECKLIST SUBMISSION */
DROP INDEX IF EXISTS public.idx_pms_unit_date;

ALTER TABLE public.pms_checklist_records
  DROP COLUMN IF EXISTS unit_id,
  DROP COLUMN IF EXISTS unit_name;

DROP POLICY IF EXISTS pms_select ON public.pms_checklist_records;
CREATE POLICY pms_select ON public.pms_checklist_records
  FOR SELECT USING (public.is_approved_user() OR public.is_manager());

DROP POLICY IF EXISTS pms_insert ON public.pms_checklist_records;
CREATE POLICY pms_insert ON public.pms_checklist_records
  FOR INSERT WITH CHECK (public.is_approved_user() AND NOT public.is_admin());

DROP POLICY IF EXISTS pms_update ON public.pms_checklist_records;
CREATE POLICY pms_update ON public.pms_checklist_records
  FOR UPDATE USING (public.is_manager() OR auth.uid() = user_id)
  WITH CHECK (public.is_manager() OR auth.uid() = user_id);

DROP POLICY IF EXISTS pms_modify ON public.pms_checklist_records;
CREATE POLICY pms_modify ON public.pms_checklist_records
  FOR DELETE USING (public.is_manager() OR auth.uid() = user_id);

/* 12. OFFICIAL PERFORMANCE INDEXES, NIGHTSHIFT_REPAIR & SCHEMA SYNC */
ALTER TABLE public.dtr_entries ADD COLUMN IF NOT EXISTS nightshift_repair BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.employee_locations ADD COLUMN IF NOT EXISTS accuracy DOUBLE PRECISION;

CREATE INDEX IF NOT EXISTS idx_approval_notifications_recipient ON public.approval_notifications (recipient_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notes_user_created ON public.notes (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rec_comments_rec_created ON public.recommendation_comments (recommendation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON public.push_subscriptions (user_id);
CREATE INDEX IF NOT EXISTS idx_messages_active_thread_created ON public.messages (thread_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_announcements_created_at ON public.announcements (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_registration_requests_status_created ON public.registration_requests (status, created_at DESC);

/* 13. SELECTED REPRESENTATIVE TIME PHOTO ACCESS SETTINGS & TIME LOG MODE INDEX */
CREATE TABLE IF NOT EXISTS public.app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS app_settings_select ON public.app_settings;
CREATE POLICY app_settings_select ON public.app_settings
  FOR SELECT USING (public.is_approved_user());

DROP POLICY IF EXISTS app_settings_admin_manage ON public.app_settings;
CREATE POLICY app_settings_admin_manage ON public.app_settings
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'app_settings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.app_settings;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_dtr_time_logs_mode_created ON public.dtr_time_logs (mode, created_at DESC);

/* 14. FAST SEPARATED TIME PHOTOS (BY EMPLOYEE) & 24H TIMELINE INDEXES */
CREATE INDEX IF NOT EXISTS idx_dtr_time_logs_pic_emp_mode_created
  ON public.dtr_time_logs (user_id, mode, created_at DESC)
  WHERE image_url IS NOT NULL AND image_url <> '';

CREATE INDEX IF NOT EXISTS idx_dtr_time_logs_pic_date_mode
  ON public.dtr_time_logs (work_date DESC, mode, created_at DESC)
  WHERE image_url IS NOT NULL AND image_url <> '';

CREATE INDEX IF NOT EXISTS idx_schedules_created_at_desc ON public.schedules (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_created_at_desc ON public.service_delivery_reports (created_at DESC);

/* 15. REGIONAL 24H ACTIVE TEAM ANALYTICS, SITE CLUSTERING INDEXES & AUTO PAYROLL CYCLES (15TH = 26-10, 30TH = 11-25) */
ALTER TABLE public.sites ADD COLUMN IF NOT EXISTS region TEXT DEFAULT 'Visayas';
ALTER TABLE public.sites ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;
ALTER TABLE public.sites ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;
ALTER TABLE public.dtr_entries ADD COLUMN IF NOT EXISTS overtime_approved BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.dtr_entries ADD COLUMN IF NOT EXISTS approved_by TEXT;
ALTER TABLE public.dtr_entries ADD COLUMN IF NOT EXISTS nightshift_repair BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.payslips ADD COLUMN IF NOT EXISTS dtr_cutoff_start DATE;
ALTER TABLE public.payslips ADD COLUMN IF NOT EXISTS dtr_cutoff_end DATE;

CREATE INDEX IF NOT EXISTS idx_sites_region_coords
  ON public.sites (region, latitude, longitude)
  WHERE latitude IS NOT NULL AND longitude IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_employee_locations_updated_user
  ON public.employee_locations (updated_at DESC, user_id);

CREATE INDEX IF NOT EXISTS idx_dtr_entries_work_date_user
  ON public.dtr_entries (work_date DESC, user_id);

CREATE INDEX IF NOT EXISTS idx_payslips_period_range
  ON public.payslips (user_id, period_start DESC, period_end DESC);

CREATE OR REPLACE FUNCTION public.get_active_team_by_region_24h()
RETURNS TABLE (
  region TEXT,
  active_count BIGINT,
  member_names TEXT[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH recent_users AS (
    SELECT DISTINCT
      p.user_id AS user_id,
      COALESCE(NULLIF(TRIM(p.full_name::TEXT), ''), p.email::TEXT, 'Staff') AS display_name,
      CASE
        WHEN LOWER(COALESCE(p.area::TEXT, '') || ' ' || COALESCE(p.team::TEXT, '') || ' ' || COALESCE(s.region::TEXT, '')) LIKE '%mindanao%'
          OR LOWER(COALESCE(p.area::TEXT, '')) ~ '(davao|cagayan de oro|cdo|general santos|gensan|zamboanga|butuan|surigao)'
          OR (el_recent.latitude IS NOT NULL AND el_recent.latitude < 9.7)
          THEN 'Mindanao'
        WHEN LOWER(COALESCE(p.area::TEXT, '') || ' ' || COALESCE(p.team::TEXT, '') || ' ' || COALESCE(s.region::TEXT, '')) LIKE '%visayas%'
          OR LOWER(COALESCE(p.area::TEXT, '')) ~ '(cebu|iloilo|bacolod|bohol|tagbilaran|leyte|tacloban|dumaguete|mandaue|lapu)'
          OR (el_recent.latitude IS NOT NULL AND el_recent.latitude >= 9.7 AND el_recent.latitude < 12.6)
          THEN 'Visayas'
        ELSE 'Luzon'
      END AS norm_region
    FROM public.profiles p
    JOIN public.user_roles ur
      ON ur.user_id = p.user_id
     AND ur.approval_status = 'approved'
    LEFT JOIN LATERAL (
      SELECT el.latitude, el.longitude
      FROM public.employee_locations el
      WHERE el.user_id = p.user_id AND el.updated_at >= NOW() - INTERVAL '24 hours'
      ORDER BY el.updated_at DESC
      LIMIT 1
    ) el_recent ON TRUE
    LEFT JOIN LATERAL (
      SELECT d.location
      FROM public.dtr_entries d
      WHERE d.user_id = p.user_id AND d.created_at >= NOW() - INTERVAL '24 hours'
      ORDER BY d.created_at DESC
      LIMIT 1
    ) d_recent ON TRUE
    LEFT JOIN LATERAL (
      SELECT tl.location
      FROM public.dtr_time_logs tl
      WHERE tl.user_id = p.user_id AND tl.created_at >= NOW() - INTERVAL '24 hours'
      ORDER BY tl.created_at DESC
      LIMIT 1
    ) tl_recent ON TRUE
    LEFT JOIN LATERAL (
      SELECT st.region
      FROM public.sites st
      WHERE LOWER(TRIM(st.name::TEXT)) = LOWER(TRIM(COALESCE(NULLIF(d_recent.location::TEXT, ''), tl_recent.location::TEXT)))
      LIMIT 1
    ) s ON TRUE
    WHERE el_recent.latitude IS NOT NULL
       OR d_recent.location IS NOT NULL
       OR tl_recent.location IS NOT NULL
  ),
  regions AS (
    SELECT unnest(ARRAY['Luzon', 'Visayas', 'Mindanao']) AS region
  )
  SELECT
    r.region,
    COALESCE(COUNT(ru.user_id), 0) AS active_count,
    COALESCE(ARRAY_AGG(ru.display_name ORDER BY ru.display_name) FILTER (WHERE ru.user_id IS NOT NULL), ARRAY[]::TEXT[]) AS member_names
  FROM regions r
  LEFT JOIN recent_users ru ON ru.norm_region = r.region
  GROUP BY r.region
  ORDER BY CASE r.region WHEN 'Luzon' THEN 1 WHEN 'Visayas' THEN 2 ELSE 3 END;
$$;

CREATE OR REPLACE FUNCTION public.get_payroll_cycle_summary(
  p_year INT,
  p_month INT,
  p_user_id UUID DEFAULT NULL
)
RETURNS TABLE (
  cycle_code TEXT,
  payout_label TEXT,
  dtr_start DATE,
  dtr_end DATE,
  payout_start DATE,
  payout_end DATE,
  user_id UUID,
  days_worked BIGINT,
  regular_hours NUMERIC,
  gross_ot_hours NUMERIC,
  lacking_hours NUMERIC,
  net_ot_hours NUMERIC,
  saved_payslip_id UUID
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH target_month AS (
    SELECT make_date(p_year, p_month, 1) AS m_start
  ),
  cycles AS (
    SELECT
      '15th'::TEXT AS cycle_code,
      '15th Payout (DTR 26–10)'::TEXT AS payout_label,
      ((SELECT m_start FROM target_month) - INTERVAL '1 month' + INTERVAL '25 days')::DATE AS dtr_start,
      ((SELECT m_start FROM target_month) + INTERVAL '9 days')::DATE AS dtr_end,
      (SELECT m_start FROM target_month)::DATE AS payout_start,
      ((SELECT m_start FROM target_month) + INTERVAL '14 days')::DATE AS payout_end
    UNION ALL
    SELECT
      '30th'::TEXT AS cycle_code,
      '30th Payout (DTR 11–25)'::TEXT AS payout_label,
      ((SELECT m_start FROM target_month) + INTERVAL '10 days')::DATE AS dtr_start,
      ((SELECT m_start FROM target_month) + INTERVAL '24 days')::DATE AS dtr_end,
      ((SELECT m_start FROM target_month) + INTERVAL '15 days')::DATE AS payout_start,
      ((SELECT m_start FROM target_month) + INTERVAL '1 month' - INTERVAL '1 day')::DATE AS payout_end
  ),
  parsed_entries AS (
    SELECT
      c.cycle_code,
      d.user_id,
      d.work_date::DATE AS work_date,
      COALESCE(d.nightshift_repair, FALSE) AS ns_repair,
      (
        COALESCE(d.overtime_approved, FALSE)
        OR COALESCE(d.nightshift_repair, FALSE)
        OR NULLIF(TRIM(d.approved_by::TEXT), '') IS NOT NULL
      ) AS ot_requested,
      CASE
        WHEN NULLIF(TRIM(d.time_in::TEXT), '') ~ '^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$'
          THEN TRIM(d.time_in::TEXT)::TIME
        ELSE NULL
      END AS t_in,
      CASE
        WHEN NULLIF(TRIM(d.time_out::TEXT), '') ~ '^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$'
          THEN TRIM(d.time_out::TEXT)::TIME
        ELSE NULL
      END AS t_out
    FROM cycles c
    JOIN public.dtr_entries d
      ON d.work_date::DATE BETWEEN c.dtr_start AND c.dtr_end
     AND (p_user_id IS NULL OR d.user_id = p_user_id)
  ),
  entry_durations AS (
    SELECT
      cycle_code,
      user_id,
      work_date,
      ot_requested,
      CASE
        WHEN t_in IS NOT NULL AND t_out IS NOT NULL THEN
          (
            CASE
              WHEN (
                CASE
                  WHEN ns_repair THEN EXTRACT(EPOCH FROM t_out) / 60.0
                  WHEN EXTRACT(EPOCH FROM t_in) / 60.0 > 600.0 AND EXTRACT(EPOCH FROM t_in) / 60.0 < 1140.0
                    THEN LEAST(EXTRACT(EPOCH FROM t_out) / 60.0, LEAST((EXTRACT(EPOCH FROM t_in) / 60.0) + 540.0, 1439.0))
                  WHEN EXTRACT(EPOCH FROM t_in) / 60.0 < 1140.0
                    THEN LEAST(EXTRACT(EPOCH FROM t_out) / 60.0, 1140.0)
                  ELSE EXTRACT(EPOCH FROM t_out) / 60.0
                END
              ) < (EXTRACT(EPOCH FROM t_in) / 60.0)
              THEN (
                CASE
                  WHEN ns_repair THEN EXTRACT(EPOCH FROM t_out) / 60.0
                  WHEN EXTRACT(EPOCH FROM t_in) / 60.0 > 600.0 AND EXTRACT(EPOCH FROM t_in) / 60.0 < 1140.0
                    THEN LEAST(EXTRACT(EPOCH FROM t_out) / 60.0, LEAST((EXTRACT(EPOCH FROM t_in) / 60.0) + 540.0, 1439.0))
                  WHEN EXTRACT(EPOCH FROM t_in) / 60.0 < 1140.0
                    THEN LEAST(EXTRACT(EPOCH FROM t_out) / 60.0, 1140.0)
                  ELSE EXTRACT(EPOCH FROM t_out) / 60.0
                END + 1440.0
              )
              ELSE (
                CASE
                  WHEN ns_repair THEN EXTRACT(EPOCH FROM t_out) / 60.0
                  WHEN EXTRACT(EPOCH FROM t_in) / 60.0 > 600.0 AND EXTRACT(EPOCH FROM t_in) / 60.0 < 1140.0
                    THEN LEAST(EXTRACT(EPOCH FROM t_out) / 60.0, LEAST((EXTRACT(EPOCH FROM t_in) / 60.0) + 540.0, 1439.0))
                  WHEN EXTRACT(EPOCH FROM t_in) / 60.0 < 1140.0
                    THEN LEAST(EXTRACT(EPOCH FROM t_out) / 60.0, 1140.0)
                  ELSE EXTRACT(EPOCH FROM t_out) / 60.0
                END
              )
            END - (EXTRACT(EPOCH FROM t_in) / 60.0)
          )
        ELSE 0.0
      END AS entry_mins
    FROM parsed_entries
  ),
  daily_dtr AS (
    SELECT
      cycle_code,
      user_id,
      work_date,
      BOOL_OR(ot_requested) AS ot_requested,
      SUM(GREATEST(0.0, entry_mins)) AS worked_mins
    FROM entry_durations
    GROUP BY cycle_code, user_id, work_date
    HAVING SUM(GREATEST(0.0, entry_mins)) > 0
  ),
  daily_breakdown AS (
    SELECT
      cycle_code,
      user_id,
      work_date,
      LEAST(540.0, worked_mins) AS reg_mins,
      CASE
        WHEN ot_requested THEN GREATEST(0.0, worked_mins - 540.0)
        ELSE 0.0
      END AS gross_ot_mins,
      GREATEST(0.0, 540.0 - LEAST(540.0, worked_mins)) AS lacking_mins
    FROM daily_dtr
  ),
  cycle_totals AS (
    SELECT
      cycle_code,
      user_id,
      COUNT(*) AS days_worked,
      SUM(reg_mins) AS sum_reg_mins,
      SUM(gross_ot_mins) AS sum_gross_ot_mins,
      SUM(lacking_mins) AS sum_lacking_mins
    FROM daily_breakdown
    GROUP BY cycle_code, user_id
  )
  SELECT
    c.cycle_code,
    c.payout_label,
    c.dtr_start,
    c.dtr_end,
    c.payout_start,
    c.payout_end,
    ct.user_id,
    COALESCE(ct.days_worked, 0) AS days_worked,
    ROUND(COALESCE(ct.sum_reg_mins, 0) / 60.0, 2) AS regular_hours,
    ROUND(COALESCE(ct.sum_gross_ot_mins, 0) / 60.0, 2) AS gross_ot_hours,
    ROUND(GREATEST(0, COALESCE(ct.sum_lacking_mins, 0) - COALESCE(ct.sum_gross_ot_mins, 0)) / 60.0, 2) AS lacking_hours,
    ROUND(GREATEST(0, COALESCE(ct.sum_gross_ot_mins, 0) - COALESCE(ct.sum_lacking_mins, 0)) / 60.0, 2) AS net_ot_hours,
    (
      SELECT ps.id
      FROM public.payslips ps
      WHERE ps.user_id = ct.user_id
        AND ps.period_start = c.payout_start
        AND ps.period_end = c.payout_end
      ORDER BY ps.created_at DESC
      LIMIT 1
    ) AS saved_payslip_id
  FROM cycles c
  LEFT JOIN cycle_totals ct ON ct.cycle_code = c.cycle_code
  ORDER BY c.payout_start ASC;
$$;

GRANT EXECUTE ON FUNCTION public.get_active_team_by_region_24h() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_payroll_cycle_summary(INT, INT, UUID) TO authenticated;

/* 16. CHEAPEST FLIGHTS & SHIP / FERRY BOOKING PERSISTENCE */
CREATE TABLE IF NOT EXISTS public.travel_bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  passenger_name TEXT NOT NULL DEFAULT '',
  travel_mode TEXT NOT NULL DEFAULT 'flight' CHECK (travel_mode IN ('flight', 'ship')),
  carrier TEXT NOT NULL DEFAULT '',
  origin_code TEXT NOT NULL DEFAULT '',
  origin_name TEXT NOT NULL DEFAULT '',
  destination_code TEXT NOT NULL DEFAULT '',
  destination_name TEXT NOT NULL DEFAULT '',
  departure_date DATE,
  return_date DATE,
  departure_time_12 TEXT NOT NULL DEFAULT '',
  arrival_time_12 TEXT NOT NULL DEFAULT '',
  cabin_class TEXT NOT NULL DEFAULT '',
  passengers INT NOT NULL DEFAULT 1,
  estimated_fare NUMERIC(12,2) NOT NULL DEFAULT 0,
  booking_reference TEXT NOT NULL DEFAULT '',
  booking_url TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'booked', 'confirmed', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_travel_bookings_created_at ON public.travel_bookings (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_travel_bookings_mode_date ON public.travel_bookings (travel_mode, departure_date DESC);
CREATE INDEX IF NOT EXISTS idx_travel_bookings_user ON public.travel_bookings (user_id, created_at DESC);

ALTER TABLE public.travel_bookings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS travel_bookings_select ON public.travel_bookings;
CREATE POLICY travel_bookings_select ON public.travel_bookings
  FOR SELECT USING (public.is_approved_user() OR public.is_manager());

DROP POLICY IF EXISTS travel_bookings_insert ON public.travel_bookings;
CREATE POLICY travel_bookings_insert ON public.travel_bookings
  FOR INSERT WITH CHECK ((public.is_approved_user() AND auth.uid() = user_id) OR public.is_manager());

DROP POLICY IF EXISTS travel_bookings_update ON public.travel_bookings;
CREATE POLICY travel_bookings_update ON public.travel_bookings
  FOR UPDATE USING (auth.uid() = user_id OR public.is_manager())
  WITH CHECK (auth.uid() = user_id OR public.is_manager());

DROP POLICY IF EXISTS travel_bookings_delete ON public.travel_bookings;
CREATE POLICY travel_bookings_delete ON public.travel_bookings
  FOR DELETE USING (auth.uid() = user_id OR public.is_manager());

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'travel_bookings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.travel_bookings;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

/* 17. SWIPE-UP APP DRAWER & LAUNCHER PREFERENCES */
CREATE TABLE IF NOT EXISTS public.user_launcher_prefs (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  pinned_tabs TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  recent_tabs TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  drawer_columns INT NOT NULL DEFAULT 4 CHECK (drawer_columns BETWEEN 3 AND 6),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_launcher_prefs_updated ON public.user_launcher_prefs (updated_at DESC);

ALTER TABLE public.user_launcher_prefs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS launcher_prefs_select ON public.user_launcher_prefs;
CREATE POLICY launcher_prefs_select ON public.user_launcher_prefs
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS launcher_prefs_insert ON public.user_launcher_prefs;
CREATE POLICY launcher_prefs_insert ON public.user_launcher_prefs
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS launcher_prefs_update ON public.user_launcher_prefs;
CREATE POLICY launcher_prefs_update ON public.user_launcher_prefs
  FOR UPDATE USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS launcher_prefs_delete ON public.user_launcher_prefs;
CREATE POLICY launcher_prefs_delete ON public.user_launcher_prefs
  FOR DELETE USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.save_user_launcher_prefs(
  p_pinned_tabs TEXT[] DEFAULT ARRAY[]::TEXT[],
  p_recent_tabs TEXT[] DEFAULT ARRAY[]::TEXT[]
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;
  INSERT INTO public.user_launcher_prefs (user_id, pinned_tabs, recent_tabs, updated_at)
  VALUES (
    auth.uid(),
    COALESCE(p_pinned_tabs, ARRAY[]::TEXT[]),
    COALESCE(p_recent_tabs, ARRAY[]::TEXT[]),
    NOW()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    pinned_tabs = COALESCE(EXCLUDED.pinned_tabs, public.user_launcher_prefs.pinned_tabs),
    recent_tabs = COALESCE(EXCLUDED.recent_tabs, public.user_launcher_prefs.recent_tabs),
    updated_at = NOW();
END;
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_launcher_prefs TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_user_launcher_prefs(TEXT[], TEXT[]) TO authenticated;

/* 18. APP-WIDE PERFORMANCE INDEXES & UNIFIED DASHBOARD OVERVIEW RPC */
CREATE INDEX IF NOT EXISTS idx_schedules_date_region
  ON public.schedules (scheduled_date DESC, region);

CREATE INDEX IF NOT EXISTS idx_reports_type_date_created
  ON public.service_delivery_reports (report_type, report_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_announcements_created_desc
  ON public.announcements (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_app_notifications_created_desc
  ON public.app_notifications (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_leave_requests_user_status_date
  ON public.leave_requests (user_id, status, start_date DESC);

CREATE INDEX IF NOT EXISTS idx_employee_locations_updated_desc
  ON public.employee_locations (updated_at DESC);

CREATE OR REPLACE FUNCTION public.get_app_overview_counts()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_mgr BOOLEAN := FALSE;
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Manila')::DATE;
  v_month_start DATE := DATE_TRUNC('month', NOW() AT TIME ZONE 'Asia/Manila')::DATE;
BEGIN
  IF v_uid IS NULL OR NOT public.is_approved_user() THEN
    RETURN jsonb_build_object('authorized', FALSE);
  END IF;

  v_is_mgr := public.is_manager();

  RETURN jsonb_build_object(
    'authorized', TRUE,
    'members_count', (SELECT COUNT(*) FROM public.profiles),
    'pending_count', CASE WHEN v_is_mgr THEN (SELECT COUNT(*) FROM public.registration_requests WHERE status = 'pending') ELSE 0 END,
    'sites_count', (SELECT COUNT(*) FROM public.sites),
    'units_count', (SELECT COUNT(*) FROM public.site_units),
    'trouble_units_count', (SELECT COUNT(*) FROM public.site_units WHERE status IN ('Needs Repair', 'Shutdown')),
    'schedules_today_count', (SELECT COUNT(*) FROM public.schedules WHERE scheduled_date = v_today),
    'my_dtr_month_count', (SELECT COUNT(*) FROM public.dtr_entries WHERE user_id = v_uid AND work_date >= v_month_start),
    'active_24h_staff_count', (SELECT COUNT(*) FROM public.employee_locations WHERE updated_at >= NOW() - INTERVAL '24 hours')
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_app_overview_counts() TO authenticated;

/* 19. REALTIME QUERY SPEED INDEXES & ATOMIC LAUNCHER TAB TRACKING */
CREATE INDEX IF NOT EXISTS idx_messages_thread_active_created
  ON public.messages (thread_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_dtr_time_logs_user_mode_created
  ON public.dtr_time_logs (user_id, mode, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_dtr_time_logs_work_date_created
  ON public.dtr_time_logs (work_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pms_checklist_user_date
  ON public.pms_checklist_records (user_id, checklist_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_dtr_entries_user_work_date
  ON public.dtr_entries (user_id, work_date DESC, created_at DESC);

ALTER TABLE public.user_launcher_prefs
  ADD COLUMN IF NOT EXISTS double_swipe_drawer BOOLEAN NOT NULL DEFAULT TRUE;

CREATE OR REPLACE FUNCTION public.record_launcher_tab_use(p_tab_key TEXT)
RETURNS TEXT[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := LEFT(TRIM(COALESCE(p_tab_key, '')), 64);
  v_next TEXT[];
BEGIN
  IF v_uid IS NULL OR v_clean = '' THEN
    RETURN ARRAY[]::TEXT[];
  END IF;

  INSERT INTO public.user_launcher_prefs (user_id, recent_tabs, double_swipe_drawer, updated_at)
  VALUES (v_uid, ARRAY[v_clean], TRUE, NOW())
  ON CONFLICT (user_id) DO UPDATE SET
    recent_tabs = (
      SELECT ARRAY(
        SELECT elem
        FROM UNNEST(ARRAY[v_clean] || ARRAY_REMOVE(COALESCE(public.user_launcher_prefs.recent_tabs, ARRAY[]::TEXT[]), v_clean)) WITH ORDINALITY AS t(elem, ord)
        WHERE ord <= 8
        ORDER BY ord
      )
    ),
    updated_at = NOW()
  RETURNING recent_tabs INTO v_next;

  RETURN COALESCE(v_next, ARRAY[v_clean]);
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_launcher_tab_use(TEXT) TO authenticated;

/* 20. STEADY PER-EMPLOYEE PAYROLL DEDUCTION PRESETS */
CREATE TABLE IF NOT EXISTS public.payroll_deduction_presets (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  sss NUMERIC(12,2) NOT NULL DEFAULT 0,
  philhealth NUMERIC(12,2) NOT NULL DEFAULT 0,
  pagibig NUMERIC(12,2) NOT NULL DEFAULT 0,
  cash_advance NUMERIC(12,2) NOT NULL DEFAULT 0,
  absent NUMERIC(12,2) NOT NULL DEFAULT 0,
  abuloy NUMERIC(12,2) NOT NULL DEFAULT 0,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payroll_deduction_presets_updated
  ON public.payroll_deduction_presets (updated_at DESC);

ALTER TABLE public.payroll_deduction_presets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_payroll_deduction_presets_sel ON public.payroll_deduction_presets;
CREATE POLICY p_payroll_deduction_presets_sel ON public.payroll_deduction_presets
  FOR SELECT TO authenticated
  USING (public.is_approved_user() AND (user_id = auth.uid() OR public.is_manager()));

DROP POLICY IF EXISTS p_payroll_deduction_presets_ins ON public.payroll_deduction_presets;
CREATE POLICY p_payroll_deduction_presets_ins ON public.payroll_deduction_presets
  FOR INSERT TO authenticated
  WITH CHECK (public.is_approved_user() AND (user_id = auth.uid() OR public.is_manager()));

DROP POLICY IF EXISTS p_payroll_deduction_presets_upd ON public.payroll_deduction_presets;
CREATE POLICY p_payroll_deduction_presets_upd ON public.payroll_deduction_presets
  FOR UPDATE TO authenticated
  USING (public.is_approved_user() AND (user_id = auth.uid() OR public.is_manager()))
  WITH CHECK (public.is_approved_user() AND (user_id = auth.uid() OR public.is_manager()));

DROP POLICY IF EXISTS p_payroll_deduction_presets_del ON public.payroll_deduction_presets;
CREATE POLICY p_payroll_deduction_presets_del ON public.payroll_deduction_presets
  FOR DELETE TO authenticated
  USING (public.is_approved_user() AND (user_id = auth.uid() OR public.is_manager()));

CREATE OR REPLACE FUNCTION public.upsert_payroll_deduction_preset(
  p_user_id UUID DEFAULT NULL,
  p_sss NUMERIC DEFAULT 0,
  p_philhealth NUMERIC DEFAULT 0,
  p_pagibig NUMERIC DEFAULT 0,
  p_cash_advance NUMERIC DEFAULT 0,
  p_absent NUMERIC DEFAULT 0,
  p_abuloy NUMERIC DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_target UUID := COALESCE(p_user_id, auth.uid());
  v_row public.payroll_deduction_presets%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.is_approved_user() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF v_target <> v_uid AND NOT public.is_manager() THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  INSERT INTO public.payroll_deduction_presets (
    user_id, sss, philhealth, pagibig, cash_advance, absent, abuloy, updated_by, updated_at
  )
  VALUES (
    v_target,
    GREATEST(0, ROUND(COALESCE(p_sss, 0), 2)),
    GREATEST(0, ROUND(COALESCE(p_philhealth, 0), 2)),
    GREATEST(0, ROUND(COALESCE(p_pagibig, 0), 2)),
    GREATEST(0, ROUND(COALESCE(p_cash_advance, 0), 2)),
    GREATEST(0, ROUND(COALESCE(p_absent, 0), 2)),
    GREATEST(0, ROUND(COALESCE(p_abuloy, 0), 2)),
    v_uid,
    NOW()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    sss = EXCLUDED.sss,
    philhealth = EXCLUDED.philhealth,
    pagibig = EXCLUDED.pagibig,
    cash_advance = EXCLUDED.cash_advance,
    absent = EXCLUDED.absent,
    abuloy = EXCLUDED.abuloy,
    updated_by = v_uid,
    updated_at = NOW()
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'payroll_deduction_presets'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.payroll_deduction_presets;
  END IF;
EXCEPTION WHEN undefined_object OR duplicate_object THEN
  NULL;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.payroll_deduction_presets TO authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_payroll_deduction_preset(UUID, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC) TO authenticated;

/* 21. FILL DTR <-> HALF-SHEET 1:1 SYNC & ANDROID PWA DEVICE METADATA */
ALTER TABLE public.dtr_entries ADD COLUMN IF NOT EXISTS approved_by TEXT;
ALTER TABLE public.dtr_entries ADD COLUMN IF NOT EXISTS nightshift_repair BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.dtr_entries ADD COLUMN IF NOT EXISTS overtime_approved BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE public.dtr_entries
SET approved_by = NULLIF(TRIM((regexp_match(job, '\[APPR:\s*([^\]]+)\]'))[1]), '')
WHERE COALESCE(NULLIF(TRIM(approved_by), ''), '') = ''
  AND job ~* '\[APPR:\s*[^\]]+\]';

UPDATE public.dtr_entries
SET nightshift_repair = TRUE
WHERE COALESCE(nightshift_repair, FALSE) = FALSE
  AND (
    job ~* '\[NS_REPAIR\]'
    OR COALESCE(approved_by, '') ~* 'night\s*shift|operations?\s+(?:to\s+)?(?:fix|install|repair)|(?:fix|install|repair)\s+op|ns[\s/_-]*repair'
  );

CREATE INDEX IF NOT EXISTS idx_dtr_entries_user_workdate_created
  ON public.dtr_entries (user_id, work_date, created_at);

ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS platform TEXT NOT NULL DEFAULT 'android';
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS sound_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS sound_name TEXT NOT NULL DEFAULT 'bright';
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS vibration_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS is_installed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS installed_at TIMESTAMPTZ;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS app_version TEXT NOT NULL DEFAULT 'android-pwa-v3';
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE OR REPLACE FUNCTION public.register_android_device_prefs(
  p_platform TEXT DEFAULT 'android',
  p_sound_enabled BOOLEAN DEFAULT TRUE,
  p_sound_name TEXT DEFAULT 'bright',
  p_vibration_enabled BOOLEAN DEFAULT TRUE,
  p_is_installed BOOLEAN DEFAULT FALSE,
  p_user_agent TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_endpoint TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;
  v_endpoint := 'device:' || auth.uid()::TEXT || ':' || COALESCE(NULLIF(TRIM(p_platform), ''), 'android');
  INSERT INTO public.push_subscriptions (
    user_id, endpoint, user_agent, platform, sound_enabled, sound_name, vibration_enabled, is_installed, installed_at, app_version, updated_at
  )
  VALUES (
    auth.uid(),
    v_endpoint,
    p_user_agent,
    COALESCE(NULLIF(TRIM(p_platform), ''), 'android'),
    COALESCE(p_sound_enabled, TRUE),
    COALESCE(NULLIF(TRIM(p_sound_name), ''), 'bright'),
    COALESCE(p_vibration_enabled, TRUE),
    COALESCE(p_is_installed, FALSE),
    CASE WHEN COALESCE(p_is_installed, FALSE) THEN NOW() ELSE NULL END,
    'android-pwa-v3',
    NOW()
  )
  ON CONFLICT (endpoint) DO UPDATE SET
    user_id = auth.uid(),
    user_agent = COALESCE(EXCLUDED.user_agent, public.push_subscriptions.user_agent),
    platform = EXCLUDED.platform,
    sound_enabled = EXCLUDED.sound_enabled,
    sound_name = EXCLUDED.sound_name,
    vibration_enabled = EXCLUDED.vibration_enabled,
    is_installed = EXCLUDED.is_installed OR public.push_subscriptions.is_installed,
    installed_at = COALESCE(public.push_subscriptions.installed_at, EXCLUDED.installed_at),
    app_version = EXCLUDED.app_version,
    updated_at = NOW();
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_android_device_prefs(TEXT, BOOLEAN, TEXT, BOOLEAN, BOOLEAN, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';

/* 22. MULTI-SELECT DTR UNITS & 3D SPLASH LAUNCH PREFERENCES */
ALTER TABLE public.dtr_entries ADD COLUMN IF NOT EXISTS unit_names TEXT[] NOT NULL DEFAULT '{}'::TEXT[];

CREATE OR REPLACE FUNCTION public.extract_dtr_units(p_job TEXT)
RETURNS TEXT[]
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_raw TEXT;
  v_out TEXT[];
BEGIN
  IF p_job IS NULL THEN
    RETURN '{}'::TEXT[];
  END IF;
  v_raw := (regexp_match(p_job, '\[Unit:\s*([^\]]+)\]'))[1];
  IF COALESCE(TRIM(v_raw), '') = '' THEN
    RETURN '{}'::TEXT[];
  END IF;
  SELECT COALESCE(array_agg(DISTINCT TRIM(u)), '{}'::TEXT[])
  INTO v_out
  FROM unnest(regexp_split_to_array(v_raw, '[,;]+')) AS u
  WHERE TRIM(u) <> '';
  RETURN COALESCE(v_out, '{}'::TEXT[]);
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_sync_dtr_unit_names_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_parsed TEXT[];
BEGIN
  v_parsed := public.extract_dtr_units(NEW.job);
  IF COALESCE(array_length(v_parsed, 1), 0) > 0 THEN
    NEW.unit_names := v_parsed;
  ELSIF NEW.unit_names IS NULL THEN
    NEW.unit_names := '{}'::TEXT[];
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_dtr_unit_names ON public.dtr_entries;
CREATE TRIGGER trg_sync_dtr_unit_names
  BEFORE INSERT OR UPDATE OF job, unit_names ON public.dtr_entries
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_sync_dtr_unit_names_fn();

UPDATE public.dtr_entries
SET unit_names = public.extract_dtr_units(job)
WHERE COALESCE(array_length(unit_names, 1), 0) = 0
  AND job ~* '\[Unit:\s*[^\]]+\]';

CREATE INDEX IF NOT EXISTS idx_dtr_entries_unit_names_gin
  ON public.dtr_entries USING GIN (unit_names);

ALTER TABLE public.user_launcher_prefs
  ADD COLUMN IF NOT EXISTS splash_animation_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS last_splash_at TIMESTAMPTZ;

NOTIFY pgrst, 'reload schema';

/* 23. 5-SECOND MAIN SPLASH & ANDROID / IPHONE MOBILE APP SUPPORT */
ALTER TABLE public.user_launcher_prefs
  ADD COLUMN IF NOT EXISTS splash_duration_ms INTEGER NOT NULL DEFAULT 5000,
  ADD COLUMN IF NOT EXISTS mobile_platform TEXT NOT NULL DEFAULT 'web';

UPDATE public.user_launcher_prefs
SET splash_duration_ms = 5000
WHERE splash_duration_ms IS DISTINCT FROM 5000;

ALTER TABLE public.push_subscriptions
  ADD COLUMN IF NOT EXISTS os_family TEXT NOT NULL DEFAULT 'android',
  ADD COLUMN IF NOT EXISTS standalone_installed BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE public.push_subscriptions
SET os_family = CASE
      WHEN LOWER(COALESCE(platform, '')) = 'ios'
        OR COALESCE(user_agent, '') ~* 'iphone|ipad|ipod' THEN 'ios'
      WHEN LOWER(COALESCE(platform, '')) = 'android'
        OR COALESCE(user_agent, '') ~* 'android' THEN 'android'
      ELSE 'web'
    END,
    standalone_installed = COALESCE(is_installed, FALSE)
WHERE os_family IS DISTINCT FROM (
      CASE
        WHEN LOWER(COALESCE(platform, '')) = 'ios'
          OR COALESCE(user_agent, '') ~* 'iphone|ipad|ipod' THEN 'ios'
        WHEN LOWER(COALESCE(platform, '')) = 'android'
          OR COALESCE(user_agent, '') ~* 'android' THEN 'android'
        ELSE 'web'
      END
    )
   OR standalone_installed IS DISTINCT FROM COALESCE(is_installed, FALSE);

CREATE OR REPLACE FUNCTION public.register_mobile_device_prefs(
  p_platform TEXT DEFAULT 'android',
  p_sound_enabled BOOLEAN DEFAULT TRUE,
  p_sound_name TEXT DEFAULT 'bright',
  p_vibration_enabled BOOLEAN DEFAULT TRUE,
  p_is_installed BOOLEAN DEFAULT FALSE,
  p_user_agent TEXT DEFAULT NULL,
  p_splash_duration_ms INTEGER DEFAULT 5000
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_platform TEXT;
  v_os_family TEXT;
  v_endpoint TEXT;
  v_splash_ms INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  v_platform := LOWER(COALESCE(NULLIF(TRIM(p_platform), ''), 'android'));
  v_os_family := CASE
    WHEN v_platform = 'ios' OR COALESCE(p_user_agent, '') ~* 'iphone|ipad|ipod' THEN 'ios'
    WHEN v_platform = 'android' OR COALESCE(p_user_agent, '') ~* 'android' THEN 'android'
    ELSE 'web'
  END;
  v_splash_ms := GREATEST(1000, LEAST(10000, COALESCE(p_splash_duration_ms, 5000)));
  v_endpoint := 'device:' || auth.uid()::TEXT || ':' || v_os_family;

  INSERT INTO public.push_subscriptions (
    user_id, endpoint, user_agent, platform, os_family,
    sound_enabled, sound_name, vibration_enabled,
    is_installed, standalone_installed, installed_at, app_version, updated_at
  )
  VALUES (
    auth.uid(),
    v_endpoint,
    p_user_agent,
    v_os_family,
    v_os_family,
    COALESCE(p_sound_enabled, TRUE),
    COALESCE(NULLIF(TRIM(p_sound_name), ''), 'bright'),
    COALESCE(p_vibration_enabled, TRUE),
    COALESCE(p_is_installed, FALSE),
    COALESCE(p_is_installed, FALSE),
    CASE WHEN COALESCE(p_is_installed, FALSE) THEN NOW() ELSE NULL END,
    'mobile-pwa-v4',
    NOW()
  )
  ON CONFLICT (endpoint) DO UPDATE SET
    user_id = auth.uid(),
    user_agent = COALESCE(EXCLUDED.user_agent, public.push_subscriptions.user_agent),
    platform = EXCLUDED.platform,
    os_family = EXCLUDED.os_family,
    sound_enabled = EXCLUDED.sound_enabled,
    sound_name = EXCLUDED.sound_name,
    vibration_enabled = EXCLUDED.vibration_enabled,
    is_installed = EXCLUDED.is_installed OR public.push_subscriptions.is_installed,
    standalone_installed = EXCLUDED.standalone_installed OR public.push_subscriptions.standalone_installed,
    installed_at = COALESCE(public.push_subscriptions.installed_at, EXCLUDED.installed_at),
    app_version = EXCLUDED.app_version,
    updated_at = NOW();

  INSERT INTO public.user_launcher_prefs (
    user_id, splash_animation_enabled, splash_duration_ms, mobile_platform, last_splash_at, updated_at
  )
  VALUES (
    auth.uid(), TRUE, v_splash_ms, v_os_family, NOW(), NOW()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    splash_duration_ms = EXCLUDED.splash_duration_ms,
    mobile_platform = EXCLUDED.mobile_platform,
    last_splash_at = NOW(),
    updated_at = NOW();
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_mobile_device_prefs(TEXT, BOOLEAN, TEXT, BOOLEAN, BOOLEAN, TEXT, INTEGER) TO authenticated;

/* =====================================================================
   24. TIME LOG AI VISION RESCAN TRACKING & RLS UPDATE POLICY
   ===================================================================== */
ALTER TABLE public.dtr_time_logs
  ADD COLUMN IF NOT EXISTS ai_scan_status TEXT NOT NULL DEFAULT 'verified',
  ADD COLUMN IF NOT EXISTS ai_retry_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ai_error TEXT,
  ADD COLUMN IF NOT EXISTS ai_model TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DROP POLICY IF EXISTS dtr_time_logs_update ON public.dtr_time_logs;
CREATE POLICY dtr_time_logs_update ON public.dtr_time_logs
  FOR UPDATE
  USING (auth.uid() = user_id OR public.is_manager())
  WITH CHECK (auth.uid() = user_id OR public.is_manager());

UPDATE public.dtr_time_logs
SET
  ai_scan_status = CASE
    WHEN COALESCE(TRIM(time_24), '') <> '' AND dtr_entry_id IS NOT NULL THEN 'verified'
    WHEN COALESCE(ai_summary, '') ~* 'busy|pending|re-scan' THEN 'pending'
    WHEN COALESCE(TRIM(time_24), '') <> '' THEN 'verified'
    ELSE 'unreadable'
  END,
  updated_at = COALESCE(updated_at, created_at, NOW());

CREATE INDEX IF NOT EXISTS idx_dtr_time_logs_pending_scan
  ON public.dtr_time_logs (user_id, created_at DESC)
  WHERE ai_scan_status IN ('pending', 'unreadable', 'failed');

/* =====================================================================
   25. LOGIN SESSION PREFERENCES, REMEMBER-ME & AUTH SESSION LOGS
   ===================================================================== */
ALTER TABLE public.user_launcher_prefs
  ADD COLUMN IF NOT EXISTS remember_email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS last_auth_provider TEXT NOT NULL DEFAULT 'password',
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.auth_session_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'password',
  os_family TEXT NOT NULL DEFAULT 'web',
  remember_email BOOLEAN NOT NULL DEFAULT FALSE,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_session_logs_user_created
  ON public.auth_session_logs (user_id, created_at DESC);

ALTER TABLE public.auth_session_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS auth_session_logs_select ON public.auth_session_logs;
CREATE POLICY auth_session_logs_select ON public.auth_session_logs
  FOR SELECT
  USING (auth.uid() = user_id OR public.is_manager());

DROP POLICY IF EXISTS auth_session_logs_insert ON public.auth_session_logs;
CREATE POLICY auth_session_logs_insert ON public.auth_session_logs
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.record_login_session(
  p_provider TEXT DEFAULT 'password',
  p_platform TEXT DEFAULT 'web',
  p_remember_email BOOLEAN DEFAULT FALSE,
  p_user_agent TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_provider TEXT;
  v_os_family TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  v_provider := LOWER(COALESCE(NULLIF(TRIM(p_provider), ''), 'password'));
  IF v_provider NOT IN ('password', 'email', 'google', 'apple', 'facebook') THEN
    v_provider := 'password';
  END IF;

  v_os_family := LOWER(COALESCE(NULLIF(TRIM(p_platform), ''), 'web'));
  IF v_os_family NOT IN ('android', 'ios', 'web') THEN
    v_os_family := CASE
      WHEN COALESCE(p_user_agent, '') ~* 'iphone|ipad|ipod' THEN 'ios'
      WHEN COALESCE(p_user_agent, '') ~* 'android' THEN 'android'
      ELSE 'web'
    END;
  END IF;

  INSERT INTO public.user_launcher_prefs (
    user_id, remember_email_enabled, last_auth_provider, last_login_at, mobile_platform, updated_at
  )
  VALUES (
    auth.uid(), COALESCE(p_remember_email, FALSE), v_provider, NOW(), v_os_family, NOW()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    remember_email_enabled = EXCLUDED.remember_email_enabled,
    last_auth_provider = EXCLUDED.last_auth_provider,
    last_login_at = NOW(),
    mobile_platform = EXCLUDED.mobile_platform,
    updated_at = NOW();

  INSERT INTO public.auth_session_logs (
    user_id, provider, os_family, remember_email, user_agent
  )
  VALUES (
    auth.uid(), v_provider, v_os_family, COALESCE(p_remember_email, FALSE), LEFT(COALESCE(p_user_agent, ''), 220)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_login_session(TEXT, TEXT, BOOLEAN, TEXT) TO authenticated;

/* =====================================================================
   26. REMOVE APPLE AUTH PROVIDER, ADD 3D UI & PASSWORD VISIBILITY PREFS
   ===================================================================== */
ALTER TABLE public.user_launcher_prefs
  ADD COLUMN IF NOT EXISTS ui_3d_style_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS password_toggle_enabled BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE public.user_launcher_prefs
SET last_auth_provider = 'password',
    updated_at = NOW()
WHERE LOWER(COALESCE(last_auth_provider, '')) = 'apple';

UPDATE public.auth_session_logs
SET provider = 'password'
WHERE LOWER(COALESCE(provider, '')) = 'apple';

CREATE OR REPLACE FUNCTION public.record_login_session(
  p_provider TEXT DEFAULT 'password',
  p_platform TEXT DEFAULT 'web',
  p_remember_email BOOLEAN DEFAULT FALSE,
  p_user_agent TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_provider TEXT;
  v_os_family TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  v_provider := LOWER(COALESCE(NULLIF(TRIM(p_provider), ''), 'password'));
  IF v_provider NOT IN ('password', 'email', 'google', 'facebook') THEN
    v_provider := 'password';
  END IF;

  v_os_family := LOWER(COALESCE(NULLIF(TRIM(p_platform), ''), 'web'));
  IF v_os_family NOT IN ('android', 'ios', 'web') THEN
    v_os_family := CASE
      WHEN COALESCE(p_user_agent, '') ~* 'iphone|ipad|ipod' THEN 'ios'
      WHEN COALESCE(p_user_agent, '') ~* 'android' THEN 'android'
      ELSE 'web'
    END;
  END IF;

  INSERT INTO public.user_launcher_prefs (
    user_id, remember_email_enabled, ui_3d_style_enabled, password_toggle_enabled,
    last_auth_provider, last_login_at, mobile_platform, updated_at
  )
  VALUES (
    auth.uid(), COALESCE(p_remember_email, FALSE), TRUE, TRUE,
    v_provider, NOW(), v_os_family, NOW()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    remember_email_enabled = EXCLUDED.remember_email_enabled,
    ui_3d_style_enabled = TRUE,
    password_toggle_enabled = TRUE,
    last_auth_provider = EXCLUDED.last_auth_provider,
    last_login_at = NOW(),
    mobile_platform = EXCLUDED.mobile_platform,
    updated_at = NOW();

  INSERT INTO public.auth_session_logs (
    user_id, provider, os_family, remember_email, user_agent
  )
  VALUES (
    auth.uid(), v_provider, v_os_family, COALESCE(p_remember_email, FALSE), LEFT(COALESCE(p_user_agent, ''), 220)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_login_session(TEXT, TEXT, BOOLEAN, TEXT) TO authenticated;

/* ============================================================================
   27. UNIFIED LOGIN-SESSION APP STYLE & TYPOGRAPHY PREFERENCES
   ============================================================================ */
ALTER TABLE public.user_launcher_prefs
  ADD COLUMN IF NOT EXISTS unified_login_style_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS preferred_app_theme TEXT NOT NULL DEFAULT 'login_ceramic',
  ADD COLUMN IF NOT EXISTS preferred_font_family TEXT NOT NULL DEFAULT 'poppins';

UPDATE public.user_launcher_prefs
SET
  unified_login_style_enabled = TRUE,
  preferred_app_theme = COALESCE(NULLIF(TRIM(preferred_app_theme), ''), 'login_ceramic'),
  preferred_font_family = COALESCE(NULLIF(TRIM(preferred_font_family), ''), 'poppins');

CREATE OR REPLACE FUNCTION public.sync_ui_theme_prefs(
  p_theme TEXT DEFAULT 'login_ceramic',
  p_font TEXT DEFAULT 'poppins',
  p_unified BOOLEAN DEFAULT TRUE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_theme TEXT;
  v_font TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  v_theme := CASE WHEN LOWER(COALESCE(p_theme, '')) = 'obsidian_dark' THEN 'obsidian_dark' ELSE 'login_ceramic' END;
  v_font := LEFT(COALESCE(NULLIF(TRIM(p_font), ''), 'poppins'), 40);

  INSERT INTO public.user_launcher_prefs (
    user_id, ui_3d_style_enabled, unified_login_style_enabled, preferred_app_theme, preferred_font_family, updated_at
  )
  VALUES (
    auth.uid(), TRUE, COALESCE(p_unified, TRUE), v_theme, v_font, NOW()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    ui_3d_style_enabled = TRUE,
    unified_login_style_enabled = EXCLUDED.unified_login_style_enabled,
    preferred_app_theme = EXCLUDED.preferred_app_theme,
    preferred_font_family = EXCLUDED.preferred_font_family,
    updated_at = NOW();
END;
$$;

GRANT EXECUTE ON FUNCTION public.sync_ui_theme_prefs(TEXT, TEXT, BOOLEAN) TO authenticated;

/* ============================================================================
   28. CUSTOM HALF-SHEET DTR CUT-OFF DATE PREFERENCES
   ============================================================================ */
ALTER TABLE public.user_launcher_prefs
  ADD COLUMN IF NOT EXISTS dtr_cutoff_mode TEXT NOT NULL DEFAULT 'preset',
  ADD COLUMN IF NOT EXISTS dtr_custom_cutoff_start DATE,
  ADD COLUMN IF NOT EXISTS dtr_custom_cutoff_end DATE;

CREATE OR REPLACE FUNCTION public.save_dtr_cutoff_pref(
  p_mode TEXT DEFAULT 'preset',
  p_start DATE DEFAULT NULL,
  p_end DATE DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mode TEXT;
  v_start DATE;
  v_end DATE;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  v_mode := CASE WHEN LOWER(COALESCE(p_mode, '')) = 'custom' AND p_start IS NOT NULL AND p_end IS NOT NULL THEN 'custom' ELSE 'preset' END;
  IF v_mode = 'custom' THEN
    v_start := LEAST(p_start, p_end);
    v_end := GREATEST(p_start, p_end);
  ELSE
    v_start := NULL;
    v_end := NULL;
  END IF;

  INSERT INTO public.user_launcher_prefs (
    user_id, dtr_cutoff_mode, dtr_custom_cutoff_start, dtr_custom_cutoff_end, updated_at
  )
  VALUES (
    auth.uid(), v_mode, v_start, v_end, NOW()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    dtr_cutoff_mode = EXCLUDED.dtr_cutoff_mode,
    dtr_custom_cutoff_start = EXCLUDED.dtr_custom_cutoff_start,
    dtr_custom_cutoff_end = EXCLUDED.dtr_custom_cutoff_end,
    updated_at = NOW();
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_dtr_cutoff_pref(TEXT, DATE, DATE) TO authenticated;

/* ============================================================================
   29. HALF-SHEET COMPACT ZERO-SPACE TABLE & EXECUTE-ALL PREFERENCES
   ============================================================================ */
ALTER TABLE public.user_launcher_prefs
  ADD COLUMN IF NOT EXISTS dtr_halfsheet_compact BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS dtr_halfsheet_execute_all BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE public.user_launcher_prefs
SET
  dtr_halfsheet_compact = TRUE,
  dtr_halfsheet_execute_all = TRUE;

CREATE OR REPLACE FUNCTION public.save_dtr_halfsheet_display_pref(
  p_compact BOOLEAN DEFAULT TRUE,
  p_execute_all BOOLEAN DEFAULT TRUE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.user_launcher_prefs (
    user_id, dtr_halfsheet_compact, dtr_halfsheet_execute_all, updated_at
  )
  VALUES (
    auth.uid(), COALESCE(p_compact, TRUE), COALESCE(p_execute_all, TRUE), NOW()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    dtr_halfsheet_compact = EXCLUDED.dtr_halfsheet_compact,
    dtr_halfsheet_execute_all = EXCLUDED.dtr_halfsheet_execute_all,
    updated_at = NOW();
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_dtr_halfsheet_display_pref(BOOLEAN, BOOLEAN) TO authenticated;

/* ============================================================================
   30. HALF-SHEET SIGNATURE COMPACT WIDTH & EXPORT PARITY PREFERENCES
   ============================================================================ */
ALTER TABLE public.user_launcher_prefs
  ADD COLUMN IF NOT EXISTS dtr_signature_compact BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS dtr_signature_width_px INTEGER NOT NULL DEFAULT 230;

UPDATE public.user_launcher_prefs
SET
  dtr_signature_compact = TRUE,
  dtr_signature_width_px = 230
WHERE dtr_signature_width_px IS DISTINCT FROM 230
   OR dtr_signature_compact IS DISTINCT FROM TRUE;

CREATE OR REPLACE FUNCTION public.save_dtr_signature_display_pref(
  p_compact BOOLEAN DEFAULT TRUE,
  p_width_px INTEGER DEFAULT 230
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_width INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  v_width := GREATEST(180, LEAST(260, COALESCE(p_width_px, 230)));

  INSERT INTO public.user_launcher_prefs (
    user_id, dtr_signature_compact, dtr_signature_width_px, updated_at
  )
  VALUES (
    auth.uid(), COALESCE(p_compact, TRUE), v_width, NOW()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    dtr_signature_compact = EXCLUDED.dtr_signature_compact,
    dtr_signature_width_px = EXCLUDED.dtr_signature_width_px,
    updated_at = NOW();
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_dtr_signature_display_pref(BOOLEAN, INTEGER) TO authenticated;

/* ============================================================================
   31. DTR MANUAL DELETE (NO AUTO-CLEAR), PHONE MODEL SHELL & RESTORED THEME
   ============================================================================ */
ALTER TABLE public.user_launcher_prefs
  ADD COLUMN IF NOT EXISTS dtr_auto_clear_on_export BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS phone_model_type TEXT NOT NULL DEFAULT 'auto',
  ADD COLUMN IF NOT EXISTS restored_atmosphere_mode TEXT NOT NULL DEFAULT 'auto';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_user_launcher_prefs_phone_model_type'
  ) THEN
    ALTER TABLE public.user_launcher_prefs
      ADD CONSTRAINT chk_user_launcher_prefs_phone_model_type
      CHECK (phone_model_type IN ('auto', 'iphone', 'android', 'full'));
  END IF;
END $$;

UPDATE public.user_launcher_prefs
SET
  dtr_auto_clear_on_export = FALSE,
  phone_model_type = COALESCE(NULLIF(TRIM(phone_model_type), ''), 'auto'),
  preferred_app_theme = 'obsidian_dark',
  restored_atmosphere_mode = COALESCE(NULLIF(TRIM(restored_atmosphere_mode), ''), 'auto');

CREATE OR REPLACE FUNCTION public.save_phone_model_and_dtr_prefs(
  p_phone_model TEXT DEFAULT 'auto',
  p_auto_clear BOOLEAN DEFAULT FALSE,
  p_theme TEXT DEFAULT 'obsidian_dark',
  p_atmosphere TEXT DEFAULT 'auto'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_model TEXT;
  v_theme TEXT;
  v_atmos TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  v_model := LOWER(COALESCE(NULLIF(TRIM(p_phone_model), ''), 'auto'));
  IF v_model NOT IN ('auto', 'iphone', 'android', 'full') THEN
    v_model := 'auto';
  END IF;

  v_theme := CASE WHEN LOWER(COALESCE(p_theme, '')) = 'login_ceramic' THEN 'login_ceramic' ELSE 'obsidian_dark' END;
  v_atmos := LEFT(COALESCE(NULLIF(TRIM(p_atmosphere), ''), 'auto'), 40);

  INSERT INTO public.user_launcher_prefs (
    user_id, phone_model_type, dtr_auto_clear_on_export, preferred_app_theme, restored_atmosphere_mode, updated_at
  )
  VALUES (
    auth.uid(), v_model, COALESCE(p_auto_clear, FALSE), v_theme, v_atmos, NOW()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    phone_model_type = EXCLUDED.phone_model_type,
    dtr_auto_clear_on_export = EXCLUDED.dtr_auto_clear_on_export,
    preferred_app_theme = EXCLUDED.preferred_app_theme,
    restored_atmosphere_mode = EXCLUDED.restored_atmosphere_mode,
    updated_at = NOW();
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_phone_model_and_dtr_prefs(TEXT, BOOLEAN, TEXT, TEXT) TO authenticated;

/* ============================================================================
   32. NOTIFICATION MUSIC, PUSH-ON PREFERENCES & PHOTO EXIF/MANUAL FALLBACK
   ============================================================================ */
ALTER TABLE public.user_launcher_prefs
  ADD COLUMN IF NOT EXISTS notification_sound_source TEXT NOT NULL DEFAULT 'built-in',
  ADD COLUMN IF NOT EXISTS notification_sound_name TEXT NOT NULL DEFAULT 'melody',
  ADD COLUMN IF NOT EXISTS notification_alert_duration_sec INTEGER NOT NULL DEFAULT 15,
  ADD COLUMN IF NOT EXISTS custom_ringtone_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS push_on_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS vibration_enabled BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.push_subscriptions
  ADD COLUMN IF NOT EXISTS sound_source TEXT NOT NULL DEFAULT 'built-in',
  ADD COLUMN IF NOT EXISTS alert_duration_sec INTEGER NOT NULL DEFAULT 15,
  ADD COLUMN IF NOT EXISTS custom_ringtone_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS push_on_enabled BOOLEAN NOT NULL DEFAULT TRUE;

COMMENT ON COLUMN public.dtr_time_logs.ai_scan_status IS
  'Supported values: verified, exif_verified, manual_needed, manual_verified, pending, failed';

CREATE OR REPLACE FUNCTION public.save_notification_music_prefs(
  p_sound_source TEXT DEFAULT 'built-in',
  p_sound_name TEXT DEFAULT 'melody',
  p_alert_duration_sec INTEGER DEFAULT 15,
  p_custom_ringtone_name TEXT DEFAULT '',
  p_push_on BOOLEAN DEFAULT TRUE,
  p_vibration_enabled BOOLEAN DEFAULT TRUE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_source TEXT;
  v_sound TEXT;
  v_dur INTEGER;
  v_ring TEXT;
  v_push_on BOOLEAN;
  v_vib BOOLEAN;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  v_source := CASE WHEN LOWER(COALESCE(p_sound_source, '')) = 'custom' THEN 'custom' ELSE 'built-in' END;
  v_sound := LEFT(COALESCE(NULLIF(TRIM(p_sound_name), ''), 'melody'), 40);
  v_dur := GREATEST(0, LEAST(120, COALESCE(p_alert_duration_sec, 15)));
  v_ring := LEFT(COALESCE(TRIM(p_custom_ringtone_name), ''), 160);
  v_push_on := COALESCE(p_push_on, TRUE);
  v_vib := COALESCE(p_vibration_enabled, TRUE);

  INSERT INTO public.user_launcher_prefs (
    user_id,
    notification_sound_source,
    notification_sound_name,
    notification_alert_duration_sec,
    custom_ringtone_name,
    push_on_notifications,
    vibration_enabled,
    updated_at
  )
  VALUES (
    auth.uid(),
    v_source,
    v_sound,
    v_dur,
    v_ring,
    v_push_on,
    v_vib,
    NOW()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    notification_sound_source = EXCLUDED.notification_sound_source,
    notification_sound_name = EXCLUDED.notification_sound_name,
    notification_alert_duration_sec = EXCLUDED.notification_alert_duration_sec,
    custom_ringtone_name = EXCLUDED.custom_ringtone_name,
    push_on_notifications = EXCLUDED.push_on_notifications,
    vibration_enabled = EXCLUDED.vibration_enabled,
    updated_at = NOW();

  UPDATE public.push_subscriptions
  SET
    sound_name = v_sound,
    sound_source = v_source,
    alert_duration_sec = v_dur,
    custom_ringtone_name = v_ring,
    push_on_enabled = v_push_on,
    vibration_enabled = v_vib,
    updated_at = NOW()
  WHERE user_id = auth.uid();
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_notification_music_prefs(TEXT, TEXT, INTEGER, TEXT, BOOLEAN, BOOLEAN) TO authenticated;

NOTIFY pgrst, 'reload schema';

