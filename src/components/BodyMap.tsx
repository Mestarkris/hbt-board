import { useState, type ReactElement } from "react";
import { BODY_PARTS, bodyTile, type Tile } from "../lib/vocabulary";

const PAIN_COLORS = ["#2B9A6E", "#4FA86A", "#74B465", "#9BBE5E", "#C2C256", "#E0B94B", "#EFA640", "#F08F3A", "#E87136", "#DE5638", "#D64545"];

/** Tap where it hurts, then how much. Front view; back and drip/wound site are buttons. */
export function BodyMap({ onAdd }: { onAdd: (t: Tile) => void }) {
  const [part, setPart] = useState<string | null>(null);
  const [level, setLevel] = useState<number | null>(null);
  const label = part ? BODY_PARTS.find((p) => p.id === part)!.label : null;

  const P = (id: string, el: ReactElement) => {
    const meta = BODY_PARTS.find((p) => p.id === id)!;
    return (
      <g
        key={id}
        role="button"
        tabIndex={0}
        aria-label={meta.label}
        aria-pressed={part === id}
        className={`part${part === id ? " on" : ""}`}
        onClick={() => setPart(id)}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setPart(id))}
      >
        {el}
      </g>
    );
  };

  return (
    <div className="bodymap">
      <svg viewBox="0 0 200 330" aria-label="Body map. Choose where it hurts." role="group" data-scan-group>
        {P("head", <circle cx="100" cy="38" r="28" />)}
        {P("throat", <rect x="88" y="66" width="24" height="16" rx="6" />)}
        {P("chest", <path d="M62 86h76a10 10 0 0 1 10 10v44H52V96a10 10 0 0 1 10-10z" />)}
        {P("stomach", <path d="M54 142h92v46a12 12 0 0 1-12 12H66a12 12 0 0 1-12-12z" />)}
        {P("left-arm", <path d="M150 90c14 4 20 14 22 30l6 76a9 9 0 0 1-18 2l-10-70z" />)}
        {P("right-arm", <path d="M50 90c-14 4-20 14-22 30l-6 76a9 9 0 0 0 18 2l10-70z" />)}
        {P("left-leg", <path d="M104 204h36l-4 112a10 10 0 0 1-20 0z" />)}
        {P("right-leg", <path d="M60 204h36l-12 112a10 10 0 0 1-20 0z" />)}
        <text x="20" y="325" fontSize="11" fill="currentColor" opacity=".6">
          Right
        </text>
        <text x="160" y="325" fontSize="11" fill="currentColor" opacity=".6">
          Left
        </text>
      </svg>

      <div>
        <div className="quick" style={{ gridTemplateColumns: "repeat(2, 1fr)" }} data-scan-group>
          {["back", "wound"].map((id) => (
            <button key={id} className="tile" aria-pressed={part === id} onClick={() => setPart(id)}>
              <span className="pict" aria-hidden="true">
                {id === "back" ? "🦴" : "🩹"}
              </span>
              {BODY_PARTS.find((p) => p.id === id)!.label}
            </button>
          ))}
        </div>

        <h3 style={{ marginTop: "0.5rem" }}>{label ? `How bad is the ${label.toLowerCase()} pain?` : "Choose where it hurts"}</h3>
        <div className="painscale" role="group" aria-label="Pain from 0 to 10" data-scan-group>
          {PAIN_COLORS.map((c, n) => (
            <button
              key={n}
              disabled={!part}
              aria-pressed={level === n}
              style={{ background: c, color: n > 3 && n < 8 ? "#2a1a02" : "#fff", borderColor: c }}
              onClick={() => setLevel(n)}
            >
              {n}
            </button>
          ))}
          <div className="faces" aria-hidden="true">
            <span>No pain</span>
            <span>Worst pain</span>
          </div>
        </div>
        <div data-scan-group style={{ marginTop: "0.8rem" }}>
          <button
            className="btn btn-primary"
            disabled={!part || level === null}
            onClick={() => {
              if (!part || level === null) return;
              onAdd(bodyTile(part, level));
              setPart(null);
              setLevel(null);
            }}
          >
            {part && level !== null ? `Add ${label?.toLowerCase()} pain ${level}/10` : "Add pain"}
          </button>
        </div>
      </div>
    </div>
  );
}
