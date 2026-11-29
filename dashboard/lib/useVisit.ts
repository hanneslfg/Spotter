"use client";

// Loads a visit's state and keeps it live:
//  - fixture mode (visit id "demo"/"fixture" or ?fixture=1): renders fixtures/state.json,
//    edits are applied locally so the screen can be demoed without the backend.
//  - live mode: GET /visits/{id}/state, then /ws/dashboard/{id} with auto-reconnect.
//  - cloud: when Supabase is configured, the `visits` row is read too and re-read on every
//    Realtime change, so the screen works without reaching the laptop backend. Whichever source has
//    the newer state.updated_at wins; frames and "say" still come only from the backend socket.
// Also tracks which items just changed so the UI can flash them.

import { useCallback, useEffect, useRef, useState } from "react";
import fixtureJson from "@/fixtures/state.json";
import * as api from "./api";
import { toWsUrl } from "./config";
import { rowState, supabase, type VisitRow } from "./supabase";
import type { DashboardMessage, ItemValue, VisitState } from "./types";

const fixture = fixtureJson as unknown as VisitState;

export type Connection = "fixture" | "connecting" | "open" | "reconnecting";
export type Cloud = "off" | "connecting" | "on";

export type LiveFrame = { src: string; at: number };

export type VisitHandle = {
  state: VisitState | null;
  fromFixture: boolean;
  connection: Connection;
  /** Supabase Realtime subscription for this visit */
  cloud: Cloud;
  /** visit name from the Supabase row, if any */
  remoteName: string | null;
  error: string | null;
  frame: LiveFrame | null;
  frameCount: number;
  /** last thing said through the glasses: state.last_say or a "say" socket message, whichever is newer */
  lastSay: { text: string; ts: number } | null;
  /** item id → ms timestamp of its last change (only changes after the first load) */
  changedAt: Record<string, number>;
  /** flag/event keys → ms timestamp they first appeared */
  appearedAt: Record<string, number>;
  editItem: (itemId: string, value: ItemValue) => Promise<void>;
  uploadPhoto: (file: File, slot: string | null) => Promise<void>;
};

function itemSignature(s: VisitState, id: string): string {
  const it = s.items[id];
  if (!it) return "";
  return JSON.stringify([it.value, it.status, it.confidence, it.source, it.locked, it.evidence.length]);
}

export function flagKey(f: { id: string }) {
  return `flag:${f.id}`;
}
export function eventKey(e: { ts: number; text: string }) {
  return `event:${e.ts}:${e.text}`;
}

export function useVisit(visitId: string, opts: { backendUrl: string; forceFixture: boolean }): VisitHandle {
  const { backendUrl, forceFixture } = opts;
  const useFixture = forceFixture;

  // The caller remounts this hook (via a React key) when the visit id, backend or mode changes,
  // so the initial values below never need resetting inside an effect.
  const [initial] = useState<VisitState | null>(() =>
    useFixture ? structuredClone({ ...fixture, visit_id: visitId }) : null,
  );
  const [state, setState] = useState<VisitState | null>(initial);
  const [connection, setConnection] = useState<Connection>(useFixture ? "fixture" : "connecting");
  const [error, setError] = useState<string | null>(null);
  const [cloud, setCloud] = useState<Cloud>(!useFixture && supabase ? "connecting" : "off");
  const [remoteName, setRemoteName] = useState<string | null>(null);
  const [frame, setFrame] = useState<LiveFrame | null>(null);
  const [frameCount, setFrameCount] = useState(0);
  const [socketSay, setSocketSay] = useState<{ text: string; ts: number } | null>(null);
  const [changedAt, setChangedAt] = useState<Record<string, number>>({});
  const [appearedAt, setAppearedAt] = useState<Record<string, number>>({});

  const prevRef = useRef<VisitState | null>(initial);

  // Diff each new state against the previous one to drive the "just changed" highlight.
  const applyState = useCallback((next: VisitState) => {
    const prev = prevRef.current;
    // Two sources (socket and Supabase) may deliver the same change; keep the newest.
    if (prev && typeof next.updated_at === "number" && next.updated_at < prev.updated_at) return;
    prevRef.current = next;
    setState(next);
    if (!prev) return;
    const now = Date.now();
    const changed: Record<string, number> = {};
    for (const id of Object.keys(next.items)) {
      if (itemSignature(prev, id) !== itemSignature(next, id)) changed[id] = now;
    }
    const appeared: Record<string, number> = {};
    const prevFlags = new Set(prev.flags.map(flagKey));
    for (const f of next.flags) if (!prevFlags.has(flagKey(f))) appeared[flagKey(f)] = now;
    const prevEvents = new Set(prev.events.map(eventKey));
    for (const e of next.events) if (!prevEvents.has(eventKey(e))) appeared[eventKey(e)] = now;
    if (Object.keys(changed).length) setChangedAt((c) => ({ ...c, ...changed }));
    if (Object.keys(appeared).length) setAppearedAt((c) => ({ ...c, ...appeared }));
  }, []);

  // Cloud: read the Supabase row once, then follow it with Realtime.
  useEffect(() => {
    if (useFixture || !supabase) return;
    const sb = supabase;
    let disposed = false;
    // "on" only when the channel is up AND this visit has a row with a state in it.
    let subscribed = false;
    let hasRow = false;
    const report = () => {
      if (!disposed) setCloud(subscribed && hasRow ? "on" : subscribed ? "off" : "connecting");
    };
    const take = (row: Partial<VisitRow> | null | undefined) => {
      if (disposed) return;
      const s = row ? rowState(row as VisitRow) : null;
      hasRow = !!s;
      report();
      if (!row) return;
      if (row.name) setRemoteName(row.name);
      if (s) {
        applyState(s);
        setError(null);
      }
    };
    const refetch = () =>
      sb
        .from("visits")
        .select("id,name,state,updated_at")
        .eq("id", visitId)
        .maybeSingle()
        .then(({ data }) => take(data as VisitRow | null));
    void refetch();
    const channel = sb
      .channel(`visit:${visitId}`)
      // The Realtime payload is re-encoded server-side and loses the key order of state.items
      // (= checklist order), so use the event only as a signal and read the row itself.
      .on("postgres_changes", { event: "*", schema: "public", table: "visits", filter: `id=eq.${visitId}` }, () => {
        void refetch();
      })
      .subscribe((status) => {
        subscribed = status === "SUBSCRIBED";
        report();
      });
    return () => {
      disposed = true;
      void sb.removeChannel(channel);
    };
  }, [useFixture, visitId, applyState]);

  // Live mode: initial GET + socket with reconnect.
  useEffect(() => {
    if (useFixture) return;
    let disposed = false;
    let ws: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    const ctrl = new AbortController();

    api
      .getState(backendUrl, visitId, ctrl.signal)
      .then((s) => {
        if (!disposed) applyState(s);
      })
      .catch((e: unknown) => {
        if (!disposed && !(e instanceof DOMException && e.name === "AbortError")) {
          setError(e instanceof Error ? e.message : String(e));
        }
      });

    const connect = () => {
      if (disposed) return;
      try {
        ws = new WebSocket(toWsUrl(backendUrl, `ws/dashboard/${encodeURIComponent(visitId)}`));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        scheduleRetry();
        return;
      }
      ws.onopen = () => {
        attempt = 0;
        setConnection("open");
        setError(null);
      };
      ws.onmessage = (ev) => {
        let msg: DashboardMessage;
        try {
          msg = JSON.parse(typeof ev.data === "string" ? ev.data : "");
        } catch {
          return;
        }
        if (msg.type === "state") applyState(msg.state);
        else if (msg.type === "frame") {
          setFrame({ src: `data:image/jpeg;base64,${msg.jpeg_b64}`, at: Date.now() });
          setFrameCount((n) => n + 1);
        } else if (msg.type === "say") setSocketSay({ text: msg.text, ts: Date.now() });
      };
      ws.onclose = () => {
        if (disposed) return;
        setConnection("reconnecting");
        scheduleRetry();
      };
      ws.onerror = () => {
        // onclose follows and handles the retry
      };
    };

    const scheduleRetry = () => {
      if (disposed) return;
      attempt += 1;
      const delay = Math.min(5000, 500 * 2 ** Math.min(attempt, 4));
      retry = setTimeout(connect, delay);
    };

    connect();

    return () => {
      disposed = true;
      ctrl.abort();
      if (retry) clearTimeout(retry);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [useFixture, backendUrl, visitId, applyState]);

  const editItem = useCallback(
    async (itemId: string, value: ItemValue) => {
      if (useFixture) {
        // Offline demo only: mirror what PATCH does on the backend (CONTRACTS.md §5).
        const cur = prevRef.current;
        if (!cur?.items[itemId]) return;
        const next = structuredClone(cur);
        Object.assign(next.items[itemId], {
          value,
          source: "human",
          locked: true,
          status: "filled",
          confidence: 1,
        });
        next.flags = next.flags.filter((f) => !(f.item_id === itemId && (f.kind === "conflict" || f.kind === "missing")));
        next.events = [...next.events, { ts: Date.now(), text: `Consultant edited: ${next.items[itemId].label}` }];
        next.updated_at = Date.now();
        applyState(next);
        return;
      }
      await api.patchItem(backendUrl, visitId, itemId, value);
    },
    [useFixture, backendUrl, visitId, applyState],
  );

  const uploadPhoto = useCallback(
    async (file: File, slot: string | null) => {
      if (useFixture) {
        const cur = prevRef.current;
        if (!cur) return;
        const next = structuredClone(cur);
        const id = `p_local_${Date.now()}`;
        next.photos[id] = {
          url: URL.createObjectURL(file),
          source: "upload",
          ts: Date.now(),
          category: slot ?? "upload",
          slot,
          quality: { blur: false, reflection: false, finger: false, ok: true },
          description: file.name,
        };
        if (slot && next.items[slot]) {
          const it = next.items[slot];
          const prevIds = Array.isArray(it.value) ? it.value : [];
          Object.assign(it, {
            value: [...prevIds, id],
            source: "human",
            locked: true,
            status: "filled",
            confidence: 1,
            evidence: [...it.evidence, { type: "photo", photo_id: id }],
          });
          next.flags = next.flags.filter((f) => f.item_id !== slot);
        }
        next.events = [...next.events, { ts: Date.now(), text: `Photo uploaded${slot ? `: ${next.items[slot]?.label ?? slot}` : ""}` }];
        next.updated_at = Date.now();
        applyState(next);
        return;
      }
      await api.uploadPhoto(backendUrl, visitId, file, slot);
    },
    [useFixture, backendUrl, visitId, applyState],
  );

  const stateSay = state?.last_say ?? null;
  const lastSay =
    socketSay && (!stateSay || socketSay.ts >= stateSay.ts) ? socketSay : stateSay;

  return {
    state,
    fromFixture: useFixture,
    connection,
    cloud,
    remoteName,
    error,
    frame,
    frameCount,
    lastSay,
    changedAt,
    appearedAt,
    editItem,
    uploadPhoto,
  };
}
