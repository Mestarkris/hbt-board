import { useEffect, useState } from "react";

// ---------- Speech: read sentences aloud at the bedside ----------

export function canSpeak(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function speak(text: string, langCode: string, rate = 0.92): void {
  if (!canSpeak() || !text) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = langCode;
  u.rate = rate;
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(langCode.toLowerCase()));
  if (voice) u.voice = voice;
  window.speechSynthesis.speak(u);
}

/** A short two-tone chime for the nurse station when an urgent message lands. */
export function chime(): void {
  try {
    const ctx = new AudioContext();
    [880, 660].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.22);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.22 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.22 + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.22);
      o.stop(ctx.currentTime + i * 0.22 + 0.22);
    });
  } catch {
    /* audio blocked until a user gesture: the visual alert still shows */
  }
}

// ---------- Per-device preferences (this tablet only) ----------

export interface Prefs {
  textSize: "regular" | "large" | "huge";
  night: boolean;
  scanning: boolean;
  speakAloud: boolean;
  highContrast: boolean;
  /** Send a started message by itself when the patient stops touching the screen. */
  autoSend: boolean;
  /** Each tile is a whole message: one tap speaks it and sends it after a short undo window. */
  oneTapSend: boolean;
  /** Tiles need a steady 1-second press, so tremor and accidental taps are ignored. */
  holdToSelect: boolean;
  /** Use a long blink, seen by the tablet camera, as the scanning switch. */
  blinkSwitch: boolean;
}

const DEFAULT_PREFS: Prefs = {
  textSize: "large",
  night: false,
  scanning: false,
  speakAloud: true,
  highContrast: false,
  autoSend: true,
  oneTapSend: false,
  holdToSelect: false,
  blinkSwitch: false,
};

function loadPrefs(): Prefs {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem("hbt:prefs") || "{}") };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function usePrefs(): [Prefs, (p: Partial<Prefs>) => void] {
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  useEffect(() => {
    try {
      localStorage.setItem("hbt:prefs", JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
    const root = document.documentElement;
    root.dataset.textSize = prefs.textSize;
    root.dataset.theme = prefs.night ? "night" : "day";
    root.dataset.contrast = prefs.highContrast ? "high" : "normal";
  }, [prefs]);
  return [prefs, (p) => setPrefs((old) => ({ ...old, ...p }))];
}

// ---------- Connectivity ----------

export function useOnline(): boolean {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

// ---------- Hash router ----------

export function useRoute(): string[] {
  const parse = () => location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const [r, setR] = useState(parse);
  useEffect(() => {
    const on = () => setR(parse());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return r;
}

export function go(path: string): void {
  location.hash = path.startsWith("/") ? path : `/${path}`;
}
