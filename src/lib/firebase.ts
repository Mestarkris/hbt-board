import { initializeApp, type FirebaseApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { getAuth, onAuthStateChanged, signInAnonymously, type User } from "firebase/auth";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";
import { fetchAndActivate, getRemoteConfig, getValue, type RemoteConfig } from "firebase/remote-config";
import { DEFAULT_SETTINGS, type WardSettings } from "./settings";

const env = import.meta.env;

const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

/** True when a Firebase project is configured. Without one, HBT Board runs in Demo mode. */
export const firebaseEnabled = Boolean(config.apiKey && config.projectId && config.appId);

let app: FirebaseApp | null = null;
let db: Firestore | null = null;
let rc: RemoteConfig | null = null;

export function firebaseApp(): FirebaseApp {
  if (!app) throw new Error("Firebase is not configured");
  return app;
}

export function firestore(): Firestore {
  if (!db) throw new Error("Firebase is not configured");
  return db;
}

if (firebaseEnabled) {
  app = initializeApp(config);

  // App Check: every Firebase AI Logic, Firestore and Remote Config request carries a
  // token proving it came from this genuine web app, so nobody can drain the AI quota.
  if (env.VITE_APPCHECK_DEBUG === "true") {
    (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  }
  if (env.VITE_RECAPTCHA_ENTERPRISE_KEY) {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(env.VITE_RECAPTCHA_ENTERPRISE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  } else {
    console.warn("[HBT] App Check is off: set VITE_RECAPTCHA_ENTERPRISE_KEY before enforcing App Check.");
  }

  // Firestore with an on-device cache: bedside messages are written instantly even when
  // the ward Wi-Fi drops, and sync to the nurse station when it returns.
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });

  rc = getRemoteConfig(app);
  rc.settings.minimumFetchIntervalMillis = import.meta.env.DEV ? 30_000 : 10 * 60_000;
  rc.defaultConfig = toRemoteDefaults(DEFAULT_SETTINGS);
}

// ---------- Authentication ----------

let userPromise: Promise<User | null> | null = null;

/**
 * Anonymous sign-in: no account, no password, nothing to type for a patient who can't
 * speak. The anonymous uid is what Firestore security rules use to scope access to a board.
 */
export function ensureUser(): Promise<User | null> {
  if (!firebaseEnabled) return Promise.resolve(null);
  if (!userPromise) {
    const auth = getAuth(firebaseApp());
    userPromise = new Promise((resolve, reject) => {
      const stop = onAuthStateChanged(auth, async (u) => {
        stop();
        if (u) return resolve(u);
        try {
          resolve((await signInAnonymously(auth)).user);
        } catch (e) {
          reject(e);
        }
      });
    });
  }
  return userPromise;
}

// ---------- Remote Config ----------

function toRemoteDefaults(s: WardSettings): Record<string, string | number | boolean> {
  return Object.fromEntries(
    Object.entries(s).map(([k, v]) => [k, Array.isArray(v) ? v.join(",") : (v as string | number)]),
  );
}

let settings: WardSettings = { ...DEFAULT_SETTINGS };
const listeners = new Set<(s: WardSettings) => void>();

export function currentSettings(): WardSettings {
  return settings;
}

export function onSettings(fn: (s: WardSettings) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Fetch the latest ward settings from Remote Config. Safe to call offline. */
export async function refreshSettings(): Promise<WardSettings> {
  if (!rc) return settings;
  try {
    await fetchAndActivate(rc);
  } catch (e) {
    console.warn("[HBT] Remote Config fetch failed, using cached values", e);
  }
  const str = (k: keyof WardSettings) => getValue(rc!, k).asString();
  const list = (k: keyof WardSettings) =>
    str(k)
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
  settings = {
    cloud_model: str("cloud_model") || DEFAULT_SETTINGS.cloud_model,
    cloud_fallback_model: str("cloud_fallback_model") || DEFAULT_SETTINGS.cloud_fallback_model,
    ai_timeout_s: getValue(rc, "ai_timeout_s").asNumber() || DEFAULT_SETTINGS.ai_timeout_s,
    on_device_languages: list("on_device_languages"),
    enabled_languages: list("enabled_languages"),
    inference_mode: str("inference_mode") || DEFAULT_SETTINGS.inference_mode,
    compose_prompt: str("compose_prompt") || DEFAULT_SETTINGS.compose_prompt,
    handover_prompt: str("handover_prompt") || DEFAULT_SETTINGS.handover_prompt,
    urgent_pain_level: getValue(rc, "urgent_pain_level").asNumber() || DEFAULT_SETTINGS.urgent_pain_level,
    scan_interval_s: getValue(rc, "scan_interval_s").asNumber() || DEFAULT_SETTINGS.scan_interval_s,
    // auto_send_idle_s may be set to 0 on purpose (off), so only fall back when the key is missing.
    auto_send_idle_s: getValue(rc, "auto_send_idle_s").getSource() === "static" ? DEFAULT_SETTINGS.auto_send_idle_s : getValue(rc, "auto_send_idle_s").asNumber(),
    auto_send_countdown_s: getValue(rc, "auto_send_countdown_s").asNumber() || DEFAULT_SETTINGS.auto_send_countdown_s,
    one_tap_undo_s: getValue(rc, "one_tap_undo_s").asNumber() || DEFAULT_SETTINGS.one_tap_undo_s,
    hold_to_select_ms: getValue(rc, "hold_to_select_ms").asNumber() || DEFAULT_SETTINGS.hold_to_select_ms,
    blink_hold_ms: getValue(rc, "blink_hold_ms").asNumber() || DEFAULT_SETTINGS.blink_hold_ms,
    draft_stalled_s: getValue(rc, "draft_stalled_s").asNumber() || DEFAULT_SETTINGS.draft_stalled_s,
    tablet_quiet_s: getValue(rc, "tablet_quiet_s").asNumber() || DEFAULT_SETTINGS.tablet_quiet_s,
    battery_low: getValue(rc, "battery_low").asNumber() || DEFAULT_SETTINGS.battery_low,
    ward_banner: str("ward_banner"),
    orient_idle_s: getValue(rc, "orient_idle_s").asNumber() || DEFAULT_SETTINGS.orient_idle_s,
    escalate_after_s: getValue(rc, "escalate_after_s").asNumber() || DEFAULT_SETTINGS.escalate_after_s,
    voice_note_max_s: getValue(rc, "voice_note_max_s").asNumber() || DEFAULT_SETTINGS.voice_note_max_s,
  };
  listeners.forEach((fn) => fn(settings));
  return settings;
}
