"use client";

import { Button, Spinner, Tooltip } from "@heroui/react";
import { useState } from "react";
import { formatOffset, formatPercent } from "@/lib/format";
import type { ChecklistItem, ItemValue, PhotoEvidence, TranscriptEvidence } from "@/lib/types";
import { EvidenceList } from "./Evidence";
import { Camera, Check, Comment, Pencil } from "./icons";
import { HumanTag, StatusTag } from "./StatusTag";
import { ImageDropZone, ItemEditor } from "./ItemEditor";
import { useVisitCtx } from "./VisitContext";

function Confidence({ value, status }: { value: number; status: ChecklistItem["status"] }) {
  if (status === "missing" || status === "not_applicable") return null;
  const low = value < 0.6;
  return (
    <Tooltip delay={200}>
      <Tooltip.Trigger>
        <span
          aria-label={`Confidence ${formatPercent(value)}`}
          className={`tnum w-10 shrink-0 text-right text-[13px] ${low ? "font-medium text-hl" : "text-ink-soft"}`}
        >
          {formatPercent(value)}
        </span>
      </Tooltip.Trigger>
      <Tooltip.Content>
        <p>Confidence {formatPercent(value)}{low ? " (below 60%, needs a human)" : ""}</p>
      </Tooltip.Content>
    </Tooltip>
  );
}

function PhotoThumbs({ ids }: { ids: string[] }) {
  const { photoSrc, openViewer, state } = useVisitCtx();
  return (
    <div className="flex flex-wrap gap-2">
      {ids.map((id) => {
        const src = photoSrc(id);
        const p = state?.photos[id];
        return (
          <button
            key={id}
            type="button"
            onClick={() => openViewer({ kind: "photo", photoId: id })}
            className="relative h-16 w-24 overflow-hidden rounded-xl bg-tile ring-1 ring-black/5 transition hover:ring-2 hover:ring-ink"
          >
            {src && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={src} alt={p?.description ?? id} className="size-full object-cover" />
            )}
            {p && !p.quality.ok && (
              <span className="absolute bottom-1 left-1 rounded-md bg-amber-500 px-1.5 text-[10px] font-semibold text-white">
                Retake
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function ValueView({ item }: { item: ChecklistItem }) {
  const v = item.value;
  if (item.type === "Signature") {
    return <span className="text-[14px] text-ink-soft">On site</span>;
  }
  if (v === null || (Array.isArray(v) && v.length === 0)) {
    return <span className="text-[15px] text-ink-soft/70">—</span>;
  }
  if (item.type === "Image" && Array.isArray(v)) return <PhotoThumbs ids={v} />;
  if (Array.isArray(v)) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {v.map((x) => (
          <span key={x} className="rounded-lg bg-tile px-2.5 py-1 text-[14px] font-medium text-ink">
            {x}
          </span>
        ))}
      </div>
    );
  }
  return <span className="text-[16px] font-bold leading-snug text-ink">{v}</span>;
}

function ConflictCompare({ itemId, item }: { itemId: string; item: ChecklistItem }) {
  const { state, photoSrc, openViewer, editItem } = useVisitCtx();
  const [busy, setBusy] = useState<"photo" | "quote" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const photoEv = item.evidence.find((e): e is PhotoEvidence => e.type === "photo");
  const quoteEv = item.evidence.find((e): e is TranscriptEvidence => e.type === "transcript");
  const seg = quoteEv ? state?.transcript.find((t) => t.id === quoteEv.segment_id) : undefined;
  // Contract rule 5: value = the photo's answer. A quote's answer only exists if the backend sends evidence.value.
  const photoValue: ItemValue = photoEv?.value ?? item.value;
  const quoteValue: ItemValue | undefined = quoteEv?.value;

  const use = async (side: "photo" | "quote", value: ItemValue) => {
    setBusy(side);
    setErr(null);
    try {
      await editItem(itemId, value);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const fmt = (v: ItemValue | undefined) => (v == null ? null : Array.isArray(v) ? v.join(", ") : v);
  const src = photoEv ? photoSrc(photoEv.photo_id) : null;

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-3">
        <div className="flex gap-3 rounded-2xl bg-amber-50 p-3 ring-1 ring-amber-500/25">
          {photoEv && (
            <button
              type="button"
              className="h-[88px] w-[116px] shrink-0 overflow-hidden rounded-xl bg-tile ring-1 ring-black/5"
              onClick={() => openViewer({ kind: "photo", photoId: photoEv.photo_id })}
            >
              {src && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={src} alt="" className="size-full object-cover" />
              )}
            </button>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="flex items-center gap-1.5 text-[13px] text-ink-soft">
              <Camera className="size-4" /> Photo shows
            </span>
            <span className="text-[15px] font-bold">{fmt(photoValue) ?? "—"}</span>
            <Button
              size="sm"
              className="mt-auto self-start rounded-full"
              isPending={busy === "photo"}
              onPress={() => void use("photo", photoValue)}
            >
              {busy === "photo" ? <Spinner color="current" size="sm" /> : <Check />}
              Use this
            </Button>
          </div>
        </div>
        <div className="flex flex-col gap-1 rounded-2xl bg-amber-50 p-3 ring-1 ring-amber-500/25">
          <span className="flex items-center gap-1.5 text-[13px] text-ink-soft">
            <Comment className="size-4" /> Homeowner said
            {seg && <span className="tnum">at {formatOffset(seg.start_ms)}</span>}
          </span>
          <button
            type="button"
            className="text-left text-[15px] italic leading-snug text-ink hover:underline"
            onClick={() => quoteEv && openViewer({ kind: "transcript", segmentId: quoteEv.segment_id, quote: quoteEv.quote })}
          >
            “{quoteEv?.quote ?? "—"}”
          </button>
          {quoteValue != null && <span className="text-[15px] font-bold">{fmt(quoteValue)}</span>}
          {quoteValue != null ? (
            <Button
              size="sm"
              className="mt-auto self-start rounded-full"
              isPending={busy === "quote"}
              onPress={() => void use("quote", quoteValue)}
            >
              {busy === "quote" ? <Spinner color="current" size="sm" /> : <Check />}
              Use this
            </Button>
          ) : (
            <span className="mt-auto text-[13px] text-ink-soft">Use Edit</span>
          )}
        </div>
      </div>
      {err && <p className="text-xs text-danger">{err}</p>}
    </div>
  );
}

export function ItemRow({ itemId, item }: { itemId: string; item: ChecklistItem }) {
  const { changedAt, focusedItem } = useVisitCtx();
  const [editing, setEditing] = useState(false);

  if (item.type === "Title") {
    return (
      <div id={`item-${itemId}`} className="px-3.5 pt-1 text-sm font-semibold text-ink">
        {item.label}
      </div>
    );
  }
  if (item.type === "Description") {
    return (
      <div id={`item-${itemId}`} className="px-3.5 pb-1 text-sm leading-relaxed text-ink-soft">
        {item.label}
      </div>
    );
  }

  const human = item.source === "human" || item.locked;
  const changed = changedAt[itemId];
  const focused = focusedItem?.id === itemId ? focusedItem.at : undefined;
  const emptyImage = item.type === "Image" && (item.value === null || (Array.isArray(item.value) && item.value.length === 0));
  const canEdit = item.type !== "Signature";
  // Image slots already show their photos as thumbnails; don't repeat them as chips.
  const shownIds = new Set(item.type === "Image" && Array.isArray(item.value) ? item.value : []);
  const evidence = item.type === "Image" ? item.evidence.filter((e) => e.type !== "photo" || !shownIds.has(e.photo_id)) : item.evidence;

  return (
    <div
      id={`item-${itemId}`}
      className={`sheet relative scroll-mt-24 overflow-hidden rounded-[16px] ${
        item.status === "conflict" ? "ring-1 ring-amber-500/40" : ""
      }`}
    >
      {changed && <span key={`c${changed}`} className="flash-overlay pointer-events-none absolute inset-0 rounded-[14px]" aria-hidden />}
      {focused && <span key={`f${focused}`} className="focus-overlay pointer-events-none absolute inset-0 rounded-[14px]" aria-hidden />}
      <div className="relative grid grid-cols-[minmax(0,13rem)_minmax(0,1fr)_auto] items-start gap-x-5 gap-y-2.5 px-4 py-3.5">
        <div className="flex min-w-0 flex-col gap-1 pt-1">
          <span className="text-[14px] font-medium leading-snug text-ink">{item.label}</span>
          {item.note && <span className="text-[13px] leading-snug text-ink-soft">{item.note}</span>}
        </div>

        <div className="flex min-h-8 min-w-0 items-center">
          <ValueView item={item} />
        </div>

        <div className="flex items-center gap-2">
          {human && <HumanTag />}
          {item.type !== "Signature" && <Confidence value={item.confidence} status={item.status} />}
          <StatusTag status={item.status} />
          {canEdit ? (
            <button
              type="button"
              aria-label={`Edit ${item.label}`}
              data-active={editing}
              onClick={() => setEditing((e) => !e)}
              className="icon-btn size-8"
            >
              <Pencil className="size-3.5" />
            </button>
          ) : (
            <span className="w-8" />
          )}
        </div>

        {evidence.length > 0 && (
          <div className="col-span-2 col-start-2">
            <EvidenceList evidence={evidence} />
          </div>
        )}
        {item.status === "conflict" && !editing && (
          <div className="col-span-2 col-start-2">
            <ConflictCompare itemId={itemId} item={item} />
          </div>
        )}
        {emptyImage && !editing && (
          <div className="col-span-2 col-start-2">
            <ImageDropZone itemId={itemId} compact />
          </div>
        )}
        {editing && (
          <div className="col-span-2 col-start-2 rounded-2xl bg-tile p-4">
            <ItemEditor itemId={itemId} item={item} onDone={() => setEditing(false)} />
          </div>
        )}
      </div>
    </div>
  );
}
