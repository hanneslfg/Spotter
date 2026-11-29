"use client";

import { Spinner } from "@heroui/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FIXTURE_VISIT_IDS, mediaUrl, resolveBackendUrl } from "@/lib/config";
import { useVisit } from "@/lib/useVisit";
import { useVisitName } from "@/lib/visitName";
import { Rail } from "@/components/shell/Rail";
import { AskHomeownerModal } from "./AskHomeownerModal";
import { CenterPanel } from "./CenterPanel";
import { LeftColumn } from "./LeftColumn";
import { RightColumn } from "./RightColumn";
import { TopBar } from "./TopBar";
import { ViewerModal } from "./ViewerModal";
import { VisitContext, type ChecklistFilter, type Viewer, type VisitCtx } from "./VisitContext";

export function VisitScreen({ visitId }: { visitId: string }) {
  const params = useSearchParams();
  const backendUrl = resolveBackendUrl(params.get("backend"));
  const forceFixture = FIXTURE_VISIT_IDS.has(visitId) || params.get("fixture") === "1";
  // New key → fresh state and socket when the visit, backend or mode changes.
  return (
    <VisitScreenInner
      key={`${visitId}|${backendUrl}|${forceFixture}`}
      visitId={visitId}
      backendUrl={backendUrl}
      forceFixture={forceFixture}
    />
  );
}

function VisitScreenInner({
  visitId,
  backendUrl,
  forceFixture,
}: {
  visitId: string;
  backendUrl: string;
  forceFixture: boolean;
}) {
  const handle = useVisit(visitId, { backendUrl, forceFixture });
  const localName = useVisitName(visitId, forceFixture ? "Müller residence, Berlin-Pankow" : `Visit ${visitId}`);
  const name = handle.remoteName ?? localName;

  const [viewer, setViewer] = useState<Viewer>(null);
  const [filter, setFilter] = useState<ChecklistFilter>("all");
  const [query, setQuery] = useState("");
  const [askOpen, setAskOpen] = useState(false);
  const openAsk = useCallback(() => setAskOpen(true), []);
  const [focusedItem, setFocusedItem] = useState<{ id: string; at: number } | null>(null);

  const { state, fromFixture } = handle;
  const photoSrc = useCallback(
    (photoId: string) => {
      const p = state?.photos[photoId];
      return p ? mediaUrl(p.url, backendUrl, fromFixture) : null;
    },
    [state, backendUrl, fromFixture],
  );

  const scrollToItem = useCallback((itemId: string) => {
    const el = document.getElementById(`item-${itemId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setFocusedItem({ id: itemId, at: Date.now() });
  }, []);

  // Follow mode: scroll to the item that changed last, unless the user scrolled in the last few seconds.
  const [follow, setFollow] = useState(true);
  const lastUserScroll = useRef(0);
  const markUserScroll = useCallback(() => {
    lastUserScroll.current = Date.now();
  }, []);
  const latestChange = useMemo(() => {
    let best: [string, number] | null = null;
    for (const [id, t] of Object.entries(handle.changedAt)) if (!best || t > best[1]) best = [id, t];
    return best;
  }, [handle.changedAt]);
  useEffect(() => {
    if (!follow || !latestChange) return;
    if (Date.now() - lastUserScroll.current < 6000) return;
    document.getElementById(`item-${latestChange[0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [latestChange, follow]);

  // Deep link: /visit/v1#item-<item_id> jumps to that item once the state is in.
  const hasState = state !== null;
  useEffect(() => {
    if (!hasState) return;
    const m = window.location.hash.match(/^#item-(.+)$/);
    if (m) requestAnimationFrame(() => scrollToItem(decodeURIComponent(m[1])));
  }, [hasState, scrollToItem]);

  const ctx: VisitCtx = useMemo(
    () => ({
      ...handle,
      visitId,
      visitName: name,
      backendUrl,
      photoSrc,
      openViewer: setViewer,
      scrollToItem,
      focusedItem,
      follow,
      setFollow,
      filter,
      setFilter,
      query,
      setQuery,
      openAsk,
    }),
    [handle, visitId, name, backendUrl, photoSrc, scrollToItem, focusedItem, follow, filter, query, openAsk],
  );

  return (
    <VisitContext.Provider value={ctx}>
      <div className="app-bg flex h-dvh gap-5 overflow-hidden p-5">
        <Rail active="visit" visitId={visitId} />
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <TopBar />
          {state ? (
            <main className="grid min-h-0 flex-1 grid-cols-[360px_minmax(0,1fr)_400px] gap-5">
              <LeftColumn />
              <CenterPanel onUserScroll={markUserScroll} />
              <RightColumn />
            </main>
          ) : (
            <main className="panel grid flex-1 place-items-center">
              <div className="flex max-w-md flex-col items-center gap-4 text-center">
                {handle.error ? (
                  <>
                    <p className="text-lg font-semibold text-ink">Can&apos;t reach the backend</p>
                    <p className="text-sm text-ink-soft">
                      {backendUrl} · {handle.error}
                      <br />
                      Retrying the socket in the background.
                    </p>
                    <Link
                      href={`/visit/${encodeURIComponent(visitId)}?fixture=1`}
                      className="rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-ink/85"
                    >
                      Show the fixture instead
                    </Link>
                  </>
                ) : (
                  <>
                    <Spinner size="lg" />
                    <p className="text-sm text-ink-soft">Loading visit {visitId}…</p>
                  </>
                )}
              </div>
            </main>
          )}
        </div>
      </div>
      <ViewerModal viewer={viewer} />
      <AskHomeownerModal isOpen={askOpen} onOpenChange={setAskOpen} />
    </VisitContext.Provider>
  );
}
