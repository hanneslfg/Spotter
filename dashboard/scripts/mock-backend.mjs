#!/usr/bin/env node
// Mock of the backend API in CONTRACTS.md §1–§5, for working on the dashboard without the real backend.
// It replays fixtures/state.json item by item so the live highlight, counters and feed can be seen.
//
//   npm run mock                 # http://localhost:8000
//   PORT=8001 npm run mock
//
// - POST /visits                → new empty visit
// - POST /visits/{id}/batch     → replays the fixture (≈ 1 item / 0.8 s)
// - WS /ws/device/{id} "hello"  → same replay; frames are forwarded to dashboards; sends a "capture" and a "say"
// - GET /visits/replay/state    → visit "replay" starts replaying when a dashboard connects
// Not the real pipeline: no LLM, nothing is extracted from what you upload.

import { readFileSync, existsSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const fixture = JSON.parse(readFileSync(path.join(root, "fixtures/state.json"), "utf8"));
const PORT = Number(process.env.PORT || 8000);
const STEP_MS = Number(process.env.STEP_MS || 800);

/** @type {Map<string, {state:any, dashboards:Set<any>, devices:Set<any>, replaying:boolean, media:Map<string,{type:string, body:Buffer}>}>} */
const visits = new Map();
let counter = 0;

const clone = (x) => structuredClone(x);
const now = () => Date.now();

function emptyState(id) {
  const s = clone(fixture);
  s.visit_id = id;
  s.updated_at = now();
  for (const it of Object.values(s.items)) {
    if (it.type === "Title" || it.type === "Description") continue;
    Object.assign(it, {
      value: null,
      status: it.type === "Signature" ? "needs_human" : "missing",
      confidence: 0,
      source: "ai",
      locked: false,
      evidence: [],
      note: null,
    });
  }
  s.photos = {};
  s.transcript = [];
  s.flags = [];
  s.events = [{ ts: now(), text: "Visit created" }];
  s.last_say = null;
  return s;
}

function getVisit(id) {
  let v = visits.get(id);
  if (!v) {
    v = { state: emptyState(id), dashboards: new Set(), devices: new Set(), replaying: false, media: new Map() };
    visits.set(id, v);
  }
  return v;
}

// Throttled broadcast (contract: 250 ms).
const pending = new Map();
function broadcast(id) {
  if (pending.has(id)) return;
  pending.set(
    id,
    setTimeout(() => {
      pending.delete(id);
      const v = visits.get(id);
      if (!v) return;
      v.state.updated_at = now();
      const msg = JSON.stringify({ type: "state", state: v.state });
      for (const ws of v.dashboards) if (ws.readyState === 1) ws.send(msg);
    }, 250),
  );
}

function photoUrl(id, photoId) {
  const ext = path.extname(fixture.photos[photoId]?.url ?? ".jpg") || ".jpg";
  return `/media/${id}/${photoId}${ext}`;
}

function replay(id) {
  const v = getVisit(id);
  if (v.replaying) return;
  v.replaying = true;
  const order = Object.entries(fixture.items).filter(([, it]) => it.type !== "Title" && it.type !== "Description");
  let i = 0;
  const tick = () => {
    if (i >= order.length) {
      v.state.last_say = { ts: now(), text: fixture.last_say.text };
      v.state.events.push({ ts: now(), text: `Said: "${fixture.last_say.text}"` });
      for (const d of v.devices) d.send(JSON.stringify({ type: "say", id: "say_end", text: fixture.last_say.text }));
      for (const d of v.dashboards) d.send(JSON.stringify({ type: "say", text: fixture.last_say.text }));
      broadcast(id);
      v.replaying = false;
      return;
    }
    const [itemId, src] = order[i++];
    const s = v.state;
    if (s.items[itemId]?.locked) return setTimeout(tick, 50);
    for (const ev of src.evidence) {
      if (ev.type === "photo" && !s.photos[ev.photo_id]) {
        s.photos[ev.photo_id] = { ...clone(fixture.photos[ev.photo_id]), url: photoUrl(id, ev.photo_id), ts: now() };
        s.events.push({ ts: now(), text: `Captured ${fixture.photos[ev.photo_id].category.replace(/_/g, " ")}` });
      }
      if (ev.type === "transcript" && !s.transcript.some((t) => t.id === ev.segment_id)) {
        const seg = fixture.transcript.find((t) => t.id === ev.segment_id);
        if (seg) {
          s.transcript.push(clone(seg));
          s.transcript.sort((a, b) => a.id - b.id);
        }
      }
    }
    s.items[itemId] = clone(src);
    if (src.status !== "missing") {
      const val = Array.isArray(src.value) ? src.value.join(", ") : src.value;
      s.events.push({ ts: now(), text: `${src.label}: ${val ?? src.status}` });
    }
    for (const f of fixture.flags.filter((f) => f.item_id === itemId)) {
      if (!s.flags.some((x) => x.id === f.id)) {
        s.flags.push(clone(f));
        s.events.push({ ts: now(), text: `Flag: ${f.text.split(":")[0]}` });
      }
    }
    broadcast(id);
    setTimeout(tick, STEP_MS);
  };
  setTimeout(tick, STEP_MS);
}

function send(res, status, body, type = "application/json") {
  res.writeHead(status, {
    "Content-Type": type,
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}

async function formData(req, body) {
  return new Request("http://x", { method: "POST", headers: req.headers, body }).formData();
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  try {
    if (req.method === "OPTIONS") return send(res, 204, "", "text/plain");

    if (req.method === "POST" && parts.length === 1 && parts[0] === "visits") {
      const id = `v${++counter}`;
      getVisit(id);
      console.log(`[mock] created ${id}`);
      return send(res, 200, { visit_id: id });
    }
    if (parts[0] === "media" && parts.length === 3) {
      const v = visits.get(parts[1]);
      const up = v?.media.get(parts[2]);
      if (up) return send(res, 200, up.body, up.type);
      const file = path.join(root, "public/fixtures/photos", path.basename(parts[2]));
      const types = { ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
      if (existsSync(file)) return send(res, 200, readFileSync(file), types[path.extname(file)] ?? "application/octet-stream");
      return send(res, 404, { detail: "no such media" });
    }
    if (parts[0] !== "visits" || parts.length < 3) return send(res, 404, { detail: "not found" });

    const id = parts[1];
    const v = getVisit(id);
    const s = v.state;

    if (req.method === "GET" && parts[2] === "state") return send(res, 200, s);

    if (req.method === "POST" && parts[2] === "batch") {
      const fd = await formData(req, await readBody(req));
      console.log(`[mock] batch ${id}: ${fd.getAll("photos").length} photos, transcript=${fd.has("transcript")}`);
      replay(id);
      return send(res, 200, { ok: true, mock: true });
    }

    if (req.method === "PATCH" && parts[2] === "items" && parts[3]) {
      const itemId = parts[3];
      const it = s.items[itemId];
      if (!it) return send(res, 404, { detail: "unknown item" });
      const { value } = JSON.parse((await readBody(req)).toString() || "{}");
      Object.assign(it, { value, locked: true, source: "human", status: "filled", confidence: 1 });
      s.flags = s.flags.filter((f) => !(f.item_id === itemId && (f.kind === "conflict" || f.kind === "missing")));
      s.events.push({ ts: now(), text: `Consultant edited: ${it.label}` });
      broadcast(id);
      return send(res, 200, it);
    }

    if (req.method === "POST" && parts[2] === "photos") {
      const fd = await formData(req, await readBody(req));
      const file = fd.get("photo");
      const slot = fd.get("slot");
      if (!(file instanceof Blob)) return send(res, 400, { detail: "photo missing" });
      const photoId = `p_up_${Date.now()}`;
      v.media.set(`${photoId}.img`, { type: file.type || "image/jpeg", body: Buffer.from(await file.arrayBuffer()) });
      s.photos[photoId] = {
        url: `/media/${id}/${photoId}.img`,
        source: "upload",
        ts: now(),
        category: typeof slot === "string" ? slot : "upload",
        slot: typeof slot === "string" ? slot : null,
        quality: { blur: false, reflection: false, finger: false, ok: true },
        description: `Uploaded ${file.name ?? "photo"}`,
      };
      if (typeof slot === "string" && s.items[slot]) {
        const it = s.items[slot];
        it.value = [...(Array.isArray(it.value) ? it.value : []), photoId];
        it.evidence = [...it.evidence, { type: "photo", photo_id: photoId }];
        Object.assign(it, { status: "filled", confidence: 0.9 });
        s.flags = s.flags.filter((f) => f.item_id !== slot);
      }
      s.events.push({ ts: now(), text: `Photo uploaded${typeof slot === "string" ? `: ${s.items[slot]?.label ?? slot}` : ""}` });
      broadcast(id);
      return send(res, 200, { photo_id: photoId });
    }

    if (req.method === "POST" && parts[2] === "homeowner-request") {
      const { phone } = JSON.parse((await readBody(req)).toString() || "{}");
      console.log(`[mock] would text ${phone}`);
      s.events.push({ ts: now(), text: "Homeowner link sent by SMS (mock)" });
      broadcast(id);
      return send(res, 200, { ok: true, mock: true });
    }

    return send(res, 404, { detail: "not found" });
  } catch (e) {
    console.error(e);
    return send(res, 500, { detail: String(e) });
  }
});

const wss = new WebSocketServer({ noServer: true });
server.on("upgrade", (req, socket, head) => {
  const parts = new URL(req.url, "http://x").pathname.split("/").filter(Boolean);
  if (parts[0] !== "ws" || (parts[1] !== "dashboard" && parts[1] !== "device") || !parts[2]) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    const id = decodeURIComponent(parts[2]);
    const v = getVisit(id);
    if (parts[1] === "dashboard") {
      v.dashboards.add(ws);
      ws.send(JSON.stringify({ type: "state", state: v.state }));
      ws.on("close", () => v.dashboards.delete(ws));
      if (id === "replay") replay(id);
      return;
    }
    // device
    v.devices.add(ws);
    let frames = 0;
    let audio = 0;
    ws.on("message", (data) => {
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (msg.type === "hello") {
        console.log(`[mock] device hello ${id} (${msg.device})`);
        v.state.events.push({ ts: now(), text: `${msg.device === "glasses" ? "Glasses" : "Phone"} connected` });
        broadcast(id);
        replay(id);
        setTimeout(() => ws.readyState === 1 && ws.send(JSON.stringify({ type: "capture", request_id: "cap_1", reason: "meter_cabinet" })), 4000);
        setTimeout(
          () =>
            ws.readyState === 1 &&
            ws.send(JSON.stringify({ type: "say", id: "say_1", text: "Old cabinet. Open it, I need the main fuse rating." })),
          6000,
        );
      } else if (msg.type === "frame") {
        frames += 1;
        for (const d of v.dashboards) if (d.readyState === 1) d.send(JSON.stringify({ type: "frame", jpeg_b64: msg.jpeg_b64 }));
      } else if (msg.type === "audio") {
        audio += 1;
        if (audio % 25 === 0) console.log(`[mock] ${id}: ${frames} frames, ${audio} audio chunks (${msg.sample_rate} Hz)`);
      } else if (msg.type === "photo") {
        const photoId = `p_cap_${Date.now()}`;
        v.media.set(`${photoId}.jpg`, { type: "image/jpeg", body: Buffer.from(msg.jpeg_b64, "base64") });
        v.state.photos[photoId] = {
          url: `/media/${id}/${photoId}.jpg`,
          source: "phone",
          ts: now(),
          category: "capture",
          slot: null,
          quality: { blur: false, reflection: false, finger: false, ok: true },
          description: `Captured on request ${msg.request_id}`,
        };
        v.state.events.push({ ts: now(), text: `Photo captured (${msg.request_id})` });
        broadcast(id);
      }
    });
    ws.on("close", () => v.devices.delete(ws));
  });
});

server.listen(PORT, () => console.log(`[mock] backend on http://localhost:${PORT}`));
