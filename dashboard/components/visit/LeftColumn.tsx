"use client";

import { useMemo } from "react";
import { CONSULTANT } from "@/lib/consultant";
import { formatClock, humanize, LEVEL_ORDER } from "@/lib/format";
import { useNow } from "@/lib/useNow";
import { flagKey } from "@/lib/useVisit";
import type { Flag } from "@/lib/types";
import { ArrowUpRight, ArrowUpRightFromSquare, CircleExclamationFill, CircleInfo, Glasses, TriangleExclamationFill } from "./icons";
import { useVisitCtx } from "./VisitContext";

function LiveCard() {
  const { frame, state, photoSrc, openViewer } = useVisitCtx();
  const now = useNow(1000);
  const latest = useMemo(() => {
    if (!state) return null;
    return Object.entries(state.photos).sort((a, b) => b[1].ts - a[1].ts)[0] ?? null;
  }, [state]);
  const live = !!frame && now - frame.at < 4000;
  const src = frame?.src ?? (latest ? photoSrc(latest[0]) : null);
  const caption = frame ? formatClock(frame.at) : latest ? humanize(latest[1].category) : "—";

  return (
    <section className="panel flex shrink-0 flex-col gap-4 p-5">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={CONSULTANT.photo} alt="" className="size-11 rounded-full object-cover" />
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="text-[15px] font-medium text-ink">{CONSULTANT.name}</span>
          <span className="tnum text-[13px] text-ink-soft">{caption}</span>
        </div>
        <button
          type="button"
          aria-label="Open the latest photo"
          disabled={!latest}
          onClick={() => latest && openViewer({ kind: "photo", photoId: latest[0] })}
          className="ml-auto text-ink transition hover:text-ink-soft disabled:opacity-30"
        >
          <ArrowUpRight className="size-5" />
        </button>
      </div>
      <button
        type="button"
        disabled={!latest && !frame}
        onClick={() => latest && !frame && openViewer({ kind: "photo", photoId: latest[0] })}
        className="relative aspect-[4/3] overflow-hidden rounded-[18px] bg-tile text-left"
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="What the glasses see" className="absolute inset-0 size-full object-cover" />
        ) : (
          <span className="absolute inset-0 grid place-items-center text-ink-soft">
            <Glasses className="size-9" />
          </span>
        )}
        <span
          className={`absolute left-3 top-3 flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
            live ? "bg-danger text-white" : "bg-white/90 text-ink"
          }`}
        >
          <span className={`size-1.5 rounded-full ${live ? "animate-pulse bg-white" : "bg-ink-soft"}`} />
          {live ? "Live" : "Last photo"}
        </span>
      </button>
    </section>
  );
}

const LEVEL_AVATAR = {
  high: { cls: "bg-danger/12 text-danger", Icon: TriangleExclamationFill },
  medium: { cls: "bg-amber-500/15 text-amber-600", Icon: CircleExclamationFill },
  low: { cls: "bg-tile text-ink-soft", Icon: CircleInfo },
} as const;

function splitFlag(text: string): [string, string] {
  const i = text.indexOf(":");
  if (i > 0 && i < 60) return [text.slice(0, i).trim(), text.slice(i + 1).trim()];
  return [text, ""];
}

function FlagCard({ flag }: { flag: Flag }) {
  const { state, scrollToItem, appearedAt } = useVisitCtx();
  const item = flag.item_id ? state?.items[flag.item_id] : undefined;
  const [title, rest] = splitFlag(flag.text);
  const a = LEVEL_AVATAR[flag.level];
  const go = () => flag.item_id && scrollToItem(flag.item_id);
  const desc = rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : "";
  return (
    <article
      role={flag.item_id ? "button" : undefined}
      tabIndex={flag.item_id ? 0 : undefined}
      onClick={go}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && go()}
      className={`panel flex shrink-0 cursor-pointer flex-col gap-3 p-5 transition-shadow hover:shadow-md ${
        appearedAt[flagKey(flag)] ? "flag-in" : ""
      }`}
    >
      <div className="flex items-center gap-3">
        <span className={`grid size-11 shrink-0 place-items-center rounded-full ${a.cls}`}>
          <a.Icon className="size-5" />
        </span>
        <span className="truncate text-[15px] text-ink-soft">{item?.label ?? "Visit"}</span>
        <ArrowUpRight className="ml-auto size-5 shrink-0 text-ink" />
      </div>
      <h3 className="text-[18px] font-bold leading-snug text-ink">{title}</h3>
      {desc && <p className="line-clamp-2 text-[13px] leading-snug text-ink-soft">{desc}</p>}
      {flag.sources.length > 0 && (
        <ul className="flex flex-col gap-1">
          {flag.sources.map((s) => (
            <li key={s.url}>
              <a
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="flex items-center gap-1.5 text-[13px] text-ink underline decoration-black/15 underline-offset-2 hover:decoration-ink"
              >
                <ArrowUpRightFromSquare className="size-3.5 shrink-0 text-ink-soft" />
                <span className="truncate">{s.title}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

export function LeftColumn() {
  const { state } = useVisitCtx();
  const flags = useMemo(
    () => [...(state?.flags ?? [])].sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]),
    [state],
  );
  return (
    <div className="-m-2 flex min-h-0 flex-col gap-4 overflow-y-auto p-2 [scrollbar-width:none]">
      <LiveCard />
      {flags.length === 0 ? (
        <div className="panel p-5 text-[14px] text-ink-soft">No flags</div>
      ) : (
        flags.map((f) => <FlagCard key={f.id} flag={f} />)
      )}
    </div>
  );
}
