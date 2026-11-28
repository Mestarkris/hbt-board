import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { AISource } from "../lib/ai";
import { type Prefs } from "../lib/device";
import { firebaseEnabled } from "../lib/firebase";
import { LANGUAGES, lang } from "../lib/languages";
import type { Message } from "../lib/store";

export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" aria-hidden="true">
      <path
        d="M36 10h56a26 26 0 0 1 26 26v38a26 26 0 0 1-26 26H58l-26 20a3 3 0 0 1-4.8-2.6l4-17.8A26 26 0 0 1 10 74V36a26 26 0 0 1 26-26z"
        fill="var(--logo-ink, #16233F)"
      />
      <rect x="53" y="26" width="22" height="58" rx="6" fill="#F4F7F6" />
      <rect x="35" y="44" width="58" height="22" rx="6" fill="#F4F7F6" />
      <path d="M22 55h22l6-11 9 24 8-18 5 5h34" fill="none" stroke="var(--logo-ink, #16233F)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="104" cy="22" r="11" fill="#F2A23A" stroke="#F4F7F6" strokeWidth="4" />
    </svg>
  );
}

export function Logo({ sub = true, link = true }: { sub?: boolean; link?: boolean }) {
  const inner = (
    <>
      <LogoMark size={38} />
      <span className="word">
        HBT Board{sub && <span> · bedside talk</span>}
      </span>
    </>
  );
  // On the bedside board the logo is not a link: a stray tap must not take the patient away.
  return link ? (
    <a className="logo" href="#/" aria-label="HBT Board home">
      {inner}
    </a>
  ) : (
    <span className="logo">{inner}</span>
  );
}

const SOURCE_LABEL: Record<AISource, string> = {
  on_device: "On this device",
  in_cloud: "Cloud AI",
  offline: "No AI used",
};

export function SourceBadge({ source }: { source: AISource }) {
  const cls = source === "on_device" ? "badge-device" : source === "in_cloud" ? "badge-cloud" : "badge-offline";
  return <span className={`badge ${cls}`}>{SOURCE_LABEL[source]}</span>;
}

export function fmtMs(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** The source badge, which opens to say where the AI ran, how long it took and what left the
 *  device. Makes the hybrid on-device / cloud routing visible on every message. */
export function AIDetails({ m }: { m: Message }) {
  const [open, setOpen] = useState(false);
  const lines: string[] = [];
  if (m.source === "on_device") lines.push("Written on this device. Nothing left the tablet for AI.");
  else if (m.source === "in_cloud") lines.push("Written by the cloud model through Firebase AI Logic.");
  else lines.push("No AI was used: the words were joined or sent as typed, on the device.");
  if (m.ai?.model) lines.push(`Model: ${m.ai.model}.`);
  if (m.ai?.ms) lines.push(`Took ${fmtMs(m.ai.ms)}.`);
  if (m.ai?.redacted) lines.push("Names were replaced with placeholders before the text went to the cloud, and put back after.");
  if (m.routeReason) lines.push(`Why: ${m.routeReason}.`);
  if (m.urgentWhy) lines.push(`Safety check on the tablet marked it urgent: ${m.urgentWhy}.`);
  return (
    <span className="ai-details">
      <button type="button" className="ai-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)} title="How was this written?">
        <SourceBadge source={m.source} />
        {m.ai?.ms ? <small>{fmtMs(m.ai.ms)}</small> : null}
      </button>
      {open && (
        <span className="ai-panel" role="note">
          {lines.map((l) => (
            <span key={l}>{l}</span>
          ))}
        </span>
      )}
    </span>
  );
}

export function DemoBadge() {
  if (firebaseEnabled) return null;
  return (
    <span className="badge badge-demo" title="No Firebase project configured. Data stays in this browser.">
      Demo mode
    </span>
  );
}

export function LangSelect({
  id,
  value,
  onChange,
  enabled,
  onDevice,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  enabled: string[];
  onDevice: string[];
}) {
  return (
    <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)}>
      {LANGUAGES.filter((l) => enabled.includes(l.code)).map((l) => (
        <option key={l.code} value={l.code}>
          {l.native === l.name ? l.name : `${l.native} (${l.name})`}
          {onDevice.includes(l.code) ? " · on-device" : " · cloud"}
        </option>
      ))}
    </select>
  );
}

export function SettingsDrawer({
  open,
  onClose,
  prefs,
  setPrefs,
  children,
}: {
  open: boolean;
  onClose: () => void;
  prefs: Prefs;
  setPrefs: (p: Partial<Prefs>) => void;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // Focus the first button once when the drawer opens. Re-running this on every render (onClose
  // is a new function each time) yanked focus and scroll back to the top mid-tap.
  useEffect(() => {
    if (!open) return;
    ref.current?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (!open) return null;
  return (
    <div className="drawer" onClick={onClose} data-no-hold>
      <div className="drawer-panel" role="dialog" aria-modal="true" aria-label="Display settings" ref={ref} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2>Display</h2>
          <button className="btn btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="field">
          <span style={{ fontWeight: 700 }}>Text size</span>
          <div className="seg" role="group" aria-label="Text size">
            {(["regular", "large", "huge"] as const).map((s) => (
              <button key={s} aria-pressed={prefs.textSize === s} onClick={() => setPrefs({ textSize: s })}>
                {s === "regular" ? "A" : s === "large" ? "A+" : "A++"}
              </button>
            ))}
          </div>
        </div>
        <label className="toggle">
          <span>
            <strong>Night ward</strong>
            <br />
            <small>Dim screen for sleeping patients</small>
          </span>
          <input type="checkbox" checked={prefs.night} onChange={(e) => setPrefs({ night: e.target.checked })} />
        </label>
        <label className="toggle">
          <span>
            <strong>High contrast</strong>
            <br />
            <small>Stronger outlines and text</small>
          </span>
          <input type="checkbox" checked={prefs.highContrast} onChange={(e) => setPrefs({ highContrast: e.target.checked })} />
        </label>
        <label className="toggle">
          <span>
            <strong>Read aloud</strong>
            <br />
            <small>Speak sentences and replies</small>
          </span>
          <input type="checkbox" checked={prefs.speakAloud} onChange={(e) => setPrefs({ speakAloud: e.target.checked })} />
        </label>
        {children}
      </div>
    </div>
  );
}

/**
 * Row-column switch scanning, for patients who can only press one button (a switch,
 * a big key, or the space bar). The highlight walks the groups; press once to enter a
 * group, again to choose the highlighted item. Escape steps back out.
 */
export function useScanner(enabled: boolean, intervalMs: number, root: RefObject<HTMLElement | null>) {
  const [tick, setTick] = useState(0);
  const state = useRef({ level: "group" as "group" | "item", gi: -1, ii: -1 });

  useEffect(() => {
    if (!enabled) {
      root.current?.querySelectorAll("[data-scan]").forEach((el) => el.removeAttribute("data-scan"));
      return;
    }
    const groups = () => Array.from(root.current?.querySelectorAll<HTMLElement>("[data-scan-group]") ?? []).filter(visible);
    const items = (g: HTMLElement) =>
      Array.from(g.querySelectorAll<HTMLElement>("button:not([disabled]), [role=button]")).filter(visible);

    const paint = () => {
      root.current?.querySelectorAll("[data-scan]").forEach((el) => el.removeAttribute("data-scan"));
      const gs = groups();
      const s = state.current;
      const g = gs[s.gi];
      if (!g) return;
      const target = s.level === "group" ? g : items(g)[s.ii];
      if (target) {
        target.setAttribute("data-scan", "active");
        target.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    };

    const step = () => {
      const gs = groups();
      const s = state.current;
      if (!gs.length) return;
      if (s.level === "group") s.gi = (s.gi + 1) % gs.length;
      else {
        const its = items(gs[s.gi] ?? gs[0]);
        s.ii = (s.ii + 1) % Math.max(its.length, 1);
      }
      paint();
      setTick((t) => t + 1);
    };

    const select = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        state.current = { level: "group", gi: state.current.gi, ii: -1 };
        paint();
        return;
      }
      if (e.key !== " " && e.key !== "Enter") return;
      e.preventDefault();
      const gs = groups();
      const s = state.current;
      const g = gs[s.gi];
      if (!g) return;
      const its = items(g);
      if (s.level === "group") {
        if (its.length === 1) {
          activate(its[0]);
          return;
        }
        state.current = { level: "item", gi: s.gi, ii: 0 };
      } else {
        if (its[s.ii]) activate(its[s.ii]);
        state.current = { level: "group", gi: -1, ii: -1 };
      }
      paint();
    };

    const id = window.setInterval(step, intervalMs);
    window.addEventListener("keydown", select);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("keydown", select);
    };
  }, [enabled, intervalMs, root]);

  return tick;
}

function visible(el: HTMLElement): boolean {
  return el.offsetParent !== null || el.getClientRects().length > 0;
}

export function langLabel(code: string): string {
  const l = lang(code);
  return l.native === l.name ? l.name : `${l.native}`;
}

export function timeAgo(ms: number): string {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function activate(el: Element): void {
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
}

/** When this list first showed. Messages created after it (less a little clock slack) animate in,
 *  so opening a screen shows its history still and only real arrivals move. */
export function useShownSince() {
  const [since] = useState(() => Date.now() - 15_000);
  return since;
}
