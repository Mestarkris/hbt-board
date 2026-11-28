# HBT Board — Hospital Bedside Talk Board

**Two taps, and the nurse knows.**

HBT Board is a web app (installable PWA) for hospital patients who can't speak: on a ventilator, after a stroke or surgery, or too weak to talk. They tap two or three picture tiles, and **Firebase AI Logic** turns those taps into a clear sentence. The sentence is read aloud at the bedside and lands on the nurse station in the care team's language. The AI runs **on the device with Gemini Nano** whenever it can, and moves to the cloud automatically when it can't.

**Try it live:** https://hbt-board-4920.web.app (open it in desktop Chrome for on-device Gemini Nano).

Built for **#BuildHybridAI 2026**.

---

## The problem

Existing ICU communication apps (VidaTalk, SmallTalk ICU, ICU Communication App, Proloquo2Go adapted for ICU and others) prove the need, but research describes communication boards as *"tedious, slow, and limited"*. Most of these apps:

- use fixed phrase lists, with no way to say something new,
- run only on iPads,
- support English only,
- keep nothing for the next shift, so a request made at 3 a.m. is lost at handover,
- give family no way to follow along.

## What HBT Board does differently

| Gap in existing tools | HBT Board |
|---|---|
| Fixed phrases, slow typing | **2–3 taps → a full sentence**, with three phrasings to choose from (plain, polite, urgent) |
| No way to say *where* or *how much* it hurts | **Tap-the-body pain map** with a 0–10 scale. Chest pain or 8+/10 is flagged urgent automatically |
| iPad only | **Any browser**: tablet, cheap Android phone, laptop. Installs like an app (PWA) |
| English only | **16 languages**. Common ones run on-device; Yoruba, Hausa, Igbo, Amharic and others route to the cloud |
| Patient can't press small buttons | **Switch scanning**: row-by-row highlight for patients who can press only one switch or key. **Hold to select** ignores tremor and stray taps. A **blink switch** turns a long blink, seen by the tablet camera, into the switch |
| Patient too distressed to finish | **Danger tiles alert the nurse the moment they're tapped**. A started message **sends itself** after a cancellable countdown, and the nurse station shows the half-built message live, flagging a patient who **stopped halfway** |
| Lost at shift change | **Shared care log** in Firestore plus an **AI shift-handover note** |
| Nurse can't answer in the patient's language | Nurse replies are **translated and read aloud** at the bedside |
| Family left out | **Family view**: follow messages and send words of comfort from anywhere |
| Needs Wi-Fi | **Offline-first**: on-device AI and Firestore's local cache; messages sync when the connection returns |
| Harsh at night | **Night ward** dim theme, large and huge text, high contrast, hyper-legible type |
| Staff can't ask the patient anything | **Nurse asks, patient answers**: a yes/no question from the station appears at the bedside with three huge Yes / No / Not sure buttons, and the answer comes back translated |
| You can't see where the AI ran | **"How was this written?"**: every message opens to say whether it was written on the device or in the cloud, which model, how long it took, and whether names were hidden from the cloud first |
| Pain scores lost in a chat log | **Pain chart** per body part at the station, rising or falling, also fed into the handover note |
| Same phrases for everyone | **Personal tiles** ("Call Mum", a photo of the dog) added by family or staff, and suggestions for tap combinations the patient uses again and again |
| Waking up confused | **Orientation screen**: after two quiet minutes the board shows the day, time, place and today's nurse |
| Text from home feels distant | **Family voice notes**, played at the bedside in a familiar voice |
| Urgent calls slip through | **Escalation**: an urgent call unanswered for 2 minutes goes to the top of every station and rings at the charge nurse's. **Response times** per bed and shift |
| Patients who can spell are stuck with pictures | **Letter board** with word prediction on the tablet that learns the patient's own words |
| Can't use hands at all | **Head pointer (beta)**: move the head to move a pointer; resting it on a button presses it |
| Notes stuck in the app | **Export to FHIR R4**: messages as Communications, pain scores as LOINC 72514-3 Observations, ready for the hospital record. Plus a **printable bed card** with QR codes for family and staff |

## How each Firebase product is used

| Product | What it does in HBT Board |
|---|---|
| **Firebase AI Logic (hybrid)** | All AI: composing sentences from taps, translating replies, writing handover notes. Uses `InferenceMode.PREFER_ON_DEVICE` (Gemini Nano in Chrome) with automatic cloud fallback, `ONLY_IN_CLOUD` for languages Nano doesn't handle, and `PREFER_IN_CLOUD` for whole-shift handover summaries. Structured JSON output on both paths (`responseSchema` in the cloud, `responseConstraint` on-device). |
| **App Check** | reCAPTCHA Enterprise attestation on every AI Logic, Firestore and Remote Config call, so nobody can drain the AI quota from outside the app. |
| **Authentication** | Anonymous sign-in: no account or password for a patient who can't speak. The anonymous uid is what security rules use to scope each board. |
| **Cloud Firestore** | Boards and messages, synced in real time between bedside, nurse station and family. Persistent local cache keeps the bedside working offline. Security rules: only members of a board can read it; you can add only yourself; messages can't be deleted, and the only things that may change on one are its status and the time it was first answered, set once. Every board and message may carry only the fields the app writes, each with a type and size limit, checked on updates as well as on creation. The rules were audited with Firebase's own security-rules checklist and tested with 19 allowed and forbidden writes against the live database. |
| **Remote Config** | Ward settings changed live without a redeploy: cloud model name, which languages run on-device, inference mode, the AI prompts, urgent pain threshold, switch-scanning speed, auto-send and hold timings, blink length, how long before an urgent call escalates, how long before the orientation screen appears, the longest voice note, and ward banner. |
| **Hosting** | Serves the PWA. |

### The hybrid routing rule (`src/lib/ai.ts → routeFor`)

```
compose / reply:
  both languages in Remote Config "on_device_languages"?  → PREFER_ON_DEVICE (Gemini Nano, cloud backup)
  otherwise                                               → ONLY_IN_CLOUD    ("Yoruba isn't supported on-device yet")
handover note:                                            → PREFER_IN_CLOUD  (long context, nobody waiting)
no AI reachable at all:                                   → offline composer that only joins the tapped phrases
```

Every message records **where its AI ran** (`on_device`, `in_cloud`, `offline`, taken from `response.inferenceSource`) and **why**, and shows a badge on screen. The hybrid behaviour is visible, not hidden.

### Architecture

```
 Bedside tablet (patient)            Nurse station                 Family (anywhere)
 ┌─────────────────────┐           ┌──────────────────┐          ┌─────────────────┐
 │ tiles · pain map    │           │ all beds, urgent │          │ follow + send   │
 │ switch scanning     │           │ first, chime     │          │ text + voice    │
 │        │            │           │ reply · handover │          └────────┬────────┘
 │  Firebase AI Logic  │           └────────┬─────────┘                   │
 │  ├─ Gemini Nano ◄── on-device, private   │                              │
 │  └─ Gemini cloud ◄─ rare languages / fallback                           │
 └────────┬────────────┘                    │                              │
          └──────── Firestore (offline cache, real-time) ◄─────────────────┘
               App Check on every call · Anonymous Auth · Remote Config
```

---

## Run it

### Demo mode (no Firebase needed)

```bash
npm install
npm run dev
```

With no Firebase config, HBT Board runs in **Demo mode**: data stays in this browser and syncs between tabs, and sentences use the offline composer. Open the bedside board in one tab and the nurse station in another to see live sync.

### Full mode with Firebase

1. **Create a Firebase project** at console.firebase.google.com and add a **Web app**.
2. **Firebase AI Logic**: open *AI Logic* in the console, click *Get started* and choose the **Gemini Developer API**.
3. **Authentication**: under *Sign-in method*, enable **Anonymous**.
4. **Firestore**: create a database in production mode.
5. **App Check**: register the web app with **reCAPTCHA Enterprise** and copy the site key. Turn on *Enforce* for Firebase AI Logic once it works. For local development, set `VITE_APPCHECK_DEBUG=true` and register the debug token printed in the console.
6. **Config**: copy `.env.example` to `.env.local` and fill in the values.
7. **Deploy rules, Remote Config and hosting:**

   ```bash
   npm i -g firebase-tools
   firebase login
   cp .firebaserc.example .firebaserc   # then set your project id
   npm run build
   firebase deploy --only firestore:rules,remoteconfig,hosting
   ```

### Getting Gemini Nano on-device

On-device inference needs **desktop Chrome** with the built-in Prompt API available; see the Firebase guide [Build hybrid experiences in web apps](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started). HBT Board starts the model download on the first tap (Chrome requires a user gesture) and shows the progress in the header. On phones and other browsers it falls back to cloud Gemini automatically, so the app always works.

## Accessibility

- Atkinson Hyperlegible Next, designed by the Braille Institute for low-vision readers
- Tiles at least 7rem tall; three text sizes; high-contrast and night themes
- Full keyboard use and visible focus; row-column switch scanning (space or enter selects, escape steps back)
- Hold to select: a tile counts only after a steady 1-second press, with a filling bar, so tremor and stray taps are ignored
- Blink switch (beta): MediaPipe Face Landmarker watches the front camera on the device only; both eyes closed for ~0.6 s presses the scanning switch. No video is stored or sent
- Nothing depends on pressing "Say it": danger tiles (can't breathe, suction, chest pain, pain 8+/10) alert the nurse instantly, and a started message sends itself after 12 s of stillness and a 6 s countdown that any touch cancels. All timings are in Remote Config
- Every tile is spoken the moment it's tapped, so anyone in the room hears it at once; full sentences and replies are read aloud too
- One tap sends: for a patient who can manage only a single tap, each tile is a whole message, spoken and sent after a 3-second window in which any touch undoes it
- Nothing is lost on a refresh: a half-built message, or a one-tap message still counting down, is kept on the tablet and comes back after a refresh or restart (for 30 minutes), and the nurse station's "is writing" note always matches the screen
- Honest when the internet is down: the bedside only says "sent" once the server has the message. Otherwise it says "Saved, but not delivered yet", shows how many messages are waiting, and they send by themselves when the connection returns. A danger message that can't get through sets off a loud alarm in the room that calls out for help every 10 seconds until it's delivered or someone taps "Help is here"
- Never silently dead: the bedside checks in with the station every minute with its battery level and keeps its screen on. Below 20% (not charging) it asks to be plugged in, and the station shows the battery. If a tablet stops checking in for 3 minutes (flat battery, crash, knocked off the bed), its bed turns red at the station with a chime: "Tablet has gone quiet. Check on the patient." Thresholds are in Remote Config
- Answers without building a sentence: when a nurse asks a yes/no question, the bedside shows it with three huge buttons (Yes, No, Not sure)
- Letter board for patients who can spell: big letter rows with word prediction that learns the patient's own words (kept on the tablet only)
- Head pointer (beta): for patients who can't use their hands. Moving the head moves a pointer, and resting it on a button for 1.2 s presses it. It uses the same on-device face tracking as the blink switch, and is a deliberate choice over webcam eye tracking, which isn't accurate enough to pick a tile
- Orientation screen: after two minutes with no touch and nothing in progress, the board shows the day, time, place and today's nurse in big type, to help with ICU confusion. Any tap, key, switch press or the "Talk now" button brings the board back, and switch scanning pauses while it shows so nothing is pressed by accident
- Easy to get back to: the tablet remembers its bed. The home page offers "Back to the board", an installed app opens straight to the board, and leaving takes two deliberate steps in the staff settings, so a patient can't lose the board by accident
- `prefers-reduced-motion` respected

## Safety and privacy

- HBT Board is a communication aid, **not a medical device**. It doesn't diagnose, and the AI is instructed never to add symptoms the patient didn't tap.
- Urgency is flagged by a safety check on the tablet (breathing, chest pain, suction, high pain scores, and risky combinations such as confusion with head pain) before any AI runs, with or without internet. The AI can add urgency but never remove it, so a model mistake can't hide an emergency.
- Before a nurse's or family member's message goes to the cloud for translation, the patient's and sender's names are swapped for placeholders and put back afterwards.
- No full names or hospital numbers are needed. Board codes are random and unguessable.
- Bedside sentences stay on the device when Gemini Nano is available.
- Camera frames for the blink switch and head pointer are processed on the tablet and never stored or sent.
- Family voice notes are short (20 s by default), stored with the board's messages, and readable only by that board's members.
- The FHIR export is a file the care team downloads on purpose; nothing is sent to a hospital system automatically.

## Project structure

```
src/lib/ai.ts               hybrid routing + all Firebase AI Logic calls
src/lib/firebase.ts         App Check, Anonymous Auth, Firestore cache, Remote Config
src/lib/store.ts            Firestore data layer (and Demo-mode local store)
src/lib/vocabulary.ts       tiles, body parts, pain → urgency rules
src/lib/safety.ts           on-tablet safety check for risky symptom combinations
src/lib/access.ts           switch scanning, hold to select, blink switch, head pointer
src/lib/fhir.ts             FHIR R4 export
src/lib/device.ts           tablet prefs, battery check-in, remembered bed
src/screens/Bedside.tsx     patient board, sentence strip, questions, orientation screen
src/screens/Station.tsx     nurse station, replies, escalation, shift handover
src/screens/FamilyView.tsx  family follow-along, voice notes
src/components/             letter board, pain chart, tile editor, voice notes, QR codes, response times
src/characters/             2D cast: Amara (patient), Nurse Sam, Mama Ngozi
firestore.rules             security rules
remoteconfig.template.json  live ward settings
```

## License

MIT. See [LICENSE](LICENSE).
