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

/**
 * A loud, insistent three-pulse alarm for the bedside, used when a danger message can't reach
 * the nurse station. Deliberately harsher than the station chime so it carries across a ward.
 */
export function alarmTone(): void {
  try {
    const ctx = new AudioContext();
    for (let i = 0; i < 3; i++) {
      const t = ctx.currentTime + i * 0.42;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "square";
      o.frequency.setValueAtTime(960, t);
      o.frequency.linearRampToValueAtTime(1280, t + 0.3);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.36);
    }
    window.setTimeout(() => void ctx.close(), 1600);
  } catch {
    /* audio blocked until a user gesture: the on-screen alarm and speech still show */
  }
}

// ---------- Battery and screen ----------

type BatteryManager = EventTarget & { level: number; charging: boolean };
export interface BatteryState {
  level: number | null;
  charging: boolean | null;
}

/** Battery level where the browser reports it (Chrome and Android); null fields elsewhere (iPad). */
export function useBattery(): BatteryState {
  const [state, setState] = useState<BatteryState>({ level: null, charging: null });
  useEffect(() => {
    const get = (navigator as Navigator & { getBattery?: () => Promise<BatteryManager> }).getBattery;
    if (!get) return;
    let bat: BatteryManager | null = null;
    const update = () => bat && setState({ level: Math.round(bat.level * 100) / 100, charging: bat.charging });
    void get.call(navigator).then((b) => {
      bat = b;
      update();
      b.addEventListener("levelchange", update);
      b.addEventListener("chargingchange", update);
    }).catch(() => undefined);
    return () => {
      bat?.removeEventListener("levelchange", update);
      bat?.removeEventListener("chargingchange", update);
    };
  }, []);
  return state;
}

/**
 * Keep the screen on while the bedside board is open: a patient can't wake a sleeping tablet,
 * and a sleeping tablet stops checking in. The lock drops when the tab is hidden, so it is
 * taken again whenever the board becomes visible.
 */
export function useWakeLock(enabled: boolean): void {
  useEffect(() => {
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
    if (!enabled || !wl) return;
    let lock: { release: () => Promise<void> } | null = null;
    let stopped = false;
    const take = () => {
      if (document.visibilityState !== "visible") return;
      void wl.request("screen").then((l) => {
        if (stopped) void l.release();
        else lock = l;
      }).catch(() => undefined);
    };
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", take);
      void lock?.release().catch(() => undefined);
    };
  }, [enabled]);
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
  /** Show the day, time, place and nurse when the board has been left alone. */
  orientation: boolean;
  /** Move a pointer with the head and eyes; looking at a button for a moment presses it. */
  headPointer: boolean;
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
  orientation: true,
  headPointer: false,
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

// ---------- This tablet's bed ----------
// A bedside tablet remembers which board it belongs to, so a patient who ends up on the home page
// (a stray tap, the home-screen icon, someone browsing away) gets one big button back to it.

export type BedMemory = { code: string; label: string };
const BED_KEY = "hbt:bed";

export function rememberBed(code: string, label: string): void {
  try {
    localStorage.setItem(BED_KEY, JSON.stringify({ code, label } satisfies BedMemory));
  } catch {
    /* ignore */
  }
}

export function rememberedBed(): BedMemory | null {
  try {
    const v = JSON.parse(localStorage.getItem(BED_KEY) || "null") as BedMemory | null;
    return v && typeof v.code === "string" && v.code.length === 6 ? v : null;
  } catch {
    return null;
  }
}

export function forgetBed(code?: string): void {
  try {
    if (!code || rememberedBed()?.code === code) localStorage.removeItem(BED_KEY);
  } catch {
    /* ignore */
  }
}

/** Opened from the home-screen icon (installed app) rather than a browser tab. */
export function launchedAsApp(): boolean {
  return (
    (typeof matchMedia === "function" && matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches) ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}
