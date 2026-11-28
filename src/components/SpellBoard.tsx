import { useMemo, useState } from "react";
import type { Tile } from "../lib/vocabulary";

// Word prediction runs on the tablet: a ranked list of everyday and hospital words, boosted by the
// words this patient has spelled before (kept on this tablet only).
const WORDS = `i the you my me is a to and it please want can not no yes help pain need water nurse doctor family
wife husband son daughter mother mum mom father dad brother sister friend baby children home
hurt hurts hurting cold hot tired thirsty hungry scared sick dizzy itchy sore tight
bed toilet bathroom pillow blanket light lights window door phone glasses teeth tube mask
when where what why how who time today tomorrow night morning now later soon
call come go stay sit stand move turn lift change open close up down left right
breathe breathing cough chest head stomach back arm leg foot hand throat mouth eyes ear skin
medicine tablet injection drip operation test result results scan
feel feeling better worse okay fine good bad very much more less little again
thank thanks sorry love miss pray prayer god church mosque music tv radio quiet noise
am are was do does did have has will would could should can't don't won't
tell talk speak read write see hear know understand remember forget
cold too what's happening going out eat drink food tea coffee juice ice`
  .split(/\s+/)
  .filter(Boolean);

const KEY = "hbt:words";
function personal(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
}
function learn(text: string) {
  try {
    const p = personal();
    text
      .toLowerCase()
      .split(/[^a-z']+/)
      .filter((w) => w.length > 1)
      .forEach((w) => (p[w] = (p[w] ?? 0) + 1));
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

export function predict(prefix: string, mine: Record<string, number>): string[] {
  const p = prefix.toLowerCase();
  if (!p) return [];
  const rank = new Map<string, number>();
  WORDS.forEach((w, i) => w.startsWith(p) && w !== p && rank.set(w, 1000 - i));
  Object.entries(mine).forEach(([w, n]) => w.startsWith(p) && w !== p && rank.set(w, (rank.get(w) ?? 0) + 2000 + n * 50));
  return [...rank.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w).slice(0, 4);
}

const ROWS = ["ABCDEF", "GHIJKL", "MNOPQR", "STUVWX", "YZ'?"];

/** Spell a word or a short sentence, for patients who can spell. Rows suit switch scanning. */
export function SpellBoard({ onAdd, onSpeak }: { onAdd: (t: Tile) => void; onSpeak: (text: string) => void }) {
  const [text, setText] = useState("");
  const [mine] = useState(personal);
  const last = text.split(" ").at(-1) ?? "";
  const ideas = useMemo(() => predict(last, mine), [last, mine]);
  const type = (c: string) => setText((t) => (t + c).slice(0, 120));
  const pick = (w: string) => setText((t) => `${t.slice(0, t.length - last.length)}${w} `);
  const done = () => {
    const v = text.trim();
    if (!v) return;
    learn(v);
    onAdd({ id: `spell-${Date.now()}`, kind: "ask", label: v.length > 28 ? `${v.slice(0, 27)}…` : v, icon: "🔤", phrase: /[.?!]$/.test(v) ? v : `${v}.` });
    setText("");
  };
  return (
    <div className="spell">
      <div className="spell-out" aria-live="polite">
        <span className={text ? "" : "empty"}>{text || "Spell a word…"}</span>
        <span className="caret" aria-hidden="true" />
      </div>
      <div className="spell-ideas" data-scan-group aria-label="Word suggestions">
        {ideas.length ? (
          ideas.map((w) => (
            <button key={w} className="btn" onClick={() => pick(w)}>
              {w}
            </button>
          ))
        ) : (
          <span className="hint">Suggestions appear as you spell.</span>
        )}
      </div>
      <div className="spell-keys">
        {ROWS.map((r) => (
          <div key={r} className="spell-row" data-scan-group>
            {r.split("").map((c) => (
              <button key={c} className="key" onClick={() => type(c === "'" || c === "?" ? c : c.toLowerCase())} aria-label={c === "'" ? "apostrophe" : c === "?" ? "question mark" : c}>
                {c}
              </button>
            ))}
          </div>
        ))}
        <div className="spell-row" data-scan-group>
          <button className="key wide" onClick={() => type(" ")}>
            Space
          </button>
          <button className="key wide" onClick={() => setText((t) => t.slice(0, -1))} disabled={!text}>
            Delete
          </button>
          <button className="key wide" onClick={() => setText("")} disabled={!text}>
            Clear spelling
          </button>
        </div>
        <div className="spell-row" data-scan-group>
          <button className="btn" onClick={() => onSpeak(text)} disabled={!text.trim()}>
            Say it out loud
          </button>
          <button className="btn btn-call" onClick={done} disabled={!text.trim()}>
            Add to message
          </button>
        </div>
      </div>
    </div>
  );
}
