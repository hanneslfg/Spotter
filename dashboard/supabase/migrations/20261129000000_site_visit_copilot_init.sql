-- Site Visit Copilot: cloud storage for visits (Supabase project "site-visit-copilot", org tabl).
-- The backend (service role) is the only writer. The dashboard reads with the publishable key.

-- One row per visit. `state` is the CONTRACTS.md §3 object, kept whole.
create table public.visits (
  id text primary key,
  name text,
  address text,
  checklist_id text not null default 'example',
  status text not null default 'active' check (status in ('active', 'done', 'archived')),
  state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.visits is 'One site visit. state = the full checklist state object from CONTRACTS.md section 3.';

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger visits_touch_updated_at
before update on public.visits
for each row execute function public.touch_updated_at();

-- Homeowner upload links (Vonage SMS + Verify). Holds phone numbers: backend only.
create table public.homeowner_links (
  token text primary key,
  visit_id text not null references public.visits (id) on delete cascade,
  phone text not null,
  verify_request_id text,
  verified_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index homeowner_links_visit_id_idx on public.homeowner_links (visit_id);

-- Every LLM call (step, latency, tokens), replacing backend/runs/calls.jsonl. Backend only.
create table public.llm_calls (
  id bigint generated always as identity primary key,
  visit_id text references public.visits (id) on delete set null,
  step text not null,
  model text,
  latency_ms integer,
  input_tokens integer,
  output_tokens integer,
  ok boolean not null default true,
  error text,
  created_at timestamptz not null default now()
);
create index llm_calls_visit_id_idx on public.llm_calls (visit_id);
create index llm_calls_step_idx on public.llm_calls (step);

-- Output of eval/run.py, newest row = what /eval shows.
create table public.eval_reports (
  id bigint generated always as identity primary key,
  report jsonb not null,
  created_at timestamptz not null default now()
);
create index eval_reports_created_at_idx on public.eval_reports (created_at desc);

-- RLS: on everywhere. Read-only for the dashboard on visits and eval_reports.
alter table public.visits enable row level security;
alter table public.homeowner_links enable row level security;
alter table public.llm_calls enable row level security;
alter table public.eval_reports enable row level security;

create policy "dashboard reads visits" on public.visits
  for select to anon, authenticated using (true);
create policy "dashboard reads eval reports" on public.eval_reports
  for select to anon, authenticated using (true);

-- Live updates for the dashboard.
alter publication supabase_realtime add table public.visits;

-- Photos: {visit_id}/{photo_id}.jpg, public so <img> tags work without signing.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('visit-photos', 'visit-photos', true, 15728640, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
