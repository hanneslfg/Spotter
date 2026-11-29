"use client";

import { Chip, Modal } from "@heroui/react";
import { Fragment, type ReactNode } from "react";
import { formatClock, formatOffset, humanize } from "@/lib/format";
import type { TranscriptSegment } from "@/lib/types";
import { Camera, Comment, Glasses, Smartphone } from "./icons";
import { useVisitCtx, type Viewer } from "./VisitContext";

function highlight(text: string, quote?: string): ReactNode {
  if (!quote) return text;
  const i = text.toLowerCase().indexOf(quote.toLowerCase());
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded bg-warning/30 px-0.5 text-foreground">{text.slice(i, i + quote.length)}</mark>
      {text.slice(i + quote.length)}
    </>
  );
}

const SOURCE_ICON = { glasses: Glasses, phone: Smartphone, upload: Camera, homeowner: Smartphone } as const;

function PhotoView({ photoId }: { photoId: string }) {
  const { state, photoSrc, scrollToItem, openViewer } = useVisitCtx();
  const p = state?.photos[photoId];
  const src = photoSrc(photoId);
  if (!state || !p) return <p className="text-muted">Photo {photoId} is not in the state.</p>;
  const usedBy = Object.entries(state.items).filter(([, it]) =>
    it.evidence.some((e) => e.type === "photo" && e.photo_id === photoId),
  );
  const Icon = SOURCE_ICON[p.source] ?? Camera;
  const issues = (["blur", "reflection", "finger"] as const).filter((k) => p.quality[k]);
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="overflow-hidden rounded-2xl bg-black">
        {src && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={p.description} className="max-h-[68vh] w-full object-contain" />
        )}
      </div>
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-base leading-snug text-foreground">{p.description}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted">Category</dt>
          <dd className="font-medium">{humanize(p.category)}</dd>
          <dt className="text-muted">Source</dt>
          <dd className="flex items-center gap-1.5 font-medium">
            <Icon className="size-4" /> {humanize(p.source)}
          </dd>
          <dt className="text-muted">Taken</dt>
          <dd className="tnum">{formatClock(p.ts)}</dd>
          <dt className="text-muted">Quality</dt>
          <dd className="flex flex-wrap gap-1">
            {p.quality.ok ? (
              <Chip size="sm" color="success" variant="soft">
                OK
              </Chip>
            ) : issues.length ? (
              issues.map((k) => (
                <Chip key={k} size="sm" color="warning" variant="soft">
                  {humanize(k)}
                </Chip>
              ))
            ) : (
              <Chip size="sm" color="warning" variant="soft">
                Check
              </Chip>
            )}
          </dd>
        </dl>
        {usedBy.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <p className="text-[13px] text-muted">Used for</p>
            {usedBy.map(([id, it]) => (
              <button
                key={id}
                type="button"
                className="rounded-lg border border-border px-3 py-2 text-left transition hover:bg-default"
                onClick={() => {
                  openViewer(null);
                  scrollToItem(id);
                }}
              >
                <span className="block text-xs text-muted">{it.segment}</span>
                <span className="font-medium">{it.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function TranscriptView({ segmentId, quote }: { segmentId: number; quote?: string }) {
  const { state } = useVisitCtx();
  const t = state?.transcript ?? [];
  const idx = t.findIndex((s) => s.id === segmentId);
  if (idx < 0) {
    return (
      <blockquote className="border-l-4 border-warning pl-4 text-lg italic">“{quote}”</blockquote>
    );
  }
  const window: TranscriptSegment[] = t.slice(Math.max(0, idx - 3), idx + 4);
  return (
    <div className="flex flex-col gap-1">
      {window.map((s) => {
        const active = s.id === segmentId;
        return (
          <Fragment key={s.id}>
            <div
              className={`grid grid-cols-[56px_110px_1fr] items-baseline gap-3 rounded-xl px-3 py-2.5 ${
                active ? "bg-warning/10 ring-1 ring-warning/40" : "opacity-70"
              }`}
            >
              <span className="tnum text-[13px] text-muted">{formatOffset(s.start_ms)}</span>
              <span className={`text-[13px] font-medium ${s.speaker === "homeowner" ? "text-hl" : "text-muted"}`}>
                {humanize(s.speaker)}
              </span>
              <span className={active ? "text-base text-foreground" : "text-sm"}>{active ? highlight(s.text, quote) : s.text}</span>
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}

export function ViewerModal({ viewer }: { viewer: Viewer }) {
  const { openViewer, state } = useVisitCtx();
  const isOpen = viewer !== null;
  const title =
    viewer?.kind === "photo"
      ? humanize(state?.photos[viewer.photoId]?.category ?? "Photo")
      : viewer?.kind === "transcript"
        ? "Transcript"
        : "";
  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={(o) => !o && openViewer(null)} variant="blur">
      <Modal.Container size="lg">
        <Modal.Dialog className={viewer?.kind === "photo" ? "sm:max-w-5xl" : "sm:max-w-2xl"}>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Icon className="bg-default text-foreground">
              {viewer?.kind === "transcript" ? <Comment className="size-5" /> : <Camera className="size-5" />}
            </Modal.Icon>
            <Modal.Heading>{title}</Modal.Heading>
          </Modal.Header>
          <Modal.Body>
            {viewer?.kind === "photo" && <PhotoView photoId={viewer.photoId} />}
            {viewer?.kind === "transcript" && <TranscriptView segmentId={viewer.segmentId} quote={viewer.quote} />}
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
