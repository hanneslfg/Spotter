"use client";

import { Tooltip } from "@heroui/react";
import { useMemo, type UIEventHandler } from "react";
import { countStatuses, formatClock } from "@/lib/format";
import { ago, formatDay, useNow } from "@/lib/useNow";
import { Checklist } from "./Checklist";
import { Eye, Glasses, House, VolumeFill } from "./icons";
import { useVisitCtx, type ChecklistFilter } from "./VisitContext";

function Counter({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-1.5 px-3">
      <span key={value} className={`counter-pop tnum text-[34px] font-light leading-none ${tone ?? "text-ink"}`}>
        {value}
      </span>
      <span className="text-[13px] text-ink-soft">{label}</span>
    </div>
  );
}

function Hero() {
  const { state, visitName, photoSrc, connection, cloud, filter, setFilter, follow, setFollow } = useVisitCtx();
  const c = useMemo(() => (state ? countStatuses(state) : null), [state]);
  const cover = useMemo(() => {
    if (!state) return null;
    const entries = Object.entries(state.photos);
    const roof = entries.find(([, p]) => /roof|house|facade|street/i.test(p.category));
    return (roof ?? entries[0])?.[0] ?? null;
  }, [state]);
  if (!state || !c) return null;
  const src = cover ? photoSrc(cover) : null;
  const pct = c.total ? Math.round((c.filled / c.total) * 100) : 0;
  const open = c.missing + c.conflicts + c.needsHuman;
  const filters: { id: ChecklistFilter; label: string; n: number }[] = [
    { id: "all", label: "All", n: c.total },
    { id: "open", label: "Open", n: open },
    { id: "filled", label: "Filled", n: c.filled },
  ];
  const live = connection === "open" || cloud === "on";

  return (
    <div className="flex flex-col gap-6 px-8 pt-6">
      <div className="flex items-center justify-between text-[13px] text-ink-soft">
        <span className="flex items-center gap-2">
          <span className={`size-2 rounded-full ${live ? "animate-pulse bg-danger" : connection === "fixture" ? "bg-black/20" : "animate-pulse bg-amber-500"}`} />
          {live ? "Live" : connection === "fixture" ? "Sample" : "Reconnecting"}
        </span>
        <span className="tnum">
          {formatDay(state.updated_at)}, {formatClock(state.updated_at)}
        </span>
      </div>

      <div className="flex flex-col items-center gap-3.5 text-center">
        <div className="relative">
          <span className="grid size-[88px] place-items-center overflow-hidden rounded-full bg-tile">
            {src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={src} alt="" className="size-full object-cover" />
            ) : (
              <House className="size-8 text-ink-soft" />
            )}
          </span>
          <span className="absolute bottom-0 right-0 grid size-7 place-items-center rounded-full bg-ink text-white ring-[3px] ring-white">
            <Glasses className="size-4" />
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <h1 className="text-[24px] font-bold leading-tight text-ink">{visitName}</h1>
          <span className="tnum text-[14px] text-ink-soft">{pct}% complete</span>
        </div>
        <div className="flex items-center gap-2">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              data-active={filter === f.id}
              className="icon-btn inline-flex h-10 gap-2 px-4 text-[14px] font-medium"
            >
              {f.label}
              <span className={`tnum ${filter === f.id ? "text-white/60" : "text-ink-soft"}`}>{f.n}</span>
            </button>
          ))}
          {connection !== "fixture" && (
            <Tooltip delay={150}>
              <Tooltip.Trigger>
                <button
                  type="button"
                  aria-label="Follow live"
                  aria-pressed={follow}
                  data-active={follow}
                  onClick={() => setFollow(!follow)}
                  className="icon-btn size-10"
                >
                  <Eye className="size-[18px]" />
                </button>
              </Tooltip.Trigger>
              <Tooltip.Content>
                <p>{follow ? "Scrolling to each change. Click to stop." : "Scroll to each change"}</p>
              </Tooltip.Content>
            </Tooltip>
          )}
        </div>
      </div>

      <div className="flex divide-x divide-black/[0.06] rounded-[20px] bg-tile py-5">
        <Counter label="Filled" value={c.filled} />
        <Counter label="Missing" value={c.missing} />
        <Counter label="Conflicts" value={c.conflicts} tone={c.conflicts ? "text-amber-600" : undefined} />
        <Counter label="Flags" value={c.flags} tone={c.flags ? "text-danger" : undefined} />
      </div>
    </div>
  );
}

function LastSaid() {
  const { lastSay } = useVisitCtx();
  const now = useNow(5000);
  const speak = () => {
    if (!lastSay || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(lastSay.text));
  };
  return (
    <div className="px-5 pb-5">
      <div className="flex items-center gap-4 rounded-[20px] bg-tile py-3 pl-4 pr-3">
        <Glasses className="size-5 shrink-0 text-ink-soft" />
        <p key={lastSay?.ts} className={`say-in min-w-0 flex-1 truncate text-[16px] ${lastSay ? "font-medium text-ink" : "text-ink-soft"}`}>
          {lastSay ? lastSay.text : "Nothing said yet"}
        </p>
        {lastSay && <span className="tnum shrink-0 text-[13px] text-ink-soft">{ago(now - lastSay.ts)}</span>}
        <button
          type="button"
          aria-label="Play it here"
          disabled={!lastSay}
          onClick={speak}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-white transition hover:bg-ink/85 disabled:opacity-30"
        >
          <VolumeFill className="size-4" />
        </button>
      </div>
    </div>
  );
}

export function CenterPanel({ onUserScroll }: { onUserScroll: UIEventHandler<HTMLDivElement> }) {
  return (
    <section className="panel flex min-h-0 flex-col overflow-hidden">
      <div
        id="checklist-scroll"
        className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
        onWheel={onUserScroll}
        onTouchMove={onUserScroll}
        onPointerDown={onUserScroll}
        onKeyDown={onUserScroll}
      >
        <Hero />
        <div className="px-8 pb-10 pt-7">
          <Checklist />
        </div>
      </div>
      <LastSaid />
    </section>
  );
}
