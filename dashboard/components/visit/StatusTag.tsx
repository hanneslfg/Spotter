import { STATUS_META } from "@/lib/format";
import type { ItemStatus } from "@/lib/types";
import { Check } from "./icons";

// Solid tags only where someone has to act (like the reference's "Urgent" / "To-do").
// Filled and missing stay as plain text so the list doesn't turn into a wall of chips.
export function StatusTag({ status, className = "" }: { status: ItemStatus; className?: string }) {
  if (status === "filled") {
    return (
      <span className={`inline-flex h-6 shrink-0 items-center gap-1 text-[13px] font-medium text-emerald-700 ${className}`}>
        <Check className="size-3.5" />
        Filled
      </span>
    );
  }
  if (status === "missing" || status === "not_applicable") {
    return <span className={`inline-flex h-6 shrink-0 items-center text-[13px] text-ink-soft ${className}`}>{STATUS_META[status].label}</span>;
  }
  const solid = status === "conflict" ? "bg-amber-500 text-white" : "bg-hl text-white";
  return (
    <span className={`inline-flex h-6 shrink-0 items-center rounded-[7px] px-2 text-[12px] font-medium ${solid} ${className}`}>
      {STATUS_META[status].label}
    </span>
  );
}

export function HumanTag() {
  return (
    <span className="inline-flex h-6 shrink-0 items-center rounded-[7px] bg-ink px-2 text-[12px] font-medium text-white">
      Human
    </span>
  );
}
