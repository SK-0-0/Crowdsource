-- =============================================
-- Ocean Hazard Reporting - Database Schema
-- =============================================

-- 1. Profiles table (linked to auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Reports table
CREATE TABLE IF NOT EXISTS public.reports (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  hazard_type TEXT,
  description TEXT,
  image_url TEXT,
  isverified BOOLEAN DEFAULT NULL,
  severity TEXT DEFAULT NULL,
  severity_score DOUBLE PRECISION DEFAULT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Twitter data table (for NLP analysis)
CREATE TABLE IF NOT EXISTS public.twitterdata (
  id BIGSERIAL PRIMARY KEY,
  text TEXT,
  replies INTEGER DEFAULT 0,
  retweets INTEGER DEFAULT 0,
  likes INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  severity TEXT DEFAULT NULL,
  severity_score DOUBLE PRECISION DEFAULT NULL,
  isverified INTEGER DEFAULT 0,
  location TEXT DEFAULT NULL
);

-- =============================================
-- Row Level Security (RLS)
-- =============================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.twitterdata ENABLE ROW LEVEL SECURITY;

-- Profiles: users can read their own profile
CREATE POLICY "Users can read own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

-- Profiles: service role can read all (for admin dashboard)
CREATE POLICY "Service role can read all profiles"
  ON public.profiles FOR SELECT
  USING (auth.role() = 'service_role');

-- Reports: anyone authenticated can insert
CREATE POLICY "Authenticated users can insert reports"
  ON public.reports FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- Reports: anyone can read all reports (for map display)
CREATE POLICY "Anyone can read reports"
  ON public.reports FOR SELECT
  USING (true);

-- Reports: service role can update (for CNN analysis)
CREATE POLICY "Service role can update reports"
  ON public.reports FOR UPDATE
  USING (auth.role() = 'service_role');

-- Twitter data: anyone can read
CREATE POLICY "Anyone can read twitterdata"
  ON public.twitterdata FOR SELECT
  USING (true);

-- Twitter data: service role can insert/update
CREATE POLICY "Service role can modify twitterdata"
  ON public.twitterdata FOR ALL
  USING (auth.role() = 'service_role');

-- =============================================
-- Realtime (for live map updates)
-- =============================================
ALTER PUBLICATION supabase_realtime ADD TABLE public.reports;

-- =============================================
-- Auto-create profile on signup (trigger)
-- =============================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, role)
  VALUES (NEW.id, 'user');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- =============================================
-- Storage bucket for report images
-- =============================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('ReportImages', 'ReportImages', true)
ON CONFLICT (id) DO NOTHING;

-- Storage policy: anyone can read (public bucket)
CREATE POLICY "Public read access"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'ReportImages');

-- Storage policy: authenticated users can upload
CREATE POLICY "Authenticated users can upload"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'ReportImages');
