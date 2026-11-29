# Site Visit Copilot — contracts

The shared spec for every part of the system. Read it first, and agree on any contract change with the other parts before making it.

## Repo layout

```
/backend       FastAPI, Python 3.11
/dashboard     Next.js (App Router) + HeroUI v3, also hosts /capture (phone fallback)
/glasses-ios   SwiftUI app, Meta Wearables Device Access Toolkit
/eval          test visits + scoring
/data          reonic-challenge folder (CONTEXT.md, checklist/, images/, transcripts/)
```

Never commit the hackathon info file (it has event codes) or any `.env`.

## URLs

- Backend: `http://<laptop-ip>:8000`
- Device socket: `ws://<host>:8000/ws/device/{visit_id}`
- Dashboard socket: `ws://<host>:8000/ws/dashboard/{visit_id}`
- Dashboard: `http://localhost:3000`
- The phone reaches the laptop via LAN IP, or a tunnel (cloudflared / ngrok) if the venue Wi-Fi blocks it.

## Env vars

`GEMINI_API_KEY`, `GEMINI_MODEL`, `GRADIUM_API_KEY`, `TAVILY_API_KEY`, `VONAGE_API_KEY`, `VONAGE_API_SECRET`, `VONAGE_FROM`, `PUBLIC_BASE_URL`

Partner tech: Gemini (vision + extraction), Gradium (STT + TTS), Tavily (sources for flags), Vonage (SMS to homeowner + 2FA on the upload link). Aikido scan on the repo.

---

## 1. Device → backend (`/ws/device/{visit_id}`, JSON text frames)

```json
{"type":"hello","device":"glasses|phone","visit_id":"v1"}
{"type":"frame","ts":1732850000000,"seq":42,"jpeg_b64":"...","w":640,"h":480}
{"type":"audio","ts":1732850000000,"pcm16_b64":"...","sample_rate":16000,"channels":1}
{"type":"photo","ts":1732850000000,"request_id":"cap_7","jpeg_b64":"..."}
```

- `frame`: low-res, 1 per second.
- `audio`: 16 kHz mono PCM16, chunks of ~200 ms.
- `photo`: high-res, only sent in reply to a `capture` request.

## 2. Backend → device

```json
{"type":"capture","request_id":"cap_7","reason":"meter_cabinet"}
{"type":"say","id":"say_3","text":"Old cabinet. Open it, I need the main fuse rating.","audio_b64":"...","format":"wav"}
```

## 3. Checklist state (single source of truth)

Extends the output format suggested in CONTEXT.md. Item ids come from `schema.json`.

```json
{
  "visit_id": "v1",
  "checklist_id": "example",
  "updated_at": 1732850000000,
  "items": {
    "<item_id>": {
      "type": "Radio|Checkbox|Freetext|Image|Signature|Title|Description",
      "label": "Roof tile type",
      "block": "PV",
      "segment": "PV: Roof planning",
      "options": ["Beaver tail", "flat tile", "..."],
      "visible": true,
      "value": null,
      "status": "filled|missing|conflict|needs_human|not_applicable",
      "confidence": 0.0,
      "source": "ai|human",
      "locked": false,
      "evidence": [
        {"type": "photo", "photo_id": "p_0412"},
        {"type": "transcript", "segment_id": 14, "quote": "just a small heater under the sink"}
      ],
      "note": "Homeowner mentions an instantaneous heater, photo shows a tank."
    }
  },
  "photos": {
    "p_0412": {
      "url": "/media/v1/p_0412.jpg",
      "source": "glasses|phone|upload|homeowner",
      "ts": 1732850000000,
      "category": "meter_cabinet",
      "slot": "<image item_id or null>",
      "quality": {"blur": false, "reflection": false, "finger": false, "ok": true},
      "description": "Old meter cabinet, wooden board, screw-in fuses"
    }
  },
  "transcript": [
    {"id": 14, "speaker": "consultant|homeowner|unknown", "start_ms": 0, "end_ms": 0, "text": "..."}
  ],
  "flags": [
    {"id": "f1", "level": "high|medium|low", "kind": "missing|conflict|overlooked|quality",
     "item_id": "<item_id or null>", "text": "Old meter cabinet with screw fuses: replacement likely.",
     "sources": [{"title": "...", "url": "..."}]}
  ],
  "events": [{"ts": 1732850000000, "text": "Captured meter cabinet"}],
  "last_say": {"ts": 1732850000000, "text": "..."}
}
```

`value` by type: Radio → one option string. Checkbox → list of option strings. Freetext → string. Image → list of photo ids. Signature → always null.

### Hard rules

1. **Never invent.** No evidence → `value: null`, `status: "missing"`. Every non-null value has at least one evidence entry.
2. Radio/Checkbox values must be exact option strings from the schema. Anything else is dropped.
3. `locked: true` (human edit) is never overwritten by the pipeline.
4. Title/Description → `not_applicable`. Signature → `needs_human`, value null.
5. Photo and transcript disagree → `status: "conflict"`, value = photo's answer (suggested), both pieces of evidence attached, plus a conflict flag.
6. Confidence below 0.6 → `needs_human`.

## 4. Backend → dashboard (`/ws/dashboard/{visit_id}`)

```json
{"type":"state","state":{...}}
{"type":"frame","jpeg_b64":"..."}
{"type":"say","text":"..."}
```

Send the full `state` on connect and after every change (throttle 250 ms). Forward live frames for the POV tile.

## 5. REST

```
POST  /visits                          {"checklist":"example"} → {"visit_id"}
GET   /visits/{id}/state
POST  /visits/{id}/batch               multipart: photos[], transcript → runs the full pipeline
PATCH /visits/{id}/items/{item_id}     {"value": ...} → locked, source=human, status=filled, re-reconcile
POST  /visits/{id}/photos              multipart: photo, optional slot → re-process
POST  /visits/{id}/homeowner-request   {"phone": "+49..."} → builds the list of missing items, sends SMS via Vonage with the link
GET   /h/{token}                       homeowner page: asks for the 2FA code first (Vonage Verify), then shows what's missing + upload
POST  /h/{token}/verify                {"code"} → unlocks the page
POST  /h/{token}/photos                → same path as /visits/{id}/photos, source=homeowner (only after verify)
```

## 6. Backend internals

```python
Observation = {"item_id", "value", "evidence", "confidence", "source_kind": "photo|transcript"}

schema.load(path) -> Checklist                     # flat items: id, type, label, block, segment, options, conditions
vision.triage(jpeg) -> {category, quality, description, worth_capture}
extract.from_photo(photo, items_for_category) -> [Observation]
extract.from_transcript(segments_window, items) -> [Observation]   # must quote segment id + exact words
reconcile(checklist, observations, locked_items) -> (items, flags) # pure Python, no LLM, unit tested
gaps.next_utterance(state, last_say) -> str | None                 # max 1 line / 30 s, ≤ 12 words, high flags first
sources.for_flag(flag) -> [{title, url}]                           # Tavily, cached
```

Log every LLM call (step name, latency, tokens) to `backend/runs/calls.jsonl`.

## 7. Domain rules (inside reconcile)

| Trigger | Flag |
|---|---|
| Corrugated fibre cement roof | high, "Possible asbestos roof" |
| Meter cabinet: wooden board, screw-in fuses or no free meter space | high, "Meter cabinet replacement likely" |
| No hot water tank (combi / instantaneous heater) and heat pump relevant | medium, "New hot water tank needed" |
| Heat pump location < 5 m from neighbours | medium, "Noise: check distance" |
| Chimney, skylight, dormer, satellite dish on roof | low, "Reduces usable roof area / shading" |
| Existing PV, solar thermal or wallbox | medium, "Existing system changes the plan" |
| Required image slot empty | missing, "Ask for a photo of X" |
| Photo fails quality check | quality, "Retake: blurry / reflection / finger" |
