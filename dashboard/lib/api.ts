// REST client for CONTRACTS.md §5.

import type { ItemValue, VisitState } from "./types";

async function asJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = "";
    try {
      detail = await res.text();
    } catch {
      /* ignore */
    }
    throw new Error(`${res.status} ${res.statusText}${detail ? `: ${detail.slice(0, 200)}` : ""}`);
  }
  return (await res.json()) as T;
}

export async function createVisit(backend: string, checklist = "example", name?: string): Promise<{ visit_id: string }> {
  // `name` is a proposed addition to the contract: the backend stores it in visits.name.
  const res = await fetch(`${backend}/visits`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(name?.trim() ? { checklist, name: name.trim() } : { checklist }),
  });
  return asJson(res);
}

export async function getState(backend: string, visitId: string, signal?: AbortSignal): Promise<VisitState> {
  const res = await fetch(`${backend}/visits/${encodeURIComponent(visitId)}/state`, {
    cache: "no-store",
    signal,
  });
  return asJson(res);
}

export async function runBatch(
  backend: string,
  visitId: string,
  photos: File[],
  transcript: File | null,
): Promise<unknown> {
  const form = new FormData();
  for (const p of photos) form.append("photos", p, p.name);
  if (transcript) form.append("transcript", transcript, transcript.name);
  const res = await fetch(`${backend}/visits/${encodeURIComponent(visitId)}/batch`, {
    method: "POST",
    body: form,
  });
  return asJson(res);
}

export async function patchItem(
  backend: string,
  visitId: string,
  itemId: string,
  value: ItemValue,
): Promise<unknown> {
  const res = await fetch(
    `${backend}/visits/${encodeURIComponent(visitId)}/items/${encodeURIComponent(itemId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value }),
    },
  );
  return asJson(res);
}

export async function uploadPhoto(
  backend: string,
  visitId: string,
  photo: File,
  slot?: string | null,
): Promise<unknown> {
  const form = new FormData();
  form.append("photo", photo, photo.name);
  if (slot) form.append("slot", slot);
  const res = await fetch(`${backend}/visits/${encodeURIComponent(visitId)}/photos`, {
    method: "POST",
    body: form,
  });
  return asJson(res);
}

export async function requestHomeowner(backend: string, visitId: string, phone: string): Promise<unknown> {
  const res = await fetch(`${backend}/visits/${encodeURIComponent(visitId)}/homeowner-request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone }),
  });
  return asJson(res);
}
