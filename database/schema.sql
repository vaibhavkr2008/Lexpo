-- Run against a Neon database with its Data API and Managed Better Auth enabled.
-- Exposed projects are private to the authenticated account.
CREATE TABLE public.lexpo_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL DEFAULT auth.user_id(),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  project jsonb NOT NULL CHECK (jsonb_typeof(project) = 'object' AND octet_length(project::text) <= 2000000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.lexpo_projects ENABLE ROW LEVEL SECURITY;
CREATE POLICY lexpo_select ON public.lexpo_projects FOR SELECT TO authenticated USING (user_id = auth.user_id());
CREATE POLICY lexpo_insert ON public.lexpo_projects FOR INSERT TO authenticated WITH CHECK (user_id = auth.user_id());
CREATE POLICY lexpo_update ON public.lexpo_projects FOR UPDATE TO authenticated USING (user_id = auth.user_id()) WITH CHECK (user_id = auth.user_id());
CREATE POLICY lexpo_delete ON public.lexpo_projects FOR DELETE TO authenticated USING (user_id = auth.user_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lexpo_projects TO authenticated;
CREATE INDEX lexpo_projects_owner_updated ON public.lexpo_projects (user_id, updated_at DESC);

CREATE FUNCTION public.lexpo_touch_project() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER lexpo_touch_project BEFORE UPDATE ON public.lexpo_projects FOR EACH ROW EXECUTE FUNCTION public.lexpo_touch_project();
