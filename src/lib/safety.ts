import { currentSettings } from "./firebase";
import type { Tile } from "./vocabulary";

// The tablet's own safety check. It runs on the bedside device before any AI, with or without
// internet, so a dangerous message is marked urgent even when no model is reachable. The AI may
// add urgency on top; it can never remove what this check found.

const PAIN = /^(.*) pain (\d+)\/10$/;

function pains(taps: Tile[]): { part: string; level: number }[] {
  return taps.flatMap((t) => {
    const m = PAIN.exec(t.label);
    return m ? [{ part: m[1].toLowerCase(), level: Number(m[2]) }] : [];
  });
}

export function safetyCheck(taps: Tile[]): { urgent: boolean; why?: string } {
  const ids = new Set(taps.map((t) => t.id));
  const p = pains(taps);
  const danger = taps.find((t) => t.urgent);
  if (danger) return { urgent: true, why: danger.label };
  const limit = currentSettings().urgent_pain_level;
  const severe = p.find((x) => x.level >= limit);
  if (severe) return { urgent: true, why: `${severe.part} pain ${severe.level}/10` };
  const chest = p.find((x) => x.part === "chest");
  if (chest && (ids.has("sick") || ids.has("scared") || ids.has("hot") || ids.has("confused"))) {
    return { urgent: true, why: "chest pain together with feeling sick, scared, hot or confused" };
  }
  if (ids.has("confused") && p.some((x) => x.part === "head")) {
    return { urgent: true, why: "confusion together with head pain" };
  }
  if (ids.has("medicine") && p.some((x) => x.level >= 7)) {
    return { urgent: true, why: "asking for pain relief with pain 7/10 or more" };
  }
  if (ids.has("sick") && p.some((x) => x.part === "stomach" && x.level >= 6)) {
    return { urgent: true, why: "feeling sick with stomach pain 6/10 or more" };
  }
  return { urgent: false };
}
