-- =============================================================================
-- RAKSHA AI - Supabase Storage Bucket & Realtime Publication
-- Migration: 006_storage_and_realtime.sql
-- =============================================================================

-- Create private storage bucket for incident photo/video evidence
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'incident-evidence',
  'incident-evidence',
  FALSE,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']
)
ON CONFLICT (id) DO NOTHING;

-- RLS policies on storage.objects for incident-evidence
DO $$ BEGIN
  CREATE POLICY "Authenticated users can upload incident evidence"
    ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'incident-evidence');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE POLICY "Users and admins read authorized incident evidence"
    ON storage.objects FOR SELECT TO authenticated
    USING (
      bucket_id = 'incident-evidence'
      AND (
        auth.uid() = owner
        OR public.has_role(auth.uid(), 'admin')
        OR public.has_role(auth.uid(), 'responder')
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Enable Supabase Realtime for live emergency coordination tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN SELECT unnest(ARRAY[
    'emergency_incidents',
    'notifications',
    'rescue_assignments',
    'delivery_assignments',
    'vehicle_locations',
    'ai_agent_runs'
  ])
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END LOOP;
END $$;
