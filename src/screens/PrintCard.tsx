import { LogoMark } from "../components/common";
import { appLink, QR } from "../components/QR";
import { useBoard, useJoin } from "../lib/hooks";
import { lang } from "../lib/languages";

/** A bed card to print and tape to the bed rail: the code, and QR codes for family and staff. */
export function PrintCard({ code }: { code: string }) {
  const joined = useJoin(code, "nurse");
  const { board } = useBoard(joined === "ok" ? code : undefined);
  if (joined === "missing") return <main className="page empty-state">No bed with code {code}.</main>;
  if (!board) return <div className="thinking">Loading the bed card…</div>;
  return (
    <main className="print-page">
      <div className="no-print print-bar">
        <a className="btn btn-sm btn-ghost" href={`#/station/${code}`}>
          Back
        </a>
        <button className="btn btn-primary" onClick={() => window.print()}>
          Print bed card
        </button>
      </div>
      <article className="bed-card">
        <header>
          <LogoMark size={44} />
          <div>
            <h1>{board.bedLabel}</h1>
            <p>This patient talks with HBT Board. They speak {lang(board.patientLang).name}.</p>
          </div>
        </header>
        <div className="card-code">
          <span>Bed code</span>
          <strong>{code.split("").join(" ")}</strong>
        </div>
        <div className="card-qrs">
          <figure>
            <QR value={appLink(`/family/${code}`)} size={180} label="QR code for the family view" />
            <figcaption>
              <strong>Family</strong>
              Scan to read their messages and send one back. It's read aloud in their language.
            </figcaption>
          </figure>
          <figure>
            <QR value={appLink(`/station/${code}`)} size={180} label="QR code to add this bed to a nurse station" />
            <figcaption>
              <strong>Nurses and doctors</strong>
              Scan to add this bed to your nurse station.
            </figcaption>
          </figure>
        </div>
        <footer>Keep the tablet on its charger. If the screen shows the home page, tap "Back to the board".</footer>
      </article>
    </main>
  );
}
