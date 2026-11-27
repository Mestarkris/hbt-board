// The tap vocabulary. Each tile is a pictogram + short label. Taps are combined into a
// full sentence by the hybrid AI (or by the offline template composer as a last resort).

export type TileKind = "need" | "feel" | "person" | "ask" | "quick" | "body";

export interface Tile {
  id: string;
  kind: TileKind;
  label: string; // English label; translated by the UI language pack when available
  icon: string; // pictogram
  phrase: string; // fragment used by the offline composer
  urgent?: boolean;
}

export interface Category {
  id: TileKind;
  label: string;
  tiles: Tile[];
}

export const CATEGORIES: Category[] = [
  {
    id: "need",
    label: "I need",
    tiles: [
      { id: "water", kind: "need", label: "Water", icon: "💧", phrase: "some water" },
      { id: "toilet", kind: "need", label: "Toilet", icon: "🚻", phrase: "to use the toilet" },
      { id: "turn", kind: "need", label: "Turn me", icon: "🔄", phrase: "help turning over" },
      { id: "sit", kind: "need", label: "Sit up", icon: "🪑", phrase: "to sit up" },
      { id: "pillow", kind: "need", label: "Pillow", icon: "🛏️", phrase: "my pillow adjusted" },
      { id: "blanket", kind: "need", label: "Blanket", icon: "🧣", phrase: "a blanket" },
      { id: "suction", kind: "need", label: "Suction", icon: "🫧", phrase: "suction for my mouth or tube", urgent: true },
      { id: "glasses", kind: "need", label: "Glasses", icon: "👓", phrase: "my glasses" },
      { id: "phone", kind: "need", label: "My phone", icon: "📱", phrase: "my phone" },
      { id: "lights", kind: "need", label: "Lights off", icon: "🌙", phrase: "the lights turned off" },
      { id: "quiet", kind: "need", label: "Quiet", icon: "🤫", phrase: "some quiet" },
      { id: "medicine", kind: "need", label: "Pain relief", icon: "💊", phrase: "pain relief" },
    ],
  },
  {
    id: "feel",
    label: "I feel",
    tiles: [
      { id: "breathe", kind: "feel", label: "Can't breathe", icon: "🫁", phrase: "I can't breathe well", urgent: true },
      { id: "scared", kind: "feel", label: "Scared", icon: "😨", phrase: "scared" },
      { id: "hot", kind: "feel", label: "Too hot", icon: "🥵", phrase: "too hot" },
      { id: "cold", kind: "feel", label: "Too cold", icon: "🥶", phrase: "too cold" },
      { id: "sick", kind: "feel", label: "Sick", icon: "🤢", phrase: "like I'm going to be sick" },
      { id: "tired", kind: "feel", label: "Tired", icon: "😴", phrase: "very tired" },
      { id: "itchy", kind: "feel", label: "Itchy", icon: "🖐️", phrase: "itchy" },
      { id: "confused", kind: "feel", label: "Confused", icon: "😵‍💫", phrase: "confused" },
      { id: "lonely", kind: "feel", label: "Lonely", icon: "🫂", phrase: "lonely" },
      { id: "better", kind: "feel", label: "Better", icon: "🙂", phrase: "a bit better" },
    ],
  },
  {
    id: "person",
    label: "Call",
    tiles: [
      { id: "nurse", kind: "person", label: "Nurse", icon: "🧑‍⚕️", phrase: "the nurse" },
      { id: "doctor", kind: "person", label: "Doctor", icon: "🩺", phrase: "the doctor" },
      { id: "family", kind: "person", label: "My family", icon: "👨‍👩‍👧", phrase: "my family" },
      { id: "interpreter", kind: "person", label: "Interpreter", icon: "🗣️", phrase: "an interpreter" },
      { id: "faith", kind: "person", label: "Faith leader", icon: "🕊️", phrase: "a chaplain or faith leader" },
    ],
  },
  {
    id: "ask",
    label: "I want to know",
    tiles: [
      { id: "what", kind: "ask", label: "What's happening?", icon: "❓", phrase: "What is happening to me?" },
      { id: "time", kind: "ask", label: "What time is it?", icon: "🕒", phrase: "What time is it?" },
      { id: "where", kind: "ask", label: "Where am I?", icon: "📍", phrase: "Where am I?" },
      { id: "okay", kind: "ask", label: "Am I okay?", icon: "💬", phrase: "Am I going to be okay?" },
      { id: "home", kind: "ask", label: "When can I go home?", icon: "🏠", phrase: "When can I go home?" },
      { id: "tube", kind: "ask", label: "When does the tube come out?", icon: "⏳", phrase: "When will the tube come out?" },
    ],
  },
];

export const QUICK: Tile[] = [
  { id: "yes", kind: "quick", label: "Yes", icon: "✔", phrase: "Yes." },
  { id: "no", kind: "quick", label: "No", icon: "✖", phrase: "No." },
  { id: "notsure", kind: "quick", label: "Not sure", icon: "〰", phrase: "I'm not sure." },
  { id: "thanks", kind: "quick", label: "Thank you", icon: "♥", phrase: "Thank you." },
];

export const BODY_PARTS: { id: string; label: string; phrase: string }[] = [
  { id: "head", label: "Head", phrase: "head" },
  { id: "throat", label: "Throat", phrase: "throat" },
  { id: "chest", label: "Chest", phrase: "chest" },
  { id: "stomach", label: "Stomach", phrase: "stomach" },
  { id: "back", label: "My back", phrase: "back" },
  { id: "left-arm", label: "Left arm", phrase: "left arm" },
  { id: "right-arm", label: "Right arm", phrase: "right arm" },
  { id: "left-leg", label: "Left leg", phrase: "left leg" },
  { id: "right-leg", label: "Right leg", phrase: "right leg" },
  { id: "wound", label: "Wound / drip site", phrase: "wound or drip site" },
];

export function bodyTile(partId: string, level: number): Tile {
  const part = BODY_PARTS.find((p) => p.id === partId)!;
  return {
    id: `pain-${partId}-${level}`,
    kind: "body",
    label: `${part.label} pain ${level}/10`,
    icon: "📍",
    phrase: `pain in my ${part.phrase}, ${level} out of 10`,
    urgent: level >= 8 || (partId === "chest" && level >= 5),
  };
}

export const ALL_TILES: Tile[] = [...CATEGORIES.flatMap((c) => c.tiles), ...QUICK];
