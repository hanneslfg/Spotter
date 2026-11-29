"use client";

import { createContext, useContext } from "react";
import type { VisitHandle } from "@/lib/useVisit";

export type Viewer =
  | { kind: "photo"; photoId: string }
  | { kind: "transcript"; segmentId: number; quote?: string }
  | null;

export type ChecklistFilter = "all" | "open" | "filled";

export type VisitCtx = VisitHandle & {
  visitId: string;
  visitName: string;
  backendUrl: string;
  photoSrc: (photoId: string) => string | null;
  openViewer: (v: Viewer) => void;
  scrollToItem: (itemId: string) => void;
  focusedItem: { id: string; at: number } | null;
  /** auto-scroll the checklist to the item that changed last */
  follow: boolean;
  setFollow: (v: boolean) => void;
  filter: ChecklistFilter;
  setFilter: (f: ChecklistFilter) => void;
  query: string;
  setQuery: (q: string) => void;
  openAsk: () => void;
};

export const VisitContext = createContext<VisitCtx | null>(null);

export function useVisitCtx(): VisitCtx {
  const v = useContext(VisitContext);
  if (!v) throw new Error("useVisitCtx outside VisitContext");
  return v;
}
