"use client";

import { useMemo } from "react";
import { groupItems, isInputItem, type BlockGroup } from "@/lib/format";
import type { ChecklistItem } from "@/lib/types";
import { Flame, House, ListUl, SignatureIcon, Sun, Thunderbolt } from "./icons";
import { ItemRow } from "./ItemRow";
import { useVisitCtx, type ChecklistFilter } from "./VisitContext";

function BlockIcon({ block, className }: { block: string; className?: string }) {
  const b = block.toLowerCase();
  if (b.includes("pv") || b.includes("solar") || b.includes("roof")) return <Sun className={className} />;
  if (b.includes("heat") || b.includes("wärme")) return <Flame className={className} />;
  if (b.includes("elec") || b.includes("meter") || b.includes("strom")) return <Thunderbolt className={className} />;
  if (b.includes("hand") || b.includes("sign")) return <SignatureIcon className={className} />;
  if (b.includes("general") || b.includes("build") || b.includes("house")) return <House className={className} />;
  return <ListUl className={className} />;
}

function valueText(it: ChecklistItem) {
  return Array.isArray(it.value) ? it.value.join(" ") : (it.value ?? "");
}

function matches(it: ChecklistItem, f: ChecklistFilter, q: string) {
  if (q) {
    if (!isInputItem(it)) return false;
    const hay = `${it.label} ${valueText(it)} ${it.segment} ${it.note ?? ""}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  if (f === "all") return true;
  if (!isInputItem(it)) return false;
  if (f === "filled") return it.status === "filled";
  return it.status === "missing" || it.status === "conflict" || it.status === "needs_human";
}

function BlockSection({ group, filter, query }: { group: BlockGroup; filter: ChecklistFilter; query: string }) {
  const all = group.segments.flatMap((s) => s.items).filter(([, it]) => isInputItem(it));
  const filled = all.filter(([, it]) => it.status === "filled").length;
  const segments = group.segments
    .map((s) => ({ ...s, items: s.items.filter(([, it]) => matches(it, filter, query)) }))
    .filter((s) => s.items.some(([, it]) => isInputItem(it)));
  if (!segments.length) return null;

  return (
    <section className="flex flex-col gap-3">
      <header className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-full bg-tile text-ink">
          <BlockIcon block={group.block} className="size-5" />
        </span>
        <h2 className="text-[19px] font-bold text-ink">{group.block}</h2>
        <span className="tnum text-[14px] text-ink-soft">
          {filled}/{all.length}
        </span>
      </header>
      {segments.map((s) => (
        <div key={s.segment} className="flex flex-col gap-1.5 rounded-[20px] bg-tile p-1.5">
          <h3 className="px-3.5 pb-1 pt-2.5 text-[13px] font-medium text-ink-soft">{s.title}</h3>
          {s.items.map(([id, it]) => (
            <ItemRow key={id} itemId={id} item={it} />
          ))}
        </div>
      ))}
    </section>
  );
}

export function Checklist() {
  const { state, filter, query } = useVisitCtx();
  const groups = useMemo(() => (state ? groupItems(state.items) : []), [state]);
  const q = query.trim().toLowerCase();
  if (!state) return null;
  return (
    <div className="flex flex-col gap-8">
      {groups.map((g) => (
        <BlockSection key={g.block} group={g} filter={filter} query={q} />
      ))}
    </div>
  );
}
