-- jsonb reorders object keys; the checklist order lives in the key order of state.items.
-- json stores the text as written, so the order the backend sends is the order the dashboard shows.
alter table public.visits alter column state drop default;
alter table public.visits alter column state type json using state::json;
alter table public.visits alter column state set default '{}'::json;
comment on column public.visits.state is 'CONTRACTS.md section 3 state object. json (not jsonb) on purpose: keeps the item order.';
