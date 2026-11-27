# Devpost submission: HBT Board

Paste-ready text for the #BuildHybridAI 2026 submission form. Add your demo video link before submitting.

---

## Project name
HBT Board: Hospital Bedside Talk Board

## Tagline (short)
Two taps, and the nurse knows: private on-device AI that gives a voice to hospital patients who can't speak, in any language.

## Inspiration
Every day, patients on ventilators, after strokes or after surgery lie awake and fully aware, but unable to say *"my chest hurts"*, *"I can't breathe"* or simply *"I'm scared"*. Hospitals hand them a laminated alphabet board, or an iPad app with a fixed list of English phrases. Research on ICU communication describes these tools as *tedious, slow and limited*. Requests made at 3 a.m. are lost at shift change, patients who speak Yoruba, Arabic or Tagalog are left out, and families have no idea what their relative is trying to say.

We wanted a board that lets a weak patient say something *new* in two taps, keeps it private, and works when the ward Wi-Fi doesn't.

## What it does
- **Patient bedside board**: big picture tiles (*I need*, *I feel*, *Call*, *I want to know*), plus a **tap-the-body pain map** with a 0–10 scale. Two or three taps become a full sentence, offered in three phrasings (plain, polite, urgent), read aloud, and sent to the nurse station.
- **Instant answers**: Yes / No / Not sure / Thank you, and a one-tap **Call nurse** button, all without waiting for AI.
- **Switch scanning**: a row-by-row amber highlight, so a patient who can press only one switch or key can still use every tile.
- **Nothing waits on "Say it"**: a patient in distress may manage one tap and nothing more. Danger tiles (*Can't breathe*, *Suction*, chest pain, pain 8+/10) alert the nurse the instant they're tapped. If a patient starts a message and goes still, a big countdown appears and the message **sends itself**; any touch cancels it. The nurse station shows the half-built message live and flags a patient who **stopped halfway**, with a chime.
- **Every tile speaks the moment it's tapped**, and a **one tap sends** mode turns each tile into a whole message for patients who can manage only a single tap, with a 3-second undo. A refresh or restart never loses a half-built message: it comes back on screen.
- **Safe when the hospital internet drops**: the bedside never claims "sent" until the server has the message; it says "not delivered yet" and counts what's waiting, and everything sends itself when the connection returns. A danger message that can't get through sets off a loud alarm in the room that calls out for help until it's delivered or someone taps "Help is here".
- **A flat battery never looks like a quiet patient**: each bedside tablet checks in with its battery level every minute and keeps its screen on. A low battery is shown at the bedside and the station, and a tablet that goes silent turns its bed red at the station: "Tablet has gone quiet. Check on the patient."
- **Hold to select** for shaky hands (stray taps are ignored), and a **blink switch** (beta) that turns a long blink, seen by the tablet camera, into the scanning switch. The camera is processed on the device only.
- **Nurse station**: every bed on one screen, urgent calls first with a chime, *On my way* / *Mark done*, replies **translated and read aloud in the patient's language**, and an **AI shift-handover note**.
- **Family view**: follow the conversation and send comfort from anywhere, read aloud at the bedside.
- **16 languages**, night-ward dim mode, three text sizes, high contrast, and full offline support.

## How we built it: hybrid AI with Firebase AI Logic
All AI goes through **Firebase AI Logic** with hybrid inference, and a routing rule decides where each request runs:

| Task | Mode | Why |
|---|---|---|
| Composing sentences from taps, when both languages are supported on-device | `PREFER_ON_DEVICE` (Gemini Nano in Chrome, cloud fallback) | Private bedside words stay on the device; fast, free, works offline |
| Composing or translating for languages Nano doesn't handle (Yoruba, Hausa, Igbo, Amharic…) | `ONLY_IN_CLOUD` | Nobody is left out because of their language |
| Shift handover summary | `PREFER_IN_CLOUD` | Reads a whole shift; nobody is waiting at the bedside |
| No AI reachable at all | Offline composer | Joins only the phrases tapped, so it never invents anything |

Both paths return structured JSON (`responseSchema` in the cloud, `responseConstraint` on-device). Every message records **where its AI ran** (from `response.inferenceSource`) and **why**, shown as a badge, so the hybrid behaviour is visible to nurses and judges. The on-device model download starts on the first tap, with progress shown in the header.

**Other Firebase products:**
- **App Check** (reCAPTCHA Enterprise), **enforced** on Firebase AI Logic and Firestore, so only the genuine app can spend the Gemini quota or touch patient messages.
- **Authentication**: anonymous sign-in, because a patient who can't speak shouldn't need a password.
- **Cloud Firestore**: real-time sync between bedside, nurse station and family, with a **persistent offline cache**, so a message written with no Wi-Fi is delivered when the connection returns. Security rules let only board members read, let a user add only themselves, and make messages append-only.
- **Remote Config**: change the cloud model (with an automatic fallback model when it's overloaded), which languages run on-device, the AI prompts, the urgent pain threshold, scanning speed and ward banner, live, without a redeploy.
- **Firebase Hosting** for the installable PWA.

Stack: React 19, TypeScript, Vite, vite-plugin-pwa, Firebase JS SDK 13.

## Challenges we ran into
- **Safety first**: an AI model must never hide an emergency. Urgency comes from fixed rules (breathing, chest pain, suction, pain ≥ 8/10) as well as from the model. The prompt forbids adding symptoms the patient didn't tap, and the patient always confirms the sentence before it's sent.
- **Language coverage**: Gemini Nano supports a handful of languages, so the language-aware routing (driven by Remote Config) became the core of the design rather than an afterthought.
- **Motor impairment and distress**: big touch targets weren't enough. We added switch scanning, hold to select and a blink switch, and we removed the need to confirm in an emergency: danger tiles alert instantly, and an unfinished message sends itself after a cancellable countdown.
- **Offline**: we combined on-device AI, Firestore's persistent cache and non-blocking writes, so the bedside never waits on the network.

## Accomplishments we're proud of
- A message from 2–3 taps in about a second, on-device.
- A Yoruba-speaking patient and an English-speaking nurse can hold a conversation in both directions.
- It works with one switch, in the dark, with no Wi-Fi.

## What we learned
Hybrid AI isn't only a fallback; it's a design decision you make per task. Privacy and latency suit the bedside, while long-context summarising suits the cloud.

## What's next
- An Android build with Gemini Nano on-device through Firebase AI Logic, plus iOS with Apple Foundation Models
- Full eye-gaze pointing using the tablet camera (the blink switch is the first step)
- Clinician-reviewed tile sets for ICU, stroke and paediatric wards
- A pilot with a teaching hospital ward

## Built with
firebase-ai-logic, gemini-nano, gemini, firebase-app-check, firebase-authentication, cloud-firestore, firebase-remote-config, firebase-hosting, react, typescript, vite, pwa

## Links
- Live app: https://hbt-board-4920.web.app
- Source: https://github.com/Mestarkris/hbt-board
- Demo video: [YouTube link]

## Testing instructions for judges
1. Open the live app in **desktop Chrome**, choose **Set up a bedside board**, and pick a patient language.
2. Tap *Pain* → *Chest* → *7* → *Add*, then *Call* → *Nurse*, then **Say it**. The badge shows whether the sentence was made **on this device** or in the **cloud**.
3. Click **Open nurse station** (it opens in a new tab), press *On my way*, and type a reply. It appears and is read aloud on the bedside tab, translated.
4. Set the patient language to **Yoruba** to see the automatic cloud routing.
5. Turn off Wi-Fi and send another message. It is saved and syncs when you reconnect.
