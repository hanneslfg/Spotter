// Display helpers only: labels, colours, time formatting. No business rules.

import type { ChecklistItem, FlagLevel, ItemStatus, VisitState } from "./types";

export const STATUS_META: Record<
  ItemStatus,
  { label: string; color: "success" | "default" | "warning" | "accent"; bar: string }
> = {
  filled: { label: "Filled", color: "success", bar: "bg-success" },
  missing: { label: "Missing", color: "default", bar: "bg-default-foreground/25" },
  conflict: { label: "Conflict", color: "warning", bar: "bg-warning" },
  needs_human: { label: "Needs human", color: "accent", bar: "bg-accent" },
  not_applicable: { label: "n/a", color: "default", bar: "bg-transparent" },
};

export const LEVEL_ORDER: Record<FlagLevel, number> = { high: 0, medium: 1, low: 2 };

export const LEVEL_META: Record<FlagLevel, { label: string; color: "danger" | "warning" | "default"; bar: string }> = {
  high: { label: "High", color: "danger", bar: "bg-danger" },
  medium: { label: "Medium", color: "warning", bar: "bg-warning" },
  low: { label: "Low", color: "default", bar: "bg-default-foreground/30" },
};

export const KIND_LABEL: Record<string, string> = {
  missing: "Missing",
  conflict: "Conflict",
  overlooked: "Overlooked",
  quality: "Photo quality",
};

const clockFmt = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export function formatClock(ts: number): string {
  return clockFmt.format(new Date(ts));
}

/** Transcript offsets (start_ms) as m:ss / h:mm:ss. */
export function formatOffset(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function formatPercent(x: number): string {
  return `${Math.round(Math.max(0, Math.min(1, x)) * 100)}%`;
}

/** "PV: Roof planning" under block "PV" → "Roof planning". */
export function segmentTitle(block: string, segment: string): string {
  const prefix = `${block}:`;
  return segment.startsWith(prefix) ? segment.slice(prefix.length).trim() : segment;
}

export function humanize(s: string): string {
  const t = s.replace(/[_-]+/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function isInputItem(it: ChecklistItem): boolean {
  return it.type !== "Title" && it.type !== "Description";
}

export type Counters = { filled: number; missing: number; conflicts: number; needsHuman: number; flags: number; total: number };

/** Tallies of what the backend already decided; used for the header counters. */
export function countStatuses(state: VisitState): Counters {
  const c: Counters = { filled: 0, missing: 0, conflicts: 0, needsHuman: 0, flags: state.flags.length, total: 0 };
  for (const it of Object.values(state.items)) {
    if (!it.visible || it.status === "not_applicable") continue;
    c.total += 1;
    if (it.status === "filled") c.filled += 1;
    else if (it.status === "missing") c.missing += 1;
    else if (it.status === "conflict") c.conflicts += 1;
    else if (it.status === "needs_human") c.needsHuman += 1;
  }
  return c;
}

export type SegmentGroup = { segment: string; title: string; items: [string, ChecklistItem][] };
export type BlockGroup = { block: string; segments: SegmentGroup[] };

/** Block > Segment > Item, in the order items appear in the state. Hidden items are skipped. */
export function groupItems(items: Record<string, ChecklistItem>): BlockGroup[] {
  const blocks: BlockGroup[] = [];
  const blockIdx = new Map<string, BlockGroup>();
  const segIdx = new Map<string, SegmentGroup>();
  for (const [id, it] of Object.entries(items)) {
    if (!it.visible) continue;
    let b = blockIdx.get(it.block);
    if (!b) {
      b = { block: it.block, segments: [] };
      blockIdx.set(it.block, b);
      blocks.push(b);
    }
    const sk = `${it.block}\u0000${it.segment}`;
    let s = segIdx.get(sk);
    if (!s) {
      s = { segment: it.segment, title: segmentTitle(it.block, it.segment), items: [] };
      segIdx.set(sk, s);
      b.segments.push(s);
    }
    s.items.push([id, it]);
  }
  return blocks;
}
