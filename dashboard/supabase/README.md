# Supabase

Project `site-visit-copilot` (org **tabl**, Frankfurt, free plan): `https://rzhukxaafpxpdrwwoomb.supabase.co`.
These migrations are already applied there; they're here so the schema is in the repo.

| Table | Who writes | Who reads |
|---|---|---|
| `visits` (`state` = CONTRACTS.md §3 object, `json` to keep item order) | backend | dashboard (publishable key, Realtime) |
| `eval_reports` (`report` = eval/report.json) | eval/run.py | dashboard `/eval` |
| `homeowner_links` (phone numbers) | backend | backend only |
| `llm_calls` | backend | backend only |

Storage bucket `visit-photos` (public): `{visit_id}/{photo_id}.jpg`. Put the public URL in `state.photos[id].url`.

Seeded row: `visits.id = 'mueller-pankow'` (the fixture), open it at `/visit/mueller-pankow`.

The backend needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (Supabase dashboard → Project settings → API keys).
Never commit the service role key.

Write `state` as one JSON document per change (same 250 ms throttle as the socket), and keep `state.updated_at`
increasing: the dashboard ignores a state older than the one it shows.

Privacy: anyone with the publishable key can read `visits` and the photos. Fine for a demo with fictional data;
for real homeowners, add Supabase Auth for consultants and scope the policies.
