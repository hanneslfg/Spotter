# Site Visit Copilot: how it works and how to test it

This guide explains what the app does, how the parts talk to each other, what is finished today, and how to
check that each part works. Part 6 is a step-by-step test session for Hannes.

---

## 1. What it does

A solar and heat-pump consultant visits a house before an offer can be made. They have to look at the roof, the
meter cabinet and the heating, ask the homeowner questions, take photos and fill a long checklist, all while
talking to the homeowner. Anything missed means a second visit or a wrong quote.

With Site Visit Copilot the consultant wears Meta Ray-Ban glasses and just does the visit:

1. **The glasses see and hear.** They send one camera frame per second and the conversation to our backend.
2. **The checklist fills itself.** The backend reads the frames and the transcript and fills checklist items.
   Every answer points to its evidence: a photo, or the exact words the homeowner said. No evidence, no answer.
3. **It takes the photo that's needed.** When the camera sees something that fits an empty photo slot (say the
   open meter cabinet), the backend asks the glasses for a full-resolution photo.
4. **It speaks up, briefly.** At most one short sentence every 30 seconds, most important first, for example
   *"Old cabinet. Open it, I need the main fuse rating."*
5. **It flags what changes the quote.** Possible asbestos roof, meter cabinet replacement, no hot-water tank,
   heat pump too close to the neighbours, an existing PV system. With sources.
6. **The office watches it live.** The dashboard shows the checklist filling up, the glasses' view, the flags,
   and lets a person correct anything. Human edits are locked; the AI never overwrites them.
7. **Gaps get closed afterwards.** One button texts the homeowner a link (protected by a code) to upload what is
   still missing.

The rules that keep it trustworthy:

| Rule | What you see in the dashboard |
|---|---|
| Never invent | An item without evidence stays **Missing** |
| Exact options only | Choice items only ever show one of the checklist's own options |
| Conflicts are shown | Photo and quote disagree → amber **Conflict**, both side by side, one click to pick |
| Unsure goes to a person | Confidence below 60 % → blue **Needs human** |
| People win | An edited item shows **Human** and is never overwritten |

---

## 2. The parts and where they stand

| Part | Where | What it is | Status today |
|---|---|---|---|
| Glasses app | branch `glasses`, `glasses-ios/` | iPhone app that connects to the glasses, streams camera and mic, takes photos on request, plays the copilot's voice | Built. Works in the simulator and with the mock device. Real glasses: registration seen, streaming not yet confirmed |
| Backend | branch `backend`, `backend/` | FastAPI server: reads photos and transcript, fills the checklist, flags, voice, homeowner SMS | **Not built yet** (only the skeleton). Until it exists, the **mock backend** stands in for it |
| Dashboard | branch `dashboard`, `dashboard/` | The web screen (Next.js). Also has `/new` (start a visit), `/capture` (phone instead of glasses), `/eval` | Built and tested against the mock backend and Supabase |
| Mock backend | `dashboard/scripts/mock-backend.mjs` | Fake backend with the same API. Replays a sample visit item by item. Understands nothing | Built |
| Supabase | project `site-visit-copilot` (org tabl) | Cloud copy of every visit, with live updates | Tables and one sample visit are live. The backend doesn't write to it yet |
| Eval | branch `eval`, `eval/` | Five test visits with expected answers, scores the pipeline | **Not built yet**. `/eval` shows an empty state |
| Contracts | `CONTRACTS.md` | The shared spec: messages, routes, the checklist state, the rules | Written |

So today you can test: the dashboard on its own, the dashboard live against the mock backend, the phone as
glasses, the glasses app against the mock backend, and the cloud copy. You can't test real AI answers until
the backend exists.

---

## 3. How it works

```mermaid
flowchart LR
    G["Meta glasses<br/>camera, mic, speakers"] <-->|Bluetooth| P["iPhone app<br/>glasses-ios"]
    PH["Any phone<br/>/capture page"] -.->|"instead of glasses"| B
    P -->|"frames 1/s, audio 16 kHz, photos"| B["Backend<br/>(today: mock)"]
    B -->|"capture, say"| P
    B -->|"state, frames, say"| D["Dashboard<br/>/visit/[id]"]
    D -->|"edits, uploads, ask homeowner"| B
    B -->|"saves the state"| S[("Supabase<br/>visits")]
    S -->|"live updates"| D
    S -->|"live updates"| P
```

### The three connections

| Connection | Direction | Messages |
|---|---|---|
| Device socket `ws://<backend>/ws/device/{visit_id}` | glasses app or `/capture` → backend | `hello`, `frame` (1 per second, JPEG ≤ 640 px), `audio` (16 kHz mono PCM16, 200 ms chunks), `photo` (only after a `capture`) |
| | backend → glasses app | `capture` (take a full photo now), `say` (text plus audio to play) |
| Dashboard socket `ws://<backend>/ws/dashboard/{visit_id}` | backend → dashboard and iPhone app | `state` (the whole checklist), `frame` (for the live view), `say` |
| REST `http://<backend>/visits/...` | dashboard → backend | create visit, upload batch, edit item, upload photo, ask homeowner |

### The checklist state

Everything the dashboard shows comes from one JSON object per visit, the **state** (CONTRACTS.md §3):

- `items`: every checklist item with its block and segment (General, PV, Electrical, Heat pump, Handover),
  type (Radio, Checkbox, Freetext, Image, Signature), value, status, confidence, source (ai or human) and
  evidence (photo ids and transcript quotes).
- `photos`: every photo with its category, quality check (blurry, reflection, finger) and the slot it fills.
- `transcript`: who said what, with timestamps.
- `flags`: risks with a level (high, medium, low), a kind, the item they belong to and sources.
- `events`: the activity log. `last_say`: the last sentence spoken in the glasses.

The dashboard has **no business logic**. It never decides a status or a value; it only shows the state and
sends edits back to the backend, which decides.

### Where data lives

- The backend keeps the state in memory, writes `backend/runs/{visit_id}.json`, and (once built) saves every
  change to Supabase.
- Supabase table `visits` holds one row per visit with the whole state. The dashboard and the iPhone app read
  it and get a live update on every change, so they work even when the laptop's backend isn't reachable.
- Photos go to the Supabase storage bucket `visit-photos`.
- Live camera frames are never stored; they go straight from the backend to the dashboard.

---

## 4. A tour of the dashboard

Open `/visit/demo` (sample data, no backend needed). At 1920×1080 it looks like this:

| Area | What it shows | Try |
|---|---|---|
| Left rail | Visit, New visit, Phone capture, Eval; the consultant at the bottom | Hover the icons |
| Top bar | Search, live status, copy the phone link, full screen, **Ask homeowner** | Type "roof" in the search |
| Left column, first card | The consultant (Jonas Weber) with the glasses' live view, or the last photo when there's no stream | Click the ↗ arrow |
| Left column, other cards | One card per **flag**, most serious first, with sources | Click a card: the checklist jumps to the item |
| Centre, top | House photo, visit name, % complete, filters **All / Open / Filled**, the four counters | Click **Open** |
| Centre, list | The checklist by block and segment: value, confidence, status tag, evidence chips, edit pencil | Click a photo chip or a quote chip |
| Centre, bottom | The last sentence the glasses said, with a button to play it on the laptop | Press the black play button |
| Right, Photos | Every photo with its time | Click a tile |
| Right, Activity | What happened, newest first; link to the transcript | Click **Transcript** |
| Right, Open | Items that still need something: conflicts first, then needs-human, then missing | Click one |

Status tags: **Filled** (green text), **Missing** (grey text), **Conflict** (amber), **Needs human** (blue),
**Human** (black, someone edited it).

When something changes live, the changed row lights up blue for a moment, new flags slide in, the counters pop,
and (with the eye button on) the list scrolls to the change.

---

## 5. Setup (once)

You need: a Mac, Node 20 or newer, Chrome, Git. For the glasses app also Xcode and an iPhone.

```bash
git clone https://github.com/amilkourd/site-visit-copilot.git
cd site-visit-copilot
git switch dashboard
cd dashboard
npm install
```

The repo is private: ask Amil to add your GitHub account first.

**Cloud (optional, for test 2):** create `dashboard/.env.local` with these two lines. The key is the project's
*publishable* key (read-only); ask Amil or copy it from Supabase → project `site-visit-copilot` → Project
Settings → API Keys. Never commit this file (it's already ignored).

```bash
NEXT_PUBLIC_SUPABASE_URL=https://rzhukxaafpxpdrwwoomb.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Start the dashboard (leave this terminal running):

```bash
npm run dev
```

It runs on <http://localhost:3000>.

---

## 6. Test session for Hannes

Hi Hannes! This takes about an hour if you do everything. Each test lists what to do and what you should see.
Tick the boxes; if something doesn't match, note the test number and step, and send a screenshot (template at
the end).

### Test 1: the sample visit (5 min, no backend)

1. Open <http://localhost:3000/visit/demo>.
2. Check the numbers at the top of the centre card.
   - [ ] Title "Müller residence, Berlin-Pankow", **59% complete**
   - [ ] Counters: **13** Filled, **4** Missing, **1** Conflict (amber), **5** Flags (red)
3. Click the **Possible asbestos roof** card on the left.
   - [ ] The list scrolls to **Roof covering** ("Corrugated fibre cement") and outlines it in blue
4. In **Roof covering**, click the quote chip *Those are corrugated sheets on the roof*.
   - [ ] A window shows the transcript around it, with the quoted words highlighted
5. Click the **Roof** photo chip.
   - [ ] A large photo of the house opens, with category, source (glasses), time and quality "OK"
6. Scroll to **Hot water preparation**.
   - [ ] Amber **Conflict** tag, with "Photo shows: Hot water tank" and "Homeowner said: …small heater under
     the sink" side by side, each with **Use this**
7. Click **Use this** under "Homeowner said".
   - [ ] Value becomes "Instantaneous water heater", tags **Human** and **Filled**
   - [ ] Conflicts goes 1 → 0, Flags 5 → 4, Activity shows "Consultant edited: Hot water preparation"
8. Click the pencil on **Main fuse rating (A)**, type `35`, press Enter.
   - [ ] Shows **35**, **Human**, **Filled**; Missing goes down by 1
9. Drag any image from your desktop onto **Photo: house connection box** ("Add photo").
   - [ ] The image appears as a thumbnail and the item turns **Filled**
10. Click **Open** in the filter buttons, then **All**. Type `fuse` in the search at the top left.
    - [ ] Open shows only items still to do; search shows only matching items
11. Reload the page.
    - [ ] Everything is back to the start (sample mode keeps edits only until reload)

### Test 2: the cloud copy (5 min, needs `.env.local`)

1. Restart `npm run dev` if you just created `.env.local`.
2. Open <http://localhost:3000/new>.
   - [ ] Under **Recent** you see "Müller residence, Berlin-Pankow" with 59%
3. Click it (it opens `/visit/mueller-pankow`). No backend is running, that's expected.
   - [ ] Same visit as test 1, top left of the centre card says **Live**
4. Make a live change in Supabase (you need access to the tabl organisation; ask Amil for an invite). Supabase →
   project `site-visit-copilot` → SQL Editor, run:

   ```sql
   update visits
   set state = replace(replace(state::text,
     '"value":"1978"', '"value":"1979"'),
     '"updated_at":1795944805000', '"updated_at":1795944999000')::json
   where id = 'mueller-pankow';
   ```

   - [ ] Within about a second, **Year of construction** changes to 1979 and lights up, without reloading
5. Put it back:

   ```sql
   update visits
   set state = replace(replace(state::text,
     '"value":"1979"', '"value":"1978"'),
     '"updated_at":1795944999000', '"updated_at":1795944805000')::json
   where id = 'mueller-pankow';
   ```

   Then reload the page (the screen ignores a state that's older than the one it shows).

### Test 3: a live visit with the mock backend (10 min)

1. Open a second terminal:

   ```bash
   cd site-visit-copilot/dashboard
   PORT=8010 npm run mock
   ```

   - [ ] It prints `[mock] backend on http://localhost:8010`

   We use port 8010 so the real backend can keep 8000 later.
2. Open <http://localhost:3000/new?backend=http://localhost:8010>.
3. Type a visit name, e.g. `Test Hannes`. In **Upload**, drop one or two photos (anything; the mock ignores
   them). Click **Run**.
   - [ ] You land on `/visit/v1` (or v2…) with your visit name
   - [ ] Items fill one by one (about one per second): rows light up, counters go up, flags slide in on the
     left, Activity grows on the right
   - [ ] The list follows the changes (eye button is black). Scroll yourself: following pauses for 6 s
   - [ ] After about 20 s: 13 Filled, 4 Missing, 1 Conflict, 5 Flags, and the last sentence at the bottom
4. Repeat the edits from test 1 (step 7 and 8) on this visit.
   - [ ] Same results, and this time they come back from the backend: the mock terminal shows nothing, but the
     Activity entry appears and the numbers change
5. Click **Ask homeowner** (top right), enter `+49 151 23456789`, **Send**.
   - [ ] It says "Sent"; the mock terminal prints `[mock] would text +4915123456789`
6. Stop the mock with Ctrl+C.
   - [ ] The dot on the status icon (top right, next to the link icon) turns amber, and hovering it says
     "Backend reconnecting". Start the mock again: the dot goes back to red

### Test 4: a phone as the glasses (15 min)

Phones only allow the camera on `https`, so we put both servers behind free tunnels.

1. Mock running on 8010 (test 3) and dashboard running on 3000.
2. In two more terminals:

   ```bash
   brew install cloudflared
   cloudflared tunnel --url http://localhost:3000
   ```

   ```bash
   cloudflared tunnel --url http://localhost:8010
   ```

   Each prints an address like `https://something-random.trycloudflare.com`. The first is the dashboard, the
   second the backend.
3. On the phone, open (replace both addresses):

   `https://DASHBOARD-ADDRESS/capture?visit=phone1&backend=https://BACKEND-ADDRESS`

   Tap **Start camera and mic** and allow both.
   - [ ] Top of the phone: green dot **Connected**, the camera and mic counters go up, the level bar moves
     when you talk
4. On the laptop open <http://localhost:3000/visit/phone1?backend=http://localhost:8010>.
   - [ ] The live view card (top left) shows what the phone's camera sees, with a red **Live** badge, updated
     every second
   - [ ] The checklist fills like in test 3
   - [ ] After about 4 s the phone screen flashes white (the backend asked for a photo) and "photos 1" appears
   - [ ] After about 6 s the phone shows "Old cabinet. Open it, I need the main fuse rating." (most phones also
     speak it)
   - [ ] The mock terminal prints lines like `phone1: 25 frames, 125 audio chunks (16000 Hz)`
5. Tap **Stop** on the phone.

Shortcut for step 3: on `/new` (opened through the dashboard address), put the backend address in **Backend**,
open **Live**, **Start live**, then scan the QR code with the phone.

### Test 5: the glasses app (20 min, Xcode)

The app lives on the `glasses` branch. Check it out next to the dashboard:

```bash
cd site-visit-copilot
git worktree add ../svc-glasses glasses
open ../svc-glasses/glasses-ios/SiteVisitGlasses.xcodeproj
```

Keep the mock (8010) and the dashboard (3000) running. Find the laptop's address with
`ipconfig getifaddr en0` (for example `10.6.67.135`). The iPhone must be on the same Wi-Fi. If macOS asks
whether `node` may accept incoming connections, click **Allow**.

**a) iPhone, no glasses.** Run the app on your iPhone from Xcode (pick your own signing team). In the app:
Settings → turn on **Mock device (phone camera)**, backend URL `http://LAPTOP-ADDRESS:8010`, visit id
`glasses1`. Press the black ▶.

**b) Real glasses.** In the Meta AI app: your glasses → Developer Mode on. In our app: **Register with Meta AI**,
approve, come back, same Settings as above but mock off, press ▶. Settings → Audio route should say
`BluetoothHFP`.

For both, open <http://localhost:3000/visit/glasses1?backend=http://localhost:8010> on the laptop:

- [ ] The app's **Camera / Backend / Mic** chips have green dots
- [ ] The live view card on the laptop shows the glasses' (or phone's) view, portrait, refreshed every second
- [ ] The checklist fills like in test 3; the app's **Checklist** tool shows the same progress
- [ ] After about 4 s the app takes a photo (the mock asked for one); the **Photos** tool shows it
- [ ] After about 6 s you hear "Old cabinet. Open it, I need the main fuse rating." in the glasses (or the
  phone), and the app's **Copilot voice** card shows the text
- [ ] **Privacy pause** in the app: the laptop's live view stops updating until you resume

### Test 6: things that don't exist yet

- <http://localhost:3000/eval> shows "No report yet" until the eval script has run. That's expected.
- Real AI answers (from your own photos and voice) need the real backend. When it runs on port 8000, repeat
  tests 3 to 5 without `?backend=…` and with `8000` instead of `8010` in the glasses app; your own words and
  photos should then produce the answers.

### Reporting a problem

```text
Test / step:     e.g. Test 4, step 4
What I did:
What I expected: (copy the checkbox)
What I saw:
Screenshot:      (attach)
Browser / phone: e.g. Chrome 131 on the Mac, Safari on iPhone 16
Terminal output: (last lines of `npm run dev` and of the mock)
```

---

## 7. When something looks wrong

| Symptom | Fix |
|---|---|
| Styles look old or broken after an update | Stop `npm run dev`, run `rm -rf .next` in `dashboard/`, start again |
| "Can't reach the backend" | The mock isn't running, or the page has no `?backend=http://localhost:8010` |
| Phone: "page isn't on https" / camera blocked | Open the page through the `trycloudflare.com` address, not the laptop IP |
| Phone: page loads but buttons do nothing | Use a `trycloudflare.com`, `ngrok` or private-network address; others are blocked in dev mode |
| Phone: "backend is http" | The `backend=` part of the address must be the backend's `https://` tunnel |
| Glasses app keeps retrying | Same Wi-Fi as the laptop? Address from `ipconfig getifaddr en0`? Port 8010? macOS firewall allowed `node`? |
| `/new` shows no **Recent** list, `/visit/mueller-pankow` doesn't load | `.env.local` missing or dev server not restarted after creating it |
| Fonts look plain | The Satoshi font loads from the internet; offline it falls back to Inter |
| Port 3000 or 8010 already in use | `lsof -ti tcp:3000` shows the process; stop it, or use another port (`PORT=8011 npm run mock`) |
| The mock replay only runs once | Each visit replays once per mock run: use a new visit id or restart the mock |

---

## 8. Where things are

| Path | What |
|---|---|
| `CONTRACTS.md` | The spec every part follows |
| `dashboard/app/visit/[id]` | The main screen |
| `dashboard/app/new`, `dashboard/app/capture`, `dashboard/app/eval` | Start a visit, phone capture, eval table |
| `dashboard/components/visit/` | Screen parts: `LeftColumn`, `CenterPanel`, `RightColumn`, `ItemRow`, `TopBar` |
| `dashboard/lib/useVisit.ts` | Loads the state, follows the socket and Supabase, works out what just changed |
| `dashboard/fixtures/state.json` | The sample visit |
| `dashboard/scripts/mock-backend.mjs` | The mock backend |
| `dashboard/supabase/` | Database tables, rules, and what the backend has to write |
| `glasses-ios/` (branch `glasses`) | The iPhone app; its own README has the details |
| `backend/`, `eval/` | Still to be built |
