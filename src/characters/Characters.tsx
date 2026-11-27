// Flat 2D cast for HBT Board. Hand-drawn SVG, same palette as the app, so they work in
// day and night themes. Used in onboarding, empty states and the demo video.

type Mood = "calm" | "worried" | "relieved" | "speaking";

interface Props {
  size?: number;
  mood?: Mood;
  className?: string;
  title?: string;
  /** Idle life (blink, breathing) plus the hooks the home page animates. Off by default. */
  alive?: boolean;
}

const cls = (alive: boolean | undefined, className?: string) =>
  [alive ? "alive" : "", className ?? ""].filter(Boolean).join(" ") || undefined;

const C = {
  ink: "#16233F",
  linen: "#F4F7F6",
  amber: "#F2A23A",
  green: "#2B9A6E",
  sky: "#4A78D6",
  skyDeep: "#3560B5",
  blush: "#E98A7A",
};

function Eyes({ x, y, gap = 13, mood }: { x: number; y: number; gap?: number; mood: Mood }) {
  if (mood === "relieved") {
    // closed, content eyes
    return (
      <g className="eyes" stroke={C.ink} strokeWidth="2.6" fill="none" strokeLinecap="round">
        <path d={`M${x - gap / 2 - 4} ${y} q4 4 8 0`} />
        <path d={`M${x + gap / 2 - 4} ${y} q4 4 8 0`} />
      </g>
    );
  }
  return (
    <g className="eyes" fill={C.ink}>
      <ellipse cx={x - gap / 2} cy={y} rx="2.6" ry={mood === "worried" ? 3.4 : 3} />
      <ellipse cx={x + gap / 2} cy={y} rx="2.6" ry={mood === "worried" ? 3.4 : 3} />
      {mood === "worried" && (
        <g stroke={C.ink} strokeWidth="2.2" strokeLinecap="round">
          <path d={`M${x - gap / 2 - 5} ${y - 7} l7 -3`} />
          <path d={`M${x + gap / 2 + 5} ${y - 7} l-7 -3`} />
        </g>
      )}
    </g>
  );
}

function Mouth({ x, y, mood }: { x: number; y: number; mood: Mood }) {
  const p =
    mood === "worried"
      ? `M${x - 5} ${y + 2} q5 -4 10 0`
      : mood === "speaking"
        ? ""
        : mood === "relieved"
          ? `M${x - 6} ${y - 1} q6 7 12 0`
          : `M${x - 5} ${y} q5 4 10 0`;
  if (mood === "speaking") return <ellipse cx={x} cy={y + 1} rx="4" ry="3.2" fill={C.ink} />;
  return <path d={p} stroke={C.ink} strokeWidth="2.6" fill="none" strokeLinecap="round" />;
}

/** Amara, the patient: in bed, nasal oxygen line, holding the HBT tablet. */
export function Patient({ size = 220, mood = "calm", className, alive, title = "Amara, a patient in a hospital bed" }: Props) {
  return (
    <svg viewBox="0 0 240 200" width={size} height={(size * 200) / 240} className={cls(alive, className)} role="img" aria-label={title}>
      {/* bed */}
      <rect x="14" y="58" width="12" height="118" rx="6" fill={C.ink} />
      <rect x="214" y="96" width="12" height="80" rx="6" fill={C.ink} />
      <rect x="20" y="132" width="200" height="22" rx="8" fill={C.ink} opacity=".9" />
      <rect x="28" y="118" width="190" height="24" rx="10" fill="#DDE6E3" />
      {/* pillow */}
      <rect x="32" y="84" width="72" height="40" rx="18" fill="#FFFFFF" />
      {/* head */}
      <g className="head">
      <circle cx="70" cy="92" r="23" fill="#8D5524" />
      <path d="M47 90c0-18 12-27 24-27s24 8 24 24c-6-8-14-10-24-10s-18 5-24 13z" fill="#2B1B12" />
      <circle cx="49" cy="96" r="5" fill="#7A4820" />
      <Eyes x={74} y={93} mood={mood} />
      <Mouth x={74} y={104} mood={mood} />
      <circle cx="61" cy="101" r="3.4" fill={C.blush} opacity=".45" />
      {/* nasal cannula */}
      <path d="M66 100c4 2 12 2 16 0M82 100c8 4 10 14 4 24" stroke="#9FB7D9" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </g>
      {/* blanket */}
      <g className="breathe">
      <path d="M90 108h118a10 10 0 0 1 10 10v8H82c0-10 2-18 8-18z" fill={C.sky} />
      <path d="M100 108h4v18h-4zM126 108h4v18h-4zM152 108h4v18h-4zM178 108h4v18h-4z" fill={C.skyDeep} opacity=".5" />
      </g>
      {/* arm holding tablet */}
      <path d="M92 112c10-10 22-14 34-12" stroke="#8D5524" strokeWidth="11" strokeLinecap="round" fill="none" />
      <g className="tablet" transform="rotate(-14 136 92)">
        <rect x="118" y="70" width="40" height="30" rx="6" fill={C.ink} />
        <rect className="screen" x="122" y="74" width="32" height="18" rx="3" fill={C.linen} />
        <circle cx="152" cy="96" r="2.6" fill={C.amber} />
        <rect className="tile tile-a" x="125" y="77" width="11" height="6" rx="2" fill={C.amber} />
        <rect className="tile tile-b" x="139" y="77" width="11" height="6" rx="2" fill={C.green} />
        <rect className="tile-line" x="125" y="85" width="25" height="4" rx="2" fill="#9FB7D9" />
        <circle className="ping" cx="138" cy="83" r="16" fill="none" stroke={C.amber} strokeWidth="2.5" opacity="0" />
      </g>
      <circle className="hand" cx="128" cy="100" r="6" fill="#8D5524" />
    </svg>
  );
}

/** Nurse Sam: scrubs, stethoscope, call-light badge. */
export function Nurse({ size = 160, mood = "calm", className, alive, title = "Sam, a nurse" }: Props) {
  return (
    <svg viewBox="0 0 160 220" width={size} height={(size * 220) / 160} className={cls(alive, className)} role="img" aria-label={title}>
      {/* legs */}
      <rect x="58" y="160" width="17" height="50" rx="8" fill={C.ink} />
      <rect x="85" y="160" width="17" height="50" rx="8" fill={C.ink} />
      <rect x="52" y="202" width="26" height="12" rx="6" fill="#FFFFFF" />
      <rect x="82" y="202" width="26" height="12" rx="6" fill="#FFFFFF" />
      <g className="breathe">
      {/* body */}
      <path d="M44 96c0-14 10-22 22-22h28c12 0 22 8 22 22v72H44z" fill={C.sky} />
      <path d="M70 74l10 18 10-18" fill={C.skyDeep} />
      <rect x="54" y="120" width="20" height="16" rx="4" fill={C.skyDeep} />
      {/* arms */}
      <path d="M46 100c-10 14-12 30-8 46" stroke={C.sky} strokeWidth="15" strokeLinecap="round" fill="none" />
      <path d="M114 100c10 12 12 26 6 40" stroke={C.sky} strokeWidth="15" strokeLinecap="round" fill="none" />
      <circle cx="38" cy="150" r="7.5" fill="#C68642" />
      <circle cx="119" cy="143" r="7.5" fill="#C68642" />
      {/* stethoscope */}
      <path d="M64 78c-6 18-2 34 10 40M96 78c6 18 2 34-10 40M74 118c2 8 10 8 12 0" stroke={C.ink} strokeWidth="3" fill="none" strokeLinecap="round" />
      <circle cx="80" cy="124" r="5" fill={C.ink} />
      <circle cx="80" cy="124" r="2" fill={C.linen} />
      {/* badge */}
      <rect x="92" y="114" width="18" height="11" rx="3" fill={C.linen} />
      <circle className="badge-light" cx="97" cy="119.5" r="2.6" fill={C.amber} />
      <circle className="ping" cx="97" cy="119.5" r="7" fill="none" stroke={C.amber} strokeWidth="2" opacity="0" />
      {/* neck + head */}
      <rect x="72" y="62" width="16" height="16" rx="6" fill="#B07338" />
      <circle cx="80" cy="46" r="24" fill="#C68642" />
      <path d="M56 46c0-17 11-26 24-26s24 9 24 24c-4-7-12-12-24-12-10 0-18 6-24 14z" fill="#1E1A17" />
      <circle cx="80" cy="18" r="9" fill="#1E1A17" />
      <Eyes x={80} y={48} mood={mood} />
      <Mouth x={80} y={59} mood={mood} />
      <circle cx="66" cy="55" r="3.6" fill={C.blush} opacity=".4" />
      <circle cx="94" cy="55" r="3.6" fill={C.blush} opacity=".4" />
      </g>
    </svg>
  );
}

/** Mama Ngozi, family: headwrap, wrapper top, holding a phone to read updates. */
export function Family({ size = 150, mood = "calm", className, alive, title = "Mama Ngozi, the patient's mother" }: Props) {
  return (
    <svg viewBox="0 0 150 210" width={size} height={(size * 210) / 150} className={cls(alive, className)} overflow="visible" role="img" aria-label={title}>
      {/* wrapper skirt */}
      <path d="M40 140h70l8 66H32z" fill={C.green} />
      <path d="M44 156h62M40 176h70M36 196h78" stroke="#1F7A55" strokeWidth="4" />
      <g className="breathe">
      {/* top */}
      <path d="M36 96c0-12 9-20 20-20h38c11 0 20 8 20 20v48H36z" fill={C.amber} />
      <circle cx="56" cy="112" r="4" fill="#D9851E" />
      <circle cx="94" cy="112" r="4" fill="#D9851E" />
      <circle cx="75" cy="128" r="4" fill="#D9851E" />
      {/* arms + phone */}
      <path d="M40 100c-6 14-4 28 10 34" stroke={C.amber} strokeWidth="14" strokeLinecap="round" fill="none" />
      <path d="M110 100c6 14 4 28-10 34" stroke={C.amber} strokeWidth="14" strokeLinecap="round" fill="none" />
      <rect x="62" y="122" width="26" height="40" rx="5" fill={C.ink} transform="rotate(-8 75 142)" />
      <rect className="screen" x="66" y="127" width="18" height="26" rx="2" fill={C.linen} transform="rotate(-8 75 142)" />
      <circle cx="56" cy="136" r="7" fill="#6B4226" />
      <circle cx="94" cy="136" r="7" fill="#6B4226" />
      {/* head */}
      <rect x="67" y="62" width="16" height="16" rx="6" fill="#5A361E" />
      <circle cx="75" cy="50" r="22" fill="#6B4226" />
      {/* gele headwrap */}
      <path d="M48 44c-2-20 14-32 30-30 18 2 28 14 26 30-8-6-18-9-28-9s-20 3-28 9z" fill={C.green} />
      <path d="M58 20c8-10 28-12 40-2 8 6 10 14 8 22-6-10-16-16-26-16-8 0-16 2-22-4z" fill="#1F7A55" />
      <path d="M96 24c10-2 16 4 14 12" stroke={C.green} strokeWidth="6" fill="none" strokeLinecap="round" />
      <Eyes x={75} y={52} gap={12} mood={mood} />
      <Mouth x={75} y={62} mood={mood} />
      <circle cx="63" cy="58" r="3.2" fill={C.blush} opacity=".4" />
      <circle cx="87" cy="58" r="3.2" fill={C.blush} opacity=".4" />
      </g>
      {/* a message arriving on the phone (shown only when animated) */}
      <g className="note" opacity="0">
        <rect x="88" y="98" width="34" height="22" rx="8" fill={C.linen} stroke={C.ink} strokeWidth="2.5" />
        <path d="M95 120l-4 7 10-7" fill={C.linen} stroke={C.ink} strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M105 114c-6-4-8-7-6-10 2-2 5-1 6 1 1-2 4-3 6-1 2 3 0 6-6 10z" fill={C.blush} />
      </g>
    </svg>
  );
}
