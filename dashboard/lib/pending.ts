"use client";

// A batch upload started on /new keeps running after we navigate to /visit/[id].
// This tiny store lets the visit screen show its progress and any error.

import { useSyncExternalStore } from "react";

export type PendingJob = { status: "running" | "done" | "error"; label: string; error?: string };

const jobs = new Map<string, PendingJob>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function trackJob(visitId: string, label: string, p: Promise<unknown>) {
  jobs.set(visitId, { status: "running", label });
  emit();
  p.then(
    () => {
      jobs.set(visitId, { status: "done", label });
      emit();
    },
    (e: unknown) => {
      jobs.set(visitId, { status: "error", label, error: e instanceof Error ? e.message : String(e) });
      emit();
    },
  );
}

export function usePendingJob(visitId: string): PendingJob | undefined {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => jobs.get(visitId),
    () => undefined,
  );
}
