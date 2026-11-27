import { useState } from "react";
import { Nurse } from "../characters/Characters";
import { DemoBadge, LangSelect, Logo } from "../components/common";
import { routeFor } from "../lib/ai";
import { go } from "../lib/device";
import { useWardSettings } from "../lib/hooks";
import { lang } from "../lib/languages";
import { store, type Board } from "../lib/store";

export function Setup() {
  const s = useWardSettings();
  const [bedLabel, setBedLabel] = useState("");
  const [patientName, setPatientName] = useState("");
  const [patientLang, setPatientLang] = useState("en");
  const [staffLang, setStaffLang] = useState("en");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [board, setBoard] = useState<Board | null>(null);

  const route = routeFor("compose", [...new Set([patientLang, staffLang])]);
  const cloud = route.mode === "only_in_cloud";

  async function create() {
    setBusy(true);
    setError("");
    try {
      const b = await store.createBoard({ bedLabel: bedLabel.trim() || "Bed", patientName: patientName.trim(), patientLang, staffLang });
      setBoard(b);
    } catch (e) {
      console.error(e);
      setError("The board couldn't be created. Check the connection and Firebase setup, then try again.");
    } finally {
      setBusy(false);
    }
  }

  const base = `${location.origin}${location.pathname}`;

  return (
    <>
      <header className="topbar">
        <Logo />
        <div className="grow" />
        <DemoBadge />
      </header>
      <main className="page">
        {!board ? (
          <div className="setup">
            <form
              className="panel"
              onSubmit={(e) => {
                e.preventDefault();
                void create();
              }}
            >
              <h1 style={{ fontSize: "1.8rem" }}>Set up a bedside board</h1>
              <p style={{ color: "var(--ink-2)" }}>
                A nurse or family member does this once. The patient only ever sees the picture board.
              </p>
              <div className="field">
                <label htmlFor="bed">Bed or room</label>
                <input id="bed" className="input" value={bedLabel} onChange={(e) => setBedLabel(e.target.value)} placeholder="ICU bed 7" />
              </div>
              <div className="field">
                <label htmlFor="pname">Patient's first name or nickname</label>
                <input id="pname" className="input" value={patientName} onChange={(e) => setPatientName(e.target.value)} placeholder="Amara" />
                <span className="hint">Optional. Don't enter full names or hospital numbers.</span>
              </div>
              <div className="field">
                <label htmlFor="plang">Patient's language</label>
                <LangSelect id="plang" value={patientLang} onChange={setPatientLang} enabled={s.enabled_languages} onDevice={s.on_device_languages} />
              </div>
              <div className="field">
                <label htmlFor="slang">Language the care team reads</label>
                <LangSelect id="slang" value={staffLang} onChange={setStaffLang} enabled={s.enabled_languages} onDevice={s.on_device_languages} />
              </div>
              <p className="route-note">
                <span className={`badge ${cloud ? "badge-cloud" : "badge-device"}`}>{cloud ? "Cloud AI" : "On this device"}</span>
                {route.reason}.
              </p>
              {error && (
                <p role="alert" style={{ color: "var(--red)", fontWeight: 700 }}>
                  {error}
                </p>
              )}
              <button className="btn btn-primary" disabled={busy}>
                {busy ? "Creating…" : "Create board"}
              </button>
            </form>
            <div className="empty-state">
              <Nurse size={150} mood="calm" />
              <p style={{ maxWidth: "32ch" }}>
                You'll get a six-letter code. The nurse station and the family use it to follow this bed.
              </p>
            </div>
          </div>
        ) : (
          <div className="setup">
            <div className="panel">
              <h1 style={{ fontSize: "1.8rem" }}>{board.bedLabel} is ready</h1>
              <p>Share this code with the nurse station and the family.</p>
              <div className="code-big" aria-label={`Bed code ${board.code.split("").join(" ")}`}>
                {board.code}
              </div>
              <p className="route-note">
                Patient speaks {lang(board.patientLang).name}; the care team reads {lang(board.staffLang).name}.
              </p>
              <button className="btn btn-call" onClick={() => go(`/bed/${board.code}`)}>
                Start the bedside board
              </button>
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <a className="btn btn-sm" href={`#/station/${board.code}`} target="_blank" rel="noreferrer">
                  Open nurse station
                </a>
                <a className="btn btn-sm" href={`#/family/${board.code}`} target="_blank" rel="noreferrer">
                  Open family view
                </a>
                <button
                  className="btn btn-sm"
                  onClick={() => void navigator.clipboard?.writeText(`${base}#/family/${board.code}`)}
                >
                  Copy family link
                </button>
              </div>
            </div>
            <div className="empty-state">
              <Nurse size={150} mood="relieved" />
            </div>
          </div>
        )}
      </main>
    </>
  );
}
