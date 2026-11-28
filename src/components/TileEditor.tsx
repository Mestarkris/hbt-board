import { useState } from "react";
import { store, type Board, type CustomTile, type Message } from "../lib/store";
import type { Tile } from "../lib/vocabulary";

const ICONS = ["⭐", "📞", "👩‍👧", "🐶", "🙏", "📺", "🎵", "☕", "🍲", "🌸", "🏠", "📖"];
const MAX = 12;

export function customToTile(c: CustomTile): Tile & { photo?: string } {
  return { id: `mine-${c.id}`, kind: "ask", label: c.label, icon: c.icon, phrase: c.phrase, photo: c.photo };
}

/** Shrink a chosen photo to a small square JPEG, so it fits in the board record. */
async function smallPhoto(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  c.getContext("2d")!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 128, 128);
  return c.toDataURL("image/jpeg", 0.72);
}

/** Taps the patient has put together three or more times: good candidates for one tile. */
export function frequentCombos(msgs: Message[], have: string[]): { taps: string[]; times: number; text: string }[] {
  const counts = new Map<string, { taps: string[]; times: number; text: string }>();
  for (const m of msgs) {
    if (m.author !== "patient" || !m.taps || m.taps.length < 2 || m.taps.length > 3) continue;
    const key = [...m.taps].sort().join(" + ");
    const c = counts.get(key) ?? { taps: m.taps, times: 0, text: m.translated };
    c.times += 1;
    c.text = m.translated;
    counts.set(key, c);
  }
  return [...counts.values()].filter((c) => c.times >= 3 && !have.includes(c.taps.join(" + "))).sort((a, b) => b.times - a.times).slice(0, 3);
}

/** Add or remove this patient's own tiles. Used at the nurse station and in the family view. */
export function TileEditor({ board, msgs, who }: { board: Board; msgs?: Message[]; who: "nurse" | "family" }) {
  const tiles = board.customTiles ?? [];
  const [label, setLabel] = useState("");
  const [phrase, setPhrase] = useState("");
  const [icon, setIcon] = useState(ICONS[0]);
  const [photo, setPhoto] = useState<string | undefined>();
  const [error, setError] = useState("");
  const save = (next: CustomTile[]) => store.updateBoard(board.code, { customTiles: next });
  const add = (t: Omit<CustomTile, "id">) => {
    if (tiles.length >= MAX) return setError(`A board can have up to ${MAX} personal tiles. Remove one first.`);
    void save([...tiles, { ...t, id: crypto.randomUUID().slice(0, 8) }]);
  };
  const ideas = msgs ? frequentCombos(msgs, tiles.map((t) => t.label)) : [];
  const name = board.patientName || "the patient";
  return (
    <div className="tile-editor">
      <p className="hint">
        {who === "family"
          ? `Add tiles that matter to ${name}: people, pets, faith, a favourite drink. They appear under "My tiles" on the bedside board.`
          : `Personal tiles appear under "My tiles" on the bedside board.`}
      </p>
      {tiles.length > 0 && (
        <ul className="my-tiles">
          {tiles.map((t) => (
            <li key={t.id}>
              {t.photo ? <img src={t.photo} alt="" /> : <span aria-hidden="true">{t.icon}</span>}
              <span>
                <strong>{t.label}</strong>
                <small>Says: "{t.phrase}"</small>
              </span>
              <button className="btn btn-sm btn-ghost" onClick={() => void save(tiles.filter((x) => x.id !== t.id))} aria-label={`Remove ${t.label}`}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {ideas.length > 0 && (
        <div className="tile-ideas">
          <strong>Often said together</strong>
          {ideas.map((c) => (
            <div key={c.taps.join("|")} className="idea">
              <span>
                {c.taps.join(" + ")} <small>({c.times} times)</small>
              </span>
              <button className="btn btn-sm" onClick={() => add({ label: c.taps.join(" + "), icon: "⭐", phrase: c.text })}>
                Make it one tile
              </button>
            </div>
          ))}
        </div>
      )}
      <form
        className="tile-form"
        onSubmit={(e) => {
          e.preventDefault();
          setError("");
          const l = label.trim();
          if (!l) return;
          add({ label: l.slice(0, 30), icon, phrase: (phrase.trim() || `${l}.`).slice(0, 160), ...(photo ? { photo } : {}) });
          setLabel("");
          setPhrase("");
          setPhoto(undefined);
        }}
      >
        <div className="field">
          <label htmlFor={`tl-${who}`}>Tile name</label>
          <input id={`tl-${who}`} className="input" value={label} maxLength={30} onChange={(e) => setLabel(e.target.value)} placeholder="Call Mum" />
        </div>
        <div className="field">
          <label htmlFor={`tp-${who}`}>What the tablet says</label>
          <input id={`tp-${who}`} className="input" value={phrase} maxLength={160} onChange={(e) => setPhrase(e.target.value)} placeholder="Please call my mum." />
        </div>
        <div className="field">
          <span style={{ fontWeight: 700 }}>Picture</span>
          <div className="icon-pick" role="group" aria-label="Picture">
            {ICONS.map((i) => (
              <button type="button" key={i} aria-pressed={!photo && icon === i} onClick={() => (setIcon(i), setPhoto(undefined))}>
                {i}
              </button>
            ))}
            <label className="btn btn-sm photo-btn">
              {photo ? <img src={photo} alt="Chosen photo" /> : "Photo"}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void smallPhoto(f).then(setPhoto).catch(() => setError("That photo couldn't be used. Try another."));
                }}
              />
            </label>
          </div>
        </div>
        {error && <p role="alert" style={{ color: "var(--red)" }}>{error}</p>}
        <button className="btn btn-primary" disabled={!label.trim()}>
          Add tile
        </button>
      </form>
    </div>
  );
}
