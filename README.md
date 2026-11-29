<div align="center">

# Spotter

**The site visit behind every solar design, done hands-free.**

Every solar + battery + heat pump quote starts with a site visit: the roof, the meter cabinet, the heating, the hot water.<br>
Wear the glasses, walk the house, talk to the homeowner.<br>
Spotter fills the site-visit checklist from what it sees and hears, tells you in your ear what's still missing,<br>
and hands the solar design everything it needs.

![Big Berlin Hack 2026](https://img.shields.io/badge/Big%20Berlin%20Hack-2026-111111)
![Reonic track](https://img.shields.io/badge/track-Reonic-ff8c21)
![iOS](https://img.shields.io/badge/iOS-SwiftUI-0a84ff)
![Backend](https://img.shields.io/badge/backend-FastAPI-059669)
![Dashboard](https://img.shields.io/badge/dashboard-Next.js-111111)

</div>

---

## Why it matters

Germany wants **500,000 heat pumps a year** and **215 GW of solar by 2030**. About 2 million heat pumps are installed
today; around 6 million are needed by 2030. Every single install starts with a site visit, and every site visit ends in
paperwork: a 25-field form, a photo log, a grid registration, a subsidy application, often a second visit because
something was missed. Installers are scarce, and their hours go into forms instead of roofs and boiler rooms.
**Bureaucracy is slowing down the energy transition.**

Spotter removes the paperwork from the visit itself, and turns every visit into structured data: roof faces and
pitch, shading, meter cabinet and main fuse, heating and hot water, each value with its evidence. Across Germany's
roughly **16 million single- and two-family houses**, that is the data layer of the energy transition:

- **Installers** quote the same day, without a second visit.
- **Grid operators** see what will connect where.
- **The state** gets subsidy applications backed by evidence, without the paper chase.

## Why

A solar design is only as good as the site visit behind it: which roof faces, which pitch, what shades it, how big the
main fuse is, whether the meter cabinet needs replacing, how the house is heated, where the heat pump can go.
The consultant has to look, ask, photograph and fill a long checklist, all while talking to the homeowner.
Anything missed means a second visit or a wrong offer.

Spotter does the paperwork while the consultant does the visit.

## From the visit to the solar design

| The design needs | Spotter gets it from |
|---|---|
| Roof faces, orientation, pitch, covering | Photos of every roof face, taken by the glasses when they are in view |
| Shading and obstacles (chimney, skylight, trees) | The live view, flagged when they cut into the usable area |
| Main fuse rating, room for a second meter | *"Open the meter cabinet, I need the main fuse rating."* Then the photo of the open cabinet |
| Existing PV, current heating, hot water | What the homeowner says, checked against the model plates (datasheets via Tavily) |
| Heat pump outdoor unit location | The spot the consultant shows, with the distance to the neighbour |
| Occupants, year built, heated area | The conversation with the homeowner, quoted word for word |

Every value comes with its evidence, so the PV + battery + heat pump design can start the same day.

## What it does

| | |
|---|---|
| 👓 **Sees and hears the visit** | Meta Ray-Ban glasses stream one frame per second and the conversation to the backend. |
| ✅ **Fills the checklist** | Every answer comes with evidence: a photo, or the exact words from the transcript. No evidence, no answer. |
| 📸 **Takes the photo that's needed** | When the camera sees something that fits an empty photo slot, the backend asks the glasses for a full-resolution shot. |
| 🗣️ **Speaks up, briefly** | At most one short line every 30 seconds, most important first: *"Old cabinet. Open it, I need the main fuse rating."* |
| 🚩 **Flags what changes the quote** | Possible asbestos roof, meter cabinet replacement, missing hot-water tank, heat-pump noise distance, existing PV. With sources. |
| 📱 **Closes the gaps afterwards** | One tap sends the homeowner an SMS link (protected by a code) to upload whatever is still missing. |

<p align="center">
  <img src="docs/glasses-app.png" width="300" alt="The iPhone companion app: live glasses view, connection chips and tools">
</p>

## How it works

```mermaid
flowchart LR
    G["👓 Meta glasses<br/>camera · mic · speakers"] <-->|Bluetooth| P["📱 iPhone app<br/>glasses-ios"]
    P -->|"frames 1/s · audio 16 kHz · photos"| B["⚙️ Backend<br/>FastAPI"]
    B -->|"capture · say"| P
    B <-->|"checklist state · live view · edits"| D["🖥️ Dashboard<br/>Next.js"]
    B --> AI["Gemini · Gradium<br/>Tavily · Vonage"]
    H["🏠 Homeowner"] -.->|"SMS link · uploads"| B
```

1. **Capture.** The iPhone app connects to the glasses and streams a low-res frame every second plus 16 kHz audio over one WebSocket.
2. **Understand.** The backend triages each frame (what is it, is it sharp), transcribes the conversation, and extracts checklist answers from photos and quotes.
3. **Reconcile.** Plain Python, no LLM: merge observations, mark conflicts between what was said and what was seen, apply the domain rules, raise flags.
4. **Guide.** The backend picks the single most useful thing to say next and plays it in the glasses.
5. **Review.** The dashboard shows the checklist filling up live, with every piece of evidence one click away. Human edits are locked.

## Trust by design

- **Never invent.** No evidence → the item stays *missing*. Every value links to a photo or a quote.
- **Exact options only.** Choice fields accept the checklist's own option strings, nothing else.
- **Conflicts are shown, not hidden.** Photo says tank, homeowner says instantaneous heater? Both pieces of evidence sit side by side.
- **Low confidence goes to a human.** Below 0.6, the item is marked *needs human*.
- **Humans win.** An edited item is locked; the pipeline never overwrites it.
- **Measured.** The eval suite counts the answers the system made up. That number should be zero.

## Repository

| Path | What | Stack |
|---|---|---|
| [`glasses-ios/`](glasses-ios) | iPhone companion for the glasses: streams camera and mic, takes photos on request, plays the copilot's voice. Checklist, photos and a privacy pause on the phone. | SwiftUI · Meta Wearables Device Access Toolkit |
| [`backend/`](backend) | Vision and transcript extraction, reconciliation, flags, voice, homeowner SMS. | FastAPI · Python 3.11 |
| [`dashboard/`](dashboard) | Live checklist with evidence, flags and the glasses' point of view. Also hosts `/capture`, a phone-browser fallback when there are no glasses. | Next.js · HeroUI · Tailwind · Supabase Realtime |
| [`eval/`](eval) | Five test visits with expected answers, scored for accuracy, conflicts, flags and invented answers. | Python |
| [`data/`](data) | Reonic challenge data: checklist schema, photos, transcripts. | |
| [`CONTRACTS.md`](CONTRACTS.md) | The shared spec: socket messages, REST routes, checklist state, domain rules. | |

Each part is built on its own branch (`glasses`, `backend`, `dashboard`, `eval`) and merged into `main`.

## Built with

| | Used for |
|---|---|
| **Meta Wearables Device Access Toolkit** | Camera stream, photo capture and session control on Ray-Ban Meta glasses |
| **Gemini** | Photo triage and checklist extraction from photos and transcripts |
| **Gradium** | Speech-to-text and the copilot's voice |
| **Tavily** | Datasheets behind the model plates the glasses read, and sources behind each flag |
| **Vonage** | SMS to the homeowner and the verification code on the upload page |
| **Supabase** | Visit state in the cloud with Realtime updates for the dashboard |
| **Aikido** | Security scan of the repository |

## Run it

Copy `.env.example` to `.env` and fill in the keys. Everything talks to the backend on port `8000`;
from the phone, use the laptop's LAN IP (`http://192.168.x.x:8000`) or a tunnel.

**Dashboard**

```bash
cd dashboard
npm install
npm run dev          # http://localhost:3000
```

`/visit/demo` shows a complete sample visit without any backend. No backend yet? `npm run mock` starts a
fake one that replays a visit item by item.

**Glasses app**

1. In the Meta AI app: Settings → App Info → tap the version number five times → turn on **Developer Mode**.
2. Open `glasses-ios/SiteVisitGlasses.xcodeproj`, pick your signing team, run on the iPhone.
3. In the app: **Register with Meta AI**, set the backend URL in Settings, press ▶.

No glasses? Turn on the mock device in the app's Settings, or open the dashboard's `/capture` page on any phone.
Details in [`glasses-ios/README.md`](glasses-ios/README.md).

**Eval**

```bash
python eval/run.py   # accuracy per visit, conflict and flag recall, invented answers, latency per step
```

## The protocol in one glance

```text
glasses app → backend   hello · frame (1/s, ≤640 px JPEG) · audio (16 kHz PCM16, 200 ms) · photo
backend → glasses app   capture (request_id) · say (text + audio)
backend → dashboard     state (full checklist) · frame · say
```

The full spec, including the checklist state and the domain rules, is in [`CONTRACTS.md`](CONTRACTS.md).

---

<div align="center">
Spotter: built in a weekend at Big Berlin Hack 2026 for the Reonic challenge.
</div>
