# glasses-ios — SVC Glasses

Minimal SwiftUI app for Meta Ray-Ban glasses (Meta Wearables Device Access Toolkit 1.1.0).
It streams the glasses camera and mic to the backend and plays the backend's "say" messages
in the glasses speakers. Message formats: `CONTRACTS.md` §1–2.

| Contract | What the app does |
|---|---|
| `hello` | sent on every (re)connect, `device: "glasses"` |
| `frame` | every 1 s, latest stream frame, long side ≤ 640 px, JPEG q 0.6 (glasses low-res stream is portrait 360×640) |
| `audio` | glasses mic over the Bluetooth HFP route, 16 kHz mono PCM16, 200 ms chunks (6400 bytes). Silence is sent while a "say" plays, so the backend doesn't transcribe itself |
| `capture` → `photo` | in-stream photo capture (`stream.capturePhoto(.jpeg)`), same `request_id`. Captures run one at a time. If the SDK delivers nothing within 15 s, the latest stream frame is sent instead |
| `say` | plays `audio_b64` (wav/mp3/aac) through the HFP route. No audio → on-device TTS of `text` |

## Run on the phone + glasses

1. Meta AI app → your glasses → Developer Mode on.
2. Open `SiteVisitGlasses.xcodeproj` in Xcode with your Apple ID added in Settings → Accounts. Two camera links, picked with the `GLASSES_LINK` build setting:
   - `bt` (default): Bluetooth Classic (`com.meta.ar.wearable` external accessory). Signs with a free personal team (`MX3K2N5G3S`). The phone stays on its normal Wi-Fi, so a LAN backend stays reachable. Dev only: App Review would ask for an MFi PPID.
   - `wifi`: the glasses' Wi-Fi hotspot (Meta's default, better bandwidth). Needs a paid team, for the Hotspot Configuration + Wi-Fi Info capabilities. Set `GLASSES_LINK = wifi` and `DEVELOPMENT_TEAM` to the paid team.
3. Run on the iPhone. In the app:
   - **Register with Meta AI** (black banner), approve in Meta AI; it returns via `svcglasses://`.
   - Settings (slider button, top right): enter the backend URL (`http://<laptop-ip>:8000` or a tunnel `https://…`) and the visit id. Its orange badge counts what's switched on but not working yet.
   - The round black ▶ button at the bottom starts camera + backend + mic together. The **Camera / Backend / Mic** chips toggle each one; a green dot means it's running. The first time, Meta AI asks for camera permission.
   - Settings → Audio route should show `BluetoothHFP` once the glasses mic is in use.
   - The **Copilot voice** card (swipe the carousel) shows the last "say"; **Test speaker** checks the output path without a backend. The magnifier button opens the log.

## Tools on the home screen

- **Profile:** tap the avatar to pick a photo; the name ("Hello Hannes") is in Settings. "Site Visit" plus the visit clock sits under it.
- **Checklist:** done/total, flags, and what's still missing. It reads the same checklist `state` the dashboard gets, read-only, from `/ws/dashboard/{visit_id}` (CONTRACTS.md §3–4).
- **Photos:** every photo sent this visit (memory only), labelled by the capture `reason`.
- **Repeat last:** replays the last "say" in the glasses.
- **Privacy pause:** nothing leaves the phone. No frames, the mic sends silence, captures are skipped until resumed.

## Supabase (read-only)

The backend writes each visit's checklist `state` to the Supabase `visits` table (see `dashboard/supabase/README.md`
on the dashboard branch). With Supabase configured, the app:

- lists the visits in Settings → **Visit**; picking one switches the backend sockets to it too;
- follows the chosen visit's checklist and photos live (Realtime → REST re-fetch, plus a 30 s safety poll),
  **even without the laptop backend**. The socket and Supabase copies are merged; the newer `updated_at` wins.

Setup: copy `Config/Supabase.xcconfig.example` to `Config/Supabase.xcconfig` (git-ignored) and put in the project
host and the **publishable** key (Supabase → Project settings → API keys). Never the service role key: the app only
reads, through RLS. Without the file, the app builds and runs without the Supabase features.

## Without glasses (Mock Device Kit, Debug builds)

Settings → **Mock device (phone camera)**: this pairs a simulated Ray-Ban Meta whose camera feed is the phone's back camera. Mic and speaker fall back to the phone.

Simulator (no camera), everything started from launch arguments:

```bash
xcrun simctl launch booted com.svc.glasses.bbh26 -autostart YES -mock YES \
  -backendURL http://127.0.0.1:8765 -visitId v1 -mockFeedPath /path/to/video.mp4
```

`-backendURL` and `-visitId` work on the phone too (Xcode scheme → Run → Arguments).

## Known limits

- With `GLASSES_LINK = wifi`, camera streaming moves the phone's Wi-Fi onto the glasses' network. A backend on the venue LAN may then be unreachable, so use a tunnel URL (reached over cellular) if Connect keeps retrying while the stream runs.
- Builds signed by a free team expire after 7 days. Reinstall from Xcode.
- Only Debug builds include the mock toggle.
