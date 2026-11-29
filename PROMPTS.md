# Claude Code prompts — one per worktree

Setup once:
```
git init site-visit-copilot && cd site-visit-copilot
# put CONTRACTS.md at the root, the reonic-challenge folder in /data
git add . && git commit -m "contracts + data"
git worktree add ../svc-glasses   -b glasses
git worktree add ../svc-backend   -b backend
git worktree add ../svc-dashboard -b dashboard
git worktree add ../svc-eval      -b eval
```
Open one Claude Code session per folder and paste the matching prompt.

---

## 1. Glasses (Swift)

```
Read CONTRACTS.md first. You own /glasses-ios only.

Build a minimal SwiftUI iOS app with the Meta Wearables Device Access Toolkit.
First install the docs plugin:
  claude plugin marketplace add meta/meta-wearables-dat-ios
  claude plugin install mwdat-ios@mwdat-ios-marketplace
Start from Meta's sample app. Glasses are in Developer Mode in the Meta AI app.

In this order, and test each step on the real glasses before the next:
1. Connect to the glasses and start a low-res camera stream.
2. Text fields for backend URL + visit id. Open a WebSocket to /ws/device/{visit_id}, send "hello".
3. Every 1 s, send the latest frame as JPEG (~640 px wide, quality 0.6) as a "frame" message.
4. Record mic audio through the Bluetooth headset route, 16 kHz mono PCM16, 200 ms chunks, send as "audio" messages.
5. On a "capture" message: capture a single high-res photo from the stream and send it as "photo" with the same request_id.
6. On a "say" message: play audio_b64 so it comes out of the glasses speakers.
7. One debug screen: connection state, frames sent, last "say" text.

Also make it work with Mock Device Kit (phone camera as feed) so it can be tested without the glasses.
No auth, no persistence, no UI polish.
Done when: the backend logs frames + audio from the real glasses and a "say" plays in the glasses.
```

---

## 2. Backend (Python)

```
Read CONTRACTS.md, data/CONTEXT.md and data/checklist/schema.json first. You own /backend only.
Stack: FastAPI, Python 3.11, google-genai SDK, httpx. Model name from env GEMINI_MODEL.

Build in this order. After each step, run it on the files in /data and print the result before moving on.

1. schema.load(): parse schema.json into flat items (id, type, label, block, segment, options, conditions). Handle conditional visibility.
2. Batch pipeline, POST /visits/{id}/batch:
   - vision.triage per photo (Gemini, JSON schema output): category from a fixed list built from the Image item labels, quality {blur, reflection, finger}, one-line description. Assign photos to Image slots.
   - extract.from_photo: only the items relevant to that category, options listed verbatim.
   - extract.from_transcript: windows of ~15 segments; every observation must give segment id + exact quote.
   - Validate: Radio/Checkbox values must be exact option strings, otherwise drop.
3. reconcile(): pure Python, no LLM. Statuses + domain rules from CONTRACTS.md §7. Unit tests for every status and every rule. Never invent: no evidence = missing.
4. State in memory + JSON dump to backend/runs/{visit_id}.json. WebSocket /ws/dashboard broadcasts full state on change (throttle 250 ms).
5. PATCH item (lock it), POST photo (re-process just that photo, re-reconcile).
6. Live mode on /ws/device:
   - Frames: drop near-duplicates (perceptual hash), triage max 1 frame/s in a background task.
   - If a frame is good for an empty slot → send "capture"; the returned photo goes through extract.
   - Audio → Gradium streaming speech-to-text (read Gradium's docs for the API) → transcript segments → extract every 5 new segments.
   - Forward frames to the dashboard socket.
7. gaps.next_utterance(): max one line every 30 s, high flags first, ≤ 12 words. Gradium TTS → "say" to device + dashboard.
8. Tavily: one search per high/medium flag (official guidance, local grid operator rules from the postcode), cache, attach top 2 sources.
9. Vonage: POST /visits/{id}/homeowner-request sends an SMS with a link (Vonage Messages). /h/{token} asks for a code first (Vonage Verify), then lists what's missing in plain words with upload + answer fields. Uploads go through the same photo path.

Log every LLM call (step, latency, tokens) to backend/runs/calls.jsonl.
Done when: python -m backend.run_batch on the example data prints a filled checklist JSON with evidence, and the live loop works from the phone fallback page.
```

---

## 3. Dashboard (Next.js)

```
Read CONTRACTS.md first. You own /dashboard only.
Stack: Next.js App Router, HeroUI v3, Tailwind. Render everything from the state object; no business logic in the UI.

First write dashboard/fixtures/state.json by hand from the contract (one item of each status, a conflict, 3 flags, 4 photos) and build against it, so you don't wait for the backend.

Pages:
1. /visit/[id] — the main screen, must look great in a 1920×1080 screen recording:
   - Top: visit name, Live badge, "Ask homeowner" button, 4 counters (filled, missing, conflicts, flags).
   - Left (wide): checklist tree Block > Segment > Item. Status chip per item (filled green, missing gray, conflict amber, needs human blue). Value + confidence. Evidence chips: photo → modal with the photo; transcript → quote + timestamp. Inline edit by type (Radio, Checkbox, Freetext, Image slot with drop zone). Edited items show a "human" badge. Conflicts show photo and quote side by side with "Use this" on each.
   - Right: live glasses view (latest frame), "Last said" box, flags sorted by level with source links (click scrolls to the item), event feed.
   - An item that just changed gets a short highlight.
2. /new — create a visit; upload photos + transcript (batch mode) or "Start live".
3. /capture?visit=… — phone fallback: rear camera via getUserMedia, send a frame every 1 s on the device socket, mic → 16 kHz PCM16 via AudioWorklet, play "say" audio.
4. /eval — table from eval/report.json.

Done when: every component renders from the fixture, then updates live from the backend socket.
```

---

## 4. Eval + test visits

```
Read CONTRACTS.md, data/CONTEXT.md, data/checklist/schema.json and data/transcripts first. You own /eval only.

1. Build 5 test visits in eval/visits/v1..v5, each with:
   - transcript.json in the exact format of the Reonic transcripts,
   - photos: reuse data/images (file names say what's in them), generate missing ones with a Gemini image model only if needed,
   - expected.json: expected value + status for every item, using real item ids from schema.json.
   Scenarios:
   v1 asbestos roof (corrugated fibre cement) + old meter cabinet
   v2 homeowner says instantaneous heater, photo shows a tank (conflict)
   v3 house connection box never photographed (missing)
   v4 blurry photos and a finger in the frame (quality)
   v5 clean modern house: mostly filled, no false flags
   Every visit also has items with no evidence at all → expected status "missing".
2. eval/run.py: run the backend batch pipeline on each visit, compare with expected.json, report per visit and total:
   - choice-field accuracy (exact match)
   - photo-to-slot accuracy
   - conflict recall, flag recall (asbestos, meter cabinet)
   - invented answers: filled when expected was missing (the metric we show the jury)
   - latency per step from backend/runs/calls.jsonl
   Write eval/report.json + a markdown table.
3. eval/FAILURES.md: where it still fails and why. The jury asked to see failures.
Done when: python eval/run.py prints the table.
```
