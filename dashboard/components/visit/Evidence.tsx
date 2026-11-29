"use client";

import { Camera, Comment } from "./icons";
import { formatOffset, humanize } from "@/lib/format";
import type { Evidence } from "@/lib/types";
import { useVisitCtx } from "./VisitContext";

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s;
}

export function EvidenceChip({ ev }: { ev: Evidence }) {
  const { state, photoSrc, openViewer } = useVisitCtx();
  if (!state) return null;

  if (ev.type === "photo") {
    const p = state.photos[ev.photo_id];
    const src = photoSrc(ev.photo_id);
    return (
      <button
        type="button"
        onClick={() => openViewer({ kind: "photo", photoId: ev.photo_id })}
        className="group inline-flex h-7 items-center gap-1.5 rounded-full bg-tile pl-0.5 pr-3 text-[13px] text-ink/80 transition hover:bg-ink hover:text-white"
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className="size-6 rounded-full object-cover ring-2 ring-white" />
        ) : (
          <span className="grid size-6 place-items-center rounded-full bg-white">
            <Camera className="size-3" />
          </span>
        )}
        <span className="font-medium">{p ? humanize(p.category) : ev.photo_id}</span>
        {p && !p.quality.ok && <span className="font-medium text-amber-600">retake</span>}
      </button>
    );
  }

  const seg = state.transcript.find((t) => t.id === ev.segment_id);
  return (
    <button
      type="button"
      onClick={() => openViewer({ kind: "transcript", segmentId: ev.segment_id, quote: ev.quote })}
      className="group inline-flex h-7 max-w-[28rem] items-center gap-1.5 rounded-full bg-tile px-3 text-[13px] text-ink/80 transition hover:bg-ink hover:text-white"
    >
      <Comment className="size-3.5 shrink-0 opacity-50" />
      <span className="truncate">{truncate(ev.quote, 56)}</span>
      {seg && <span className="tnum shrink-0 opacity-60">{formatOffset(seg.start_ms)}</span>}
    </button>
  );
}

export function EvidenceList({ evidence }: { evidence: Evidence[] }) {
  if (!evidence.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {evidence.map((ev, i) => (
        <EvidenceChip key={`${ev.type}-${ev.type === "photo" ? ev.photo_id : ev.segment_id}-${i}`} ev={ev} />
      ))}
    </div>
  );
}
