import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Rail } from "@/components/shell/Rail";
import { supabase } from "@/lib/supabase";

export const metadata: Metadata = { title: "Eval · Site Visit Copilot" };

// The eval session owns the report format. This page renders whatever it finds:
// summary numbers, one row per visit, latency per step, and the raw JSON.

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Obj = { [k: string]: Json };

const REPORT_PATH = process.env.EVAL_REPORT_PATH || path.resolve(/*turbopackIgnore: true*/ process.cwd(), "..", "eval", "report.json");

type Loaded = { report: Obj | null; error: string | null; source: string };

// Newest row of public.eval_reports first (written by eval/run.py), then the local file.
async function loadReport(): Promise<Loaded> {
  if (supabase) {
    const { data, error } = await supabase
      .from("eval_reports")
      .select("report, created_at")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!error && data && isObj(data.report as Json)) {
      return { report: data.report as Obj, error: null, source: `Supabase, ${new Date(data.created_at).toLocaleString("en-GB")}` };
    }
  }
  return { ...(await loadFile()), source: REPORT_PATH };
}

async function loadFile(): Promise<{ report: Obj | null; error: string | null }> {
  try {
    const raw = await readFile(/*turbopackIgnore: true*/ REPORT_PATH, "utf8");
    const parsed = JSON.parse(raw) as Json;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { report: null, error: "report.json is not an object" };
    return { report: parsed, error: null };
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code === "ENOENT") return { report: null, error: null };
    return { report: null, error: err.message };
  }
}

function isObj(v: Json | undefined): v is Obj {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
const pick = (o: Obj, keys: string[]) => keys.map((k) => o[k]).find((v) => v !== undefined);

function flatten(o: Obj, prefix = ""): Record<string, Json> {
  const out: Record<string, Json> = {};
  for (const [k, v] of Object.entries(o)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (isObj(v) && !prefix) Object.assign(out, flatten(v, key));
    else out[key] = v;
  }
  return out;
}

const RATE_HINT = /(accuracy|recall|precision|rate|share|pct|percent|f1|score)/i;

function fmt(key: string, v: Json): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "number") {
    if (/(_ms$|^ms$|latency)/i.test(key)) return `${Math.round(v).toLocaleString("en")} ms`;
    if (RATE_HINT.test(key) && v >= 0 && v <= 1) return `${(v * 100).toFixed(v === 1 || v === 0 ? 0 : 1)}%`;
    return Number.isInteger(v) ? v.toLocaleString("en") : v.toFixed(2);
  }
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}

function label(key: string) {
  const t = key.replace(/[._]+/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function tone(key: string, v: Json): string {
  if (typeof v !== "number") return "";
  if (/invent/i.test(key)) return v > 0 ? "text-danger font-semibold" : "text-success font-semibold";
  if (RATE_HINT.test(key) && v >= 0 && v <= 1) return v >= 0.85 ? "text-success" : v >= 0.6 ? "text-warning-soft-foreground" : "text-danger";
  return "";
}

function Table({ rows, first }: { rows: Record<string, Json>[]; first?: string }) {
  const cols = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  if (first) cols.sort((a, b) => (a === first ? -1 : b === first ? 1 : 0));
  return (
    <div className="panel overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-black/[0.06] text-left">
            {cols.map((c) => (
              <th key={c} className="whitespace-nowrap px-4 py-3 text-[13px] font-medium text-ink-soft">
                {label(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-black/[0.05] last:border-b-0">
              {cols.map((c) => (
                <td key={c} className={`whitespace-nowrap px-4 py-2.5 tabular-nums ${c === first ? "font-medium" : ""} ${tone(c, r[c])}`}>
                  {fmt(c, r[c])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function toRows(v: Json | undefined, idKey: string): Record<string, Json>[] {
  if (Array.isArray(v)) return v.filter(isObj).map((o) => flatten(o));
  if (isObj(v)) return Object.entries(v).map(([k, o]) => ({ [idKey]: k, ...(isObj(o) ? flatten(o) : { value: o }) }));
  return [];
}

export default async function EvalPage() {
  await connection(); // read the file on every request
  const { report, error, source } = await loadReport();

  const summary = report ? pick(report, ["total", "totals", "summary", "overall"]) : undefined;
  const visits = report ? pick(report, ["visits", "per_visit", "results"]) : undefined;
  const latency = report ? pick(report, ["latency", "latency_ms", "steps", "timings"]) : undefined;
  const generated = report ? pick(report, ["generated_at", "created_at", "timestamp"]) : undefined;
  const summaryFlat = isObj(summary) ? flatten(summary) : null;
  const visitRows = toRows(visits, "visit");
  const latencyRows = toRows(latency, "step");

  return (
    <div className="app-bg flex min-h-dvh gap-5 p-5">
      <Rail active="eval" />
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 py-6">
        <header className="flex flex-col gap-1">
          <h1 className="text-[32px] font-bold leading-tight text-ink">Evaluation</h1>
        </header>

        {!report ? (
          <div className="panel flex flex-col items-center gap-3 px-6 py-20 text-center">
            <p className="text-lg font-bold">{error ? "Can’t read the report" : "No report yet"}</p>
            <p className="max-w-lg text-sm text-ink-soft">
              {error ?? (
                <code className="font-mono text-ink">python eval/run.py</code>
              )}
            </p>
            <p className="font-mono text-xs text-ink-soft">{supabase ? "eval_reports table, then " : ""}{REPORT_PATH}</p>
          </div>
        ) : (
          <>
            <p className="-mt-4 text-sm text-ink-soft">
              {generated !== undefined ? `Generated ${fmt("generated", generated)} · ` : ""}
              {source}
            </p>
            {summaryFlat && (
              <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {Object.entries(summaryFlat)
                  .filter(([, v]) => typeof v === "number")
                  // the jury metric goes first
                  .sort(([a], [b]) => Number(/invent/i.test(b)) - Number(/invent/i.test(a)))
                  .map(([k, v]) => (
                    <div key={k} className="panel flex flex-col gap-1 px-5 py-4">
                      <span className="text-[13px] text-ink-soft">{label(k)}</span>
                      <span className={`text-2xl font-semibold tabular-nums ${tone(k, v)}`}>{fmt(k, v)}</span>
                    </div>
                  ))}
              </section>
            )}
            {visitRows.length > 0 && (
              <section className="flex flex-col gap-3">
                <h2 className="text-lg font-bold">Per visit</h2>
                <Table rows={visitRows} first={visitRows.some((r) => "visit_id" in r) ? "visit_id" : "visit"} />
              </section>
            )}
            {latencyRows.length > 0 && (
              <section className="flex flex-col gap-3">
                <h2 className="text-lg font-bold">Latency</h2>
                <Table rows={latencyRows} first="step" />
              </section>
            )}
            <details className="panel p-5">
              <summary className="cursor-pointer text-sm font-medium">report.json</summary>
              <pre className="mt-3 max-h-[480px] overflow-auto text-xs">{JSON.stringify(report, null, 2)}</pre>
            </details>
          </>
        )}
      </div>
    </div>
  );
}
