import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  Schema,
  type GenerativeModel,
} from "firebase/ai";
import { composeOffline } from "./compose-offline";
import { currentSettings, firebaseApp, firebaseEnabled } from "./firebase";
import { lang } from "./languages";
import { safetyCheck } from "./safety";
import type { AIInfo } from "./store";
import type { Tile } from "./vocabulary";

/** Where a piece of AI work actually ran. Shown to staff as a small badge on every message. */
export type AISource = "on_device" | "in_cloud" | "offline";

export interface Route {
  /** What we asked Firebase AI Logic to do. */
  mode: InferenceMode;
  /** One-line, human-readable reason, shown in the UI and the demo. */
  reason: string;
}

export interface Phrasing {
  patient: string; // in the patient's language
  staff: string; // in the staff language
}

export interface ComposeResult {
  options: Phrasing[];
  urgent: boolean;
  /** Set when the tablet's own safety check (not the AI) marked it urgent. */
  urgentWhy?: string;
  source: AISource;
  route: Route;
  ai?: AIInfo;
}

// ---------- Routing: the heart of the hybrid design ----------

/**
 * Decide where a request should run.
 * - Private bedside sentences stay on-device whenever the on-device model supports
 *   both languages: fast, free, works with no Wi-Fi, and nothing leaves the bedside.
 * - Languages the on-device model doesn't handle well (Remote Config decides which)
 *   go to the cloud, so a Yoruba or Amharic speaker is never left out.
 * - Whole-shift handover summaries prefer the cloud: long context, nobody is waiting at
 *   the bedside, and quality matters more than latency.
 */
export function routeFor(task: "compose" | "reply" | "handover", langs: string[]): Route {
  const s = currentSettings();
  if (task === "handover") {
    return { mode: InferenceMode.PREFER_IN_CLOUD, reason: "Handover reads a whole shift, so it prefers the larger cloud model" };
  }
  const unsupported = langs.filter((l) => !s.on_device_languages.includes(l));
  if (unsupported.length) {
    const names = unsupported.map((l) => lang(l).name).join(" and ");
    return { mode: InferenceMode.ONLY_IN_CLOUD, reason: `${names} isn't supported on-device yet, so this runs in the cloud` };
  }
  const mode = (Object.values(InferenceMode) as string[]).includes(s.inference_mode)
    ? (s.inference_mode as InferenceMode)
    : InferenceMode.PREFER_ON_DEVICE;
  return { mode, reason: "Runs privately on this device when available, with cloud as backup" };
}

// ---------- Models ----------

const composeSchema = Schema.object({
  properties: {
    options: Schema.array({
      items: Schema.object({
        properties: { patient: Schema.string(), staff: Schema.string() },
      }),
    }),
    urgent: Schema.boolean(),
  },
});

// The same contract as a plain JSON Schema, for Chrome's on-device responseConstraint.
const composeJsonSchema = {
  type: "object",
  properties: {
    options: {
      type: "array",
      minItems: 1,
      maxItems: 3,
      items: {
        type: "object",
        properties: { patient: { type: "string" }, staff: { type: "string" } },
        required: ["patient", "staff"],
      },
    },
    urgent: { type: "boolean" },
  },
  required: ["options", "urgent"],
};

const cache = new Map<string, GenerativeModel>();

function model(route: Route, langs: string[], json: boolean, cloudModel?: string): GenerativeModel {
  const s = currentSettings();
  const cloud = cloudModel || s.cloud_model;
  const key = [route.mode, cloud, json, ...langs].join("|");
  const hit = cache.get(key);
  if (hit) return hit;
  const ai = getAI(firebaseApp(), { backend: new GoogleAIBackend() });
  const onDeviceLangs = langs.filter((l) => s.on_device_languages.includes(l));
  const m = getGenerativeModel(ai, {
    mode: route.mode,
    inCloudParams: {
      model: cloud,
      generationConfig: json
        ? { responseMimeType: "application/json", responseSchema: composeSchema, temperature: 0.4 }
        : { temperature: 0.3 },
    },
    onDeviceParams: {
      createOptions: {
        expectedInputs: [{ type: "text", languages: ["en", ...onDeviceLangs] }],
        expectedOutputs: [{ type: "text", languages: onDeviceLangs.length ? onDeviceLangs : ["en"] }],
      },
      promptOptions: json ? { responseConstraint: composeJsonSchema } : undefined,
    },
  });
  cache.set(key, m);
  return m;
}

/**
 * Start downloading the on-device model after a user gesture (Chrome requires one).
 * Progress is reported 0–1. Resolves immediately when there's nothing to download.
 */
export async function warmOnDevice(onProgress?: (p: number) => void): Promise<boolean> {
  if (!firebaseEnabled) return false;
  try {
    const m = model(routeFor("compose", ["en"]), ["en"], true);
    await m.initializeDeviceModel?.(onProgress);
    return true;
  } catch {
    return false;
  }
}

/** Is Chrome's built-in model present in this browser at all? Used for the status badge. */
export function hasBuiltInModel(): boolean {
  return typeof (globalThis as { LanguageModel?: unknown }).LanguageModel !== "undefined";
}

/**
 * Run a prompt through the hybrid model. If the cloud model is overloaded or slow, retry
 * once on the lighter fallback model (both set in Remote Config) so the bedside never stalls.
 */
async function generate(route: Route, langs: string[], json: boolean, prompt: string) {
  const s = currentSettings();
  const withTimeout = <T,>(p: Promise<T>, ms: number) =>
    Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("AI timed out")), ms))]);
  const t0 = performance.now();
  const done = (res: Awaited<ReturnType<GenerativeModel["generateContent"]>>, cloudModel: string) => {
    const src = sourceOf(res.response.inferenceSource, route);
    const info: AIInfo = { ms: Math.round(performance.now() - t0), model: src === "on_device" ? "Gemini Nano, built into Chrome" : cloudModel };
    return Object.assign(res, { info });
  };
  try {
    return done(await withTimeout(model(route, langs, json).generateContent(prompt), s.ai_timeout_s * 1000), s.cloud_model);
  } catch (e) {
    const fallback = s.cloud_fallback_model;
    if (!fallback || fallback === s.cloud_model) throw e;
    console.warn(`[HBT] ${s.cloud_model} failed, retrying on ${fallback}`, e);
    return done(await withTimeout(model(route, langs, json, fallback).generateContent(prompt), s.ai_timeout_s * 1000), fallback);
  }
}

// ---------- Tasks ----------

export async function composeFromTaps(
  taps: Tile[],
  patientLang: string,
  staffLang: string,
): Promise<ComposeResult> {
  const langs = unique([patientLang, staffLang]);
  const route = routeFor("compose", langs);
  // The tablet's own safety check runs first and always counts, with or without AI.
  const safety = safetyCheck(taps);
  const urgentByRule = safety.urgent;
  const offline = (why?: string): ComposeResult => {
    const opts = composeOffline(taps);
    return {
      options: opts.map((o) => ({ patient: o, staff: o })),
      urgent: urgentByRule,
      urgentWhy: safety.why,
      source: "offline",
      route: { ...route, reason: why ?? (firebaseEnabled ? "No AI reachable right now, so the taps were joined without AI" : "Demo mode: Firebase isn't connected, so the taps were joined without AI") },
    };
  };
  if (!firebaseEnabled) return offline();
  // With no internet only an on-device model can help, so don't keep the patient waiting on
  // a cloud call that can't succeed.
  if (!navigator.onLine && (route.mode === InferenceMode.ONLY_IN_CLOUD || !hasBuiltInModel())) {
    return offline("No internet, so the taps were joined without AI");
  }

  const s = currentSettings();
  const prompt = [
    s.compose_prompt,
    `Patient language: ${lang(patientLang).name}. Staff language: ${lang(staffLang).name}.`,
    `For each phrasing give "patient" in ${lang(patientLang).name} and "staff" in ${lang(staffLang).name}.`,
    `Set "urgent" to true only for breathing trouble, chest pain, suction, or pain ${s.urgent_pain_level}/10 or higher.`,
    "Taps, in the order the patient pressed them:",
    ...taps.map((t, i) => `${i + 1}. ${t.label}${t.kind === "body" ? "" : ` (${t.phrase})`}`),
    "Reply with JSON only.",
  ].join("\n");

  try {
    const res = await generate(route, langs, true, prompt);
    const parsed = parseCompose(res.response.text());
    if (!parsed.options.length) return offline();
    return {
      options: parsed.options.slice(0, 3),
      urgent: parsed.urgent || urgentByRule,
      urgentWhy: safety.why,
      source: sourceOf(res.response.inferenceSource, route),
      route,
      ai: res.info,
    };
  } catch (e) {
    console.warn("[HBT] compose failed, using offline composer", e);
    return offline();
  }
}

/** Translate a nurse's or family member's reply into the patient's language. */
export async function translateReply(
  text: string,
  fromLang: string,
  toLang: string,
  /** Names to keep out of the cloud: swapped for a placeholder, then put back. */
  names: string[] = [],
): Promise<{ text: string; source: AISource; route: Route; ai?: AIInfo }> {
  const route = routeFor("reply", unique([fromLang, toLang]));
  if (fromLang === toLang || !firebaseEnabled) {
    return { text, source: "offline", route: { ...route, reason: fromLang === toLang ? "Same language, no translation needed" : "Demo mode: shown as typed" } };
  }
  const cloud = route.mode === InferenceMode.ONLY_IN_CLOUD || route.mode === InferenceMode.PREFER_IN_CLOUD;
  const { masked, restore, hidden } = cloud ? redact(text, names) : { masked: text, restore: (x: string) => x, hidden: false };
  const prompt = [
    `Translate this message from a hospital nurse or family member into ${lang(toLang).name}.`,
    "Keep it warm, simple and short, as if read aloud to a tired patient. Reply with the translation only: plain text, no emoji, no markdown.",
    hidden ? "Copy placeholders such as [P1] exactly as they are." : "",
    "",
    masked,
  ].join("\n");
  try {
    const res = await generate(route, unique([fromLang, toLang]), false, prompt);
    const source = sourceOf(res.response.inferenceSource, route);
    return {
      text: restore(plain(res.response.text())) || text,
      source,
      route,
      ai: { ...res.info, redacted: hidden && source === "in_cloud" },
    };
  } catch (e) {
    console.warn("[HBT] translate failed", e);
    return { text, source: "offline", route: { ...route, reason: "Translation unavailable offline, shown as typed" } };
  }
}

export interface LogLine {
  at: Date;
  from: string;
  text: string;
  urgent?: boolean;
  status?: string;
}

/** Shift handover note from the bedside log. Prefers the cloud model. */
export async function handoverSummary(lines: LogLine[], staffLang: string): Promise<{ text: string; source: AISource }> {
  if (!lines.length) return { text: "No messages this shift.", source: "offline" };
  const fallback = () =>
    lines
      .slice(-12)
      .map((l) => `• ${time(l.at)} ${l.from}: ${l.text}${l.urgent ? " (urgent)" : ""}${l.status ? ` [${l.status}]` : ""}`)
      .join("\n");
  if (!firebaseEnabled) return { text: fallback(), source: "offline" };
  const route = routeFor("handover", [staffLang]);
  const prompt = [
    currentSettings().handover_prompt,
    `Write in ${lang(staffLang).name}. Plain text only: start each point with "• ", no markdown, no asterisks.`,
    "Log:",
    ...lines.map((l) => `${time(l.at)} | ${l.from} | ${l.text}${l.urgent ? " | URGENT" : ""}${l.status ? ` | ${l.status}` : ""}`),
  ].join("\n");
  try {
    const res = await generate(route, [staffLang], false, prompt);
    return { text: plain(res.response.text()) || fallback(), source: sourceOf(res.response.inferenceSource, route) };
  } catch (e) {
    console.warn("[HBT] handover failed", e);
    return { text: fallback(), source: "offline" };
  }
}

// ---------- helpers ----------

/** Swap names for [P1], [P2]… so they never leave the device; restore() puts them back. */
export function redact(text: string, names: string[]): { masked: string; restore: (s: string) => string; hidden: boolean } {
  const list = [...new Set(names.map((n) => n.trim()).filter((n) => n.length >= 2))];
  let masked = text;
  const used: [string, string][] = [];
  list.forEach((n, i) => {
    const re = new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi");
    if (re.test(masked)) {
      const tag = `[P${i + 1}]`;
      masked = masked.replace(re, tag);
      used.push([tag, n]);
    }
  });
  return {
    masked,
    hidden: used.length > 0,
    restore: (s) => used.reduce((acc, [tag, n]) => acc.split(tag).join(n), s),
  };
}

/** Model text is read aloud and shown as-is, so strip markdown marks and stray emoji. */
export function plain(raw: string): string {
  return raw
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/^\s*[*-]\s+/gm, "• ")
    .replace(/^#+\s*/gm, "")
    .replace(/\p{Extended_Pictographic}\uFE0F?\s?/gu, "")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

function sourceOf(src: string | undefined, route: Route): AISource {
  if (src === "in_cloud" || src === "on_device") return src;
  return route.mode === InferenceMode.ONLY_IN_CLOUD || route.mode === InferenceMode.PREFER_IN_CLOUD ? "in_cloud" : "on_device";
}

export function parseCompose(raw: string): { options: Phrasing[]; urgent: boolean } {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "");
  try {
    const j = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    const options = Array.isArray(j.options)
      ? j.options
          .filter((o: unknown): o is Phrasing => !!o && typeof (o as Phrasing).patient === "string")
          .map((o: Phrasing) => ({ patient: plain(o.patient), staff: plain(o.staff || o.patient) }))
          .filter((o: Phrasing) => o.patient)
      : [];
    return { options, urgent: Boolean(j.urgent) };
  } catch {
    return { options: [], urgent: false };
  }
}

function unique(xs: string[]): string[] {
  return [...new Set(xs)];
}

function time(d: Date): string {
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
