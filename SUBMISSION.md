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
- **Yes/no questions from the nurse**: the nurse taps *Ask yes/no*, and the bedside shows the question with huge *Yes*, *No* and *Not sure* buttons. The answer comes back to the station with how long it took.
- **A safety check on the tablet**: risky combinations are marked urgent by fixed rules, even with no internet (chest pain with feeling sick or scared, confusion with head pain, asking for pain relief at 7/10 or more). The AI can make a message more urgent but never less.
- **"How was this written?"**: tap any message's badge to see whether its AI ran on the device or in the cloud, which model, how long it took, and whether names were hidden before a cloud translation. Names are swapped for placeholders before text leaves the device and put back afterwards.
- **Letter board** with word prediction that learns the patient's own words, for things no tile covers.
- **Personal tiles**: family or nurses add tiles like *Call Mum*, with a picture or photo. The station suggests a new tile when the patient builds the same message three or more times.
- **Orientation screen**: after two untouched minutes the bedside shows the day, time, place and today's nurse, which helps patients with ICU confusion. One tap or *Talk now* brings the board back.
- **Head pointer** (beta): move your head to move an on-screen pointer, and rest it on a button for 1.2 seconds to press it. For patients who can't use their hands. Camera frames stay on the device.
- **Escalation**: an urgent call nobody has answered after two minutes puts a red banner on every nurse station, and a station set as the charge nurse's sounds an alarm until someone answers.
- **Pain chart and response times**: a small chart per body part shows whether pain is rising or falling (and feeds the handover note), and a report shows typical answer times per bed.
- **Export to FHIR R4**: download messages and pain scores (LOINC 72514-3) in the format hospital record systems import.
- **Family view**: follow the conversation and send comfort from anywhere, as text or a **20-second voice note** that plays at the bedside. Family scan a **QR code** on a printable **bed card** to join.
- **16 languages**, night-ward dim mode, three text sizes, high contrast, and full offline support.

## How we built it: hybrid AI with Firebase AI Logic
Built with **Claude Code** as the coding agent, with **Firebase Agent Skills** installed (we used them to audit the Firestore security rules). All AI goes through **Firebase AI Logic** with hybrid inference, and a routing rule decides where each request runs:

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
- **Cloud Firestore**: real-time sync between bedside, nurse station and family, with a **persistent offline cache**, so a message written with no Wi-Fi is delivered when the connection returns. Security rules let only board members read, let a user add only themselves, make messages append-only (only their status and first-response time may change, once), and accept only the fields the app writes, with type and size limits. We audited them with the security-rules checklist from Firebase's agent skills and tested 19 allowed and forbidden writes against the live database.
- **Remote Config**: change the cloud model (with an automatic fallback model when it's overloaded), which languages run on-device, the AI prompts, the urgent pain threshold, scanning speed, the escalation and orientation timers, the voice-note length and the ward banner, live, without a redeploy.
- **Firebase Hosting** for the installable PWA.

Stack: React 19, TypeScript, Vite, vite-plugin-pwa, Firebase JS SDK 13.

## Challenges we ran into
- **Safety first**: an AI model must never hide an emergency. Urgency comes from fixed rules (breathing, chest pain, suction, pain ≥ 8/10) as well as from the model. The prompt forbids adding symptoms the patient didn't tap, and the patient always confirms the sentence before it's sent. A second set of rules on the tablet catches dangerous combinations of symptoms, and the AI is only allowed to raise urgency, never lower it.
- **Language coverage**: Gemini Nano supports a handful of languages, so the language-aware routing (driven by Remote Config) became the core of the design rather than an afterthought.
- **Motor impairment and distress**: big touch targets weren't enough. We added switch scanning, hold to select and a blink switch, and we removed the need to confirm in an emergency: danger tiles alert instantly, and an unfinished message sends itself after a cancellable countdown.
- **Eye gaze**: a tablet's front camera can't follow the eyes accurately enough to pick a tile, so we built a head pointer with dwell, a proven method in assistive communication, rather than ship something unreliable.
- **Offline**: we combined on-device AI, Firestore's persistent cache and non-blocking writes, so the bedside never waits on the network.

## Accomplishments we're proud of
- A message from 2–3 taps in about a second, on-device.
- A Yoruba-speaking patient and an English-speaking nurse can hold a conversation in both directions.
- It works with one switch, in the dark, with no Wi-Fi.

## What we learned
Hybrid AI isn't only a fallback; it's a design decision you make per task. Privacy and latency suit the bedside, while long-context summarising suits the cloud.

## What's next
- An Android build with Gemini Nano on-device through Firebase AI Logic, plus iOS with Apple Foundation Models
- True eye-gaze pointing when the hardware allows it (the blink switch and head pointer are the first steps)
- A live FHIR connection to hospital record systems (today it's a file export)
- Clinician-reviewed tile sets for ICU, stroke and paediatric wards
- A pilot with a teaching hospital ward

## Built with
firebase-ai-logic, gemini-nano, gemini, firebase-app-check, firebase-authentication, cloud-firestore, firebase-remote-config, firebase-hosting, react, typescript, vite, pwa, claude-code, firebase-agent-skills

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
6. At the nurse station, type *Are you cold?* in the reply box and press **Ask yes/no**. The bedside shows big Yes / No buttons; tap one and the answer appears at the station.
7. Tap a message's **On this device** / **Cloud AI** badge to see where its AI ran and how long it took.
8. On the bedside, open the **Spell** tab to use the letter board, or press **Display** to turn on the head pointer.
