// Supabase project "site-visit-copilot" (org tabl). The dashboard only reads, with the publishable
// key; RLS lets it select from `visits` and `eval_reports` and nothing else. The backend writes with
// the service role key. Without these env vars the dashboard falls back to the backend socket only.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { VisitState } from "./types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;

export type VisitRow = {
  id: string;
  name: string | null;
  address: string | null;
  checklist_id: string;
  status: "active" | "done" | "archived";
  state: VisitState | Record<string, never>;
  created_at: string;
  updated_at: string;
};

/** A row's state is usable once the backend has written the contract object into it. */
export function rowState(row: Pick<VisitRow, "state"> | null | undefined): VisitState | null {
  const s = row?.state as VisitState | undefined;
  return s && typeof s === "object" && s.items ? s : null;
}
