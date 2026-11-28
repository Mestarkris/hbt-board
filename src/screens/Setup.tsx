import { useState } from "react";
import { Nurse } from "../characters/Characters";
import { DemoBadge, LangSelect, Logo } from "../components/common";
import { appLink, QR } from "../components/QR";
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
      if (!navigator.onLine) throw new Error("offline");
      // Creating a board needs the server once (after that the board works offline), so don't
      // leave the button spinning forever if the connection is up but going nowhere.
      const b = await Promise.race([
        store.createBoard({ bedLabel: bedLabel.trim() || "Bed", patientName: patientName.trim(), patientLang, staffLang }),
        new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("timeout")), 25_000)),
      ]);
      setBoard(b);
    } catch (e) {
      console.error(e);
      const why = e instanceof Error ? e.message : "";
      setError(
        why === "offline" || why === "timeout"
          ? "There's no internet connection. Setting up a board needs the internet once; after that the board keeps working without it. Connect and try again."
          : /permission|app.?check|attestation/i.test(String(e))
            ? "This device failed the security check, so the board couldn't be created. Try again in a normal browser such as Chrome or Safari, or ask IT to check App Check."
            : "The board couldn't be created. Check the connection and try again.",
      );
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
              <div className="code-big" role="img" aria-label={`Bed code ${board.code.split("").join(" ")}`}>
                {board.code.split("").map((c, i) => (
                  <span key={i} style={{ animationDelay: `${120 + i * 55}ms` }}>
                    {c}
                  </span>
                ))}
              </div>
              <div className="setup-qr">
                <QR value={appLink(`/family/${board.code}`)} size={132} label="QR code for the family view" />
                <p>
                  <strong>Family can scan this</strong> to follow the patient and send messages. Print a bed card with
                  this code for the bed rail.
                </p>
              </div>
              <p className="route-note">
                Patient speaks {lang(board.patientLang).name}; the care team reads {lang(board.staffLang).name}.
              </p>
              <p className="route-note">
                Keep the tablet on its charger, and add the board to the home screen so it's one tap to reopen.
                The nurse station is told if the battery runs low or the tablet goes quiet.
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
                <a className="btn btn-sm" href={`#/card/${board.code}`} target="_blank" rel="noreferrer">
                  Print bed card
                </a>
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
