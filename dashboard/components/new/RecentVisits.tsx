"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { countStatuses } from "@/lib/format";
import { rowState, supabase, type VisitRow } from "@/lib/supabase";

type Row = Pick<VisitRow, "id" | "name" | "updated_at" | "state">;

/** Visits stored in Supabase, newest first. Hidden when Supabase isn't configured. */
export function RecentVisits() {
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void supabase
      .from("visits")
      .select("id,name,updated_at,state")
      .order("updated_at", { ascending: false })
      .limit(8)
      .then(({ data }) => {
        if (alive) setRows((data as Row[] | null) ?? []);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!supabase || !rows?.length) return null;

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[19px] font-bold text-ink">Recent</h2>
      <ul className="panel flex flex-col p-2">
        {rows.map((r) => {
          const s = rowState(r);
          const c = s ? countStatuses(s) : null;
          const pct = c && c.total ? Math.round((c.filled / c.total) * 100) : null;
          return (
            <li key={r.id}>
              <Link
                href={`/visit/${encodeURIComponent(r.id)}`}
                className="flex items-center gap-4 rounded-2xl px-4 py-3 transition hover:bg-tile"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[15px] font-bold text-ink">{r.name ?? r.id}</span>
                  <span className="tnum text-[13px] text-ink-soft">
                    {new Date(r.updated_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
                  </span>
                </span>
                {pct !== null && <span className="tnum text-[14px] text-ink-soft">{pct}%</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
