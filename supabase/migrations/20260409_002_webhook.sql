-- =============================================
-- Auto-analyze reports via ML backend
-- Uses pg_net for async HTTP calls on INSERT
-- =============================================

-- Enable pg_net for HTTP calls from DB
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- Config table to store the ML backend URL
CREATE TABLE IF NOT EXISTS public.app_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Insert placeholder (update after Railway deploy)
INSERT INTO public.app_config (key, value)
VALUES ('ml_backend_url', '')
ON CONFLICT (key) DO NOTHING;

-- Trigger function: POST to ML backend on new report
CREATE OR REPLACE FUNCTION public.notify_ml_backend()
RETURNS TRIGGER AS $$
DECLARE
  backend_url TEXT;
BEGIN
  SELECT value INTO backend_url
  FROM public.app_config
  WHERE key = 'ml_backend_url';

  IF backend_url IS NULL OR backend_url = '' THEN
    RETURN NEW;
  END IF;

  PERFORM net.http_post(
    url := backend_url || '/api/webhook/report-created',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := jsonb_build_object(
      'type', 'INSERT',
      'table', 'reports',
      'record', jsonb_build_object(
        'id', NEW.id,
        'description', NEW.description,
        'image_url', NEW.image_url,
        'hazard_type', NEW.hazard_type,
        'latitude', NEW.latitude,
        'longitude', NEW.longitude
      )
    )
  );

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'ML webhook failed: %', SQLERRM;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger
DROP TRIGGER IF EXISTS on_report_insert_ml ON public.reports;
CREATE TRIGGER on_report_insert_ml
  AFTER INSERT ON public.reports
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_ml_backend();
