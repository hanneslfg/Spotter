"use client";

import { useMemo, useState, type ReactNode } from "react";
import { formatClock, humanize } from "@/lib/format";
import { formatHM, formatShortDay } from "@/lib/useNow";
import { eventKey } from "@/lib/useVisit";
import type { ItemStatus } from "@/lib/types";
import { ArrowUpRight, Calendar, ListCheck, Picture, Plus } from "./icons";
import { StatusTag } from "./StatusTag";
import { useVisitCtx } from "./VisitContext";

function Widget({
  icon,
  title,
  aside,
  footer,
  children,
}: {
  icon: ReactNode;
  title: string;
  aside?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel flex shrink-0 flex-col gap-4 p-5">
      <header className="flex items-center gap-2.5">
        <span className="text-ink">{icon}</span>
        <h2 className="text-[16px] font-bold text-ink">{title}</h2>
        <div className="ml-auto flex items-center">{aside}</div>
      </header>
      {children}
      {footer && <footer className="flex items-center justify-between text-[13px] text-ink-soft">{footer}</footer>}
    </section>
  );
}

function Pager({ pages, page, onPage }: { pages: number; page: number; onPage: (p: number) => void }) {
  if (pages <= 1) return <span className="pager"><span data-on="true" /></span>;
  return (
    <span className="pager">
      {Array.from({ length: pages }, (_, i) => (
        <span key={i} data-on={i === page} role="button" aria-label={`Page ${i + 1}`} onClick={() => onPage(i)} className="cursor-pointer" />
      ))}
    </span>
  );
}

function PhotosWidget() {
  const { state, photoSrc, openViewer } = useVisitCtx();
  const photos = useMemo(() => Object.entries(state?.photos ?? {}).sort((a, b) => b[1].ts - a[1].ts), [state]);
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(photos.length / 2));
  const p = Math.min(page, pages - 1);
  const shown = photos.slice(p * 2, p * 2 + 2);

  return (
    <Widget
      icon={<Picture className="size-[18px]" />}
      title="Photos"
      aside={
        <button
          type="button"
          aria-label="Open the latest photo"
          disabled={!photos.length}
          onClick={() => photos[0] && openViewer({ kind: "photo", photoId: photos[0][0] })}
          className="text-ink hover:text-ink-soft disabled:opacity-30"
        >
          <ArrowUpRight className="size-5" />
        </button>
      }
      footer={
        <>
          <span />
          <Pager pages={pages} page={p} onPage={setPage} />
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        {shown.map(([id, ph]) => {
          const src = photoSrc(id);
          return (
            <button
              key={id}
              type="button"
              onClick={() => openViewer({ kind: "photo", photoId: id })}
              className="flex flex-col gap-3 rounded-[18px] bg-tile p-4 text-left transition hover:bg-[oklch(0.955_0.004_260)]"
            >
              <div className="flex items-start justify-between">
                <span className="relative size-10 overflow-hidden rounded-full bg-white ring-2 ring-white">
                  {src && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={src} alt="" className="size-full object-cover" />
                  )}
                </span>
                <span className="text-[11px] text-ink-soft">{formatShortDay(ph.ts)}</span>
              </div>
              <span className="tnum text-[32px] font-light leading-none text-ink">{formatHM(ph.ts)}</span>
              <span className="line-clamp-2 text-[13px] leading-snug text-ink/80">
                {humanize(ph.category)}
                {!ph.quality.ok && <span className="font-medium text-amber-600">, retake</span>}
              </span>
            </button>
          );
        })}
        {photos.length === 0 && <p className="col-span-2 rounded-2xl bg-tile p-6 text-center text-[14px] text-ink-soft">No photos</p>}
      </div>
    </Widget>
  );
}

function ActivityWidget() {
  const { state, appearedAt, openViewer } = useVisitCtx();
  const [all, setAll] = useState(false);
  const events = useMemo(() => [...(state?.events ?? [])].sort((a, b) => b.ts - a.ts), [state]);
  const [first, ...rest] = events;
  const lastSeg = state?.transcript.at(-1);

  return (
    <Widget
      icon={<Calendar className="size-[18px]" />}
      title="Activity"
      footer={
        <>
          <button type="button" className="hover:text-ink" onClick={() => setAll((a) => !a)}>
            {all ? "Less" : "All"}
          </button>
          {lastSeg && (
            <button type="button" className="hover:text-ink" onClick={() => openViewer({ kind: "transcript", segmentId: lastSeg.id })}>
              Transcript
            </button>
          )}
        </>
      }
    >
      {first ? (
        <div key={eventKey(first)} className={`flex flex-col gap-1.5 rounded-2xl bg-tile p-4 ${appearedAt[eventKey(first)] ? "event-in" : ""}`}>
          <span className="tnum text-[13px] text-ink-soft">{formatClock(first.ts)}</span>
          <p className="text-[15px] font-bold leading-snug text-ink">{first.text}</p>
        </div>
      ) : (
        <p className="rounded-2xl bg-tile p-4 text-[14px] text-ink-soft">Nothing yet</p>
      )}
      {rest.length > 0 && (
        <ol className={`flex flex-col ${all ? "max-h-72 overflow-y-auto" : ""}`}>
          {(all ? rest : rest.slice(0, 2)).map((e) => (
            <li
              key={eventKey(e)}
              className={`grid grid-cols-[64px_1fr] gap-2 rounded-lg px-1 py-1.5 text-[14px] ${appearedAt[eventKey(e)] ? "event-in" : ""}`}
            >
              <span className="tnum leading-5 text-ink-soft">{formatClock(e.ts)}</span>
              <span className="leading-5 text-ink">{e.text}</span>
            </li>
          ))}
        </ol>
      )}
    </Widget>
  );
}

const OPEN_ORDER: Partial<Record<ItemStatus, number>> = { conflict: 0, needs_human: 1, missing: 2 };

function OpenItemsWidget() {
  const { state, scrollToItem, openAsk, setFilter } = useVisitCtx();
  const open = useMemo(
    () =>
      Object.entries(state?.items ?? {})
        .filter(([, it]) => it.visible && it.status in OPEN_ORDER)
        .sort((a, b) => (OPEN_ORDER[a[1].status] ?? 9) - (OPEN_ORDER[b[1].status] ?? 9)),
    [state],
  );
  return (
    <Widget
      icon={<ListCheck className="size-[18px]" />}
      title="Open"
      aside={
        <span className="flex items-center gap-3">
          <button type="button" onClick={() => setFilter("open")} className="tnum text-[13px] text-ink-soft hover:text-ink">
            {open.length}
          </button>
          <button type="button" aria-label="Ask the homeowner" onClick={openAsk} className="text-ink hover:text-ink-soft">
            <Plus className="size-5" />
          </button>
        </span>
      }
    >
      <ul className="flex flex-col gap-1">
        {open.slice(0, 4).map(([id, it]) => (
          <li key={id}>
            <button
              type="button"
              onClick={() => scrollToItem(id)}
              className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition hover:bg-tile"
            >
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate text-[14px] font-bold text-ink">{it.label}</span>
                <span className="truncate text-[13px] text-ink-soft">{it.block}</span>
              </span>
              <StatusTag status={it.status} />
            </button>
          </li>
        ))}
        {open.length === 0 && <li className="rounded-xl bg-tile p-4 text-center text-[14px] text-ink-soft">All filled</li>}
      </ul>
    </Widget>
  );
}

export function RightColumn() {
  return (
    <div className="-m-2 flex min-h-0 flex-col gap-4 overflow-y-auto p-2 [scrollbar-width:none]">
      <PhotosWidget />
      <ActivityWidget />
      <OpenItemsWidget />
    </div>
  );
}
