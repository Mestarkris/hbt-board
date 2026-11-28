// Every value here can be changed live from Firebase Remote Config without shipping a
// new build. These defaults are what the app uses offline or before the first fetch.
// remoteconfig.template.json at the repo root mirrors these keys for `firebase deploy`.

export interface WardSettings {
  cloud_model: string;
  /** Lighter cloud model tried once when cloud_model is overloaded or times out. */
  cloud_fallback_model: string;
  /** Seconds to wait for one AI answer before falling back. */
  ai_timeout_s: number;
  /** Languages the on-device model is trusted with. Everything else is routed to the cloud. */
  on_device_languages: string[];
  /** Languages offered in the language picker. */
  enabled_languages: string[];
  /** prefer_on_device | only_on_device | prefer_in_cloud | only_in_cloud */
  inference_mode: string;
  compose_prompt: string;
  handover_prompt: string;
  /** Pain level at or above which a message is flagged urgent. */
  urgent_pain_level: number;
  /** Seconds between highlight steps in switch-scanning mode. */
  scan_interval_s: number;
  /** Seconds of no touch, with a message started, before the auto-send countdown appears. 0 turns it off. */
  auto_send_idle_s: number;
  /** Length of the "Sending in…" countdown the patient can cancel with any tap. */
  auto_send_countdown_s: number;
  /** One-tap mode: seconds to undo before a single tile is sent. */
  one_tap_undo_s: number;
  /** How long a finger must rest on a tile when "Hold to select" is on. */
  hold_to_select_ms: number;
  /** How long both eyes must stay closed to count as a deliberate blink. */
  blink_hold_ms: number;
  /** Seconds before the nurse station marks a half-built message as stalled. */
  draft_stalled_s: number;
  /** Seconds without a check-in before the station says a bedside tablet has gone quiet. */
  tablet_quiet_s: number;
  /** Battery fraction (0-1) at or below which a tablet that isn't charging asks to be plugged in. */
  battery_low: number;
  /** Show the hospital's own banner text on the bedside board, e.g. ward name. */
  ward_banner: string;
  /** Seconds of no touch on an empty board before the orientation screen (day, time, place, nurse) shows. */
  orient_idle_s: number;
  /** Seconds an urgent call can go unanswered before the station escalates it to the charge nurse. */
  escalate_after_s: number;
  /** Longest family voice note, in seconds. */
  voice_note_max_s: number;
}

export const DEFAULT_SETTINGS: WardSettings = {
  cloud_model: "gemini-3.5-flash-lite",
  cloud_fallback_model: "gemini-3.8-flash",
  ai_timeout_s: 15,
  on_device_languages: ["en", "es", "ja"],
  enabled_languages: ["en", "es", "ja", "fr", "pt", "ar", "hi", "zh", "de", "sw", "yo", "ha", "ig", "pcm", "am", "tl"],
  inference_mode: "prefer_on_device",
  compose_prompt: [
    "You help a hospital patient who cannot speak. They tapped picture tiles to say something.",
    "Turn the taps into short, natural first-person sentences the patient would say to a nurse.",
    "Never add symptoms, facts or requests the patient did not tap. Keep each sentence under 20 words.",
    "Give three different phrasings: plain, polite and most urgent.",
  ].join(" "),
  handover_prompt: [
    "You are writing a nursing shift handover note from a patient's bedside communication log.",
    "Summarise what the patient asked for or reported, what was answered, and anything still open.",
    "Use short bullet points. Flag pain scores and breathing complaints first. Do not invent clinical facts.",
  ].join(" "),
  urgent_pain_level: 8,
  scan_interval_s: 1.6,
  auto_send_idle_s: 12,
  auto_send_countdown_s: 6,
  one_tap_undo_s: 3,
  hold_to_select_ms: 1000,
  blink_hold_ms: 600,
  draft_stalled_s: 20,
  tablet_quiet_s: 180,
  battery_low: 0.2,
  ward_banner: "",
  orient_idle_s: 120,
  escalate_after_s: 120,
  voice_note_max_s: 20,
};
