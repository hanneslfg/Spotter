"use client";

// The state object has no visit name, so /new stores a display name per visit id in localStorage.

import { useSyncExternalStore } from "react";

const key = (id: string) => `svc:visit-name:${id}`;

export function saveVisitName(id: string, name: string) {
  try {
    if (name.trim()) localStorage.setItem(key(id), name.trim());
  } catch {
    /* private mode */
  }
}

function read(id: string): string | null {
  try {
    return localStorage.getItem(key(id));
  } catch {
    return null;
  }
}

const noop = () => () => {};

export function useVisitName(id: string, fallback: string): string {
  const stored = useSyncExternalStore(noop, () => read(id), () => null);
  return stored ?? fallback;
}
