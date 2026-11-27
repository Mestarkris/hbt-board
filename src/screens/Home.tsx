import { useState } from "react";
import { Family, Nurse, Patient } from "../characters/Characters";
import { DemoBadge, Logo } from "../components/common";
import { go } from "../lib/device";
import { normaliseCode } from "../lib/store";

export function Home() {
  const [famCode, setFamCode] = useState("");
  const [nurseCode, setNurseCode] = useState("");

  return (
    <>
      <header className="topbar">
        <Logo />
        <div className="grow" />
        <DemoBadge />
        <a className="btn btn-sm btn-ghost" href="#/station">
          Nurse station
        </a>
      </header>

      <main className="page">
        <section className="hero">
          <div>
            <h1>Two taps, and the nurse knows.</h1>
            <p className="lede">
              HBT Board gives patients who can't speak — on a ventilator, after a stroke, too weak to talk — a way to
              tell nurses and family exactly what they need, in their own language. The AI runs privately on the bedside
              device, and switches to the cloud when it has to.
            </p>
            <div className="actions">
              <button className="btn btn-primary" onClick={() => go("/setup")}>
                Set up a bedside board
              </button>
              <button className="btn" onClick={() => go("/station")}>
                Open the nurse station
              </button>
            </div>
          </div>

          <div className="hero-art" aria-hidden="true">
            <div className="bubble">
              <div className="taps">
                <span>📍 Chest 7/10</span>
                <span>🧑‍⚕️ Nurse</span>
              </div>
              "I have strong pain in my chest. Please call the nurse."
              <small>Composed on this device · sent to the nurse station</small>
            </div>
            <Patient size={360} mood="worried" />
            <Nurse size={120} className="nurse" mood="calm" />
          </div>
        </section>

        <section aria-labelledby="who">
          <h2 id="who">Who is using this screen?</h2>
          <div className="roles">
            <div className="role">
              <div className="art">
                <Patient size={150} mood="calm" />
              </div>
              <div>
                <h3>Patient bedside</h3>
                <p>Big picture tiles, a pain map, and yes/no buttons. Works with one switch for patients who can barely move.</p>
              </div>
              <button className="btn btn-primary" onClick={() => go("/setup")}>
                Set up a bed
              </button>
            </div>

            <div className="role">
              <div className="art">
                <Nurse size={80} />
              </div>
              <div>
                <h3>Nurse or doctor</h3>
                <p>Every bed on one screen. Urgent calls rise to the top, and replies are translated and read aloud at the bedside.</p>
              </div>
              <form
                className="join"
                onSubmit={(e) => {
                  e.preventDefault();
                  go(nurseCode.length === 6 ? `/station/${nurseCode}` : "/station");
                }}
              >
                <label className="sr-only" htmlFor="nurse-code">
                  Bed code
                </label>
                <input
                  id="nurse-code"
                  className="input"
                  placeholder="Bed code"
                  value={nurseCode}
                  onChange={(e) => setNurseCode(normaliseCode(e.target.value))}
                  autoComplete="off"
                />
                <button className="btn">Open</button>
              </form>
            </div>

            <div className="role">
              <div className="art">
                <Family size={78} />
              </div>
              <div>
                <h3>Family</h3>
                <p>Follow what your relative is saying and send them a message from anywhere. It's read aloud in their language.</p>
              </div>
              <form
                className="join"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (famCode.length === 6) go(`/family/${famCode}`);
                }}
              >
                <label className="sr-only" htmlFor="fam-code">
                  Family code
                </label>
                <input
                  id="fam-code"
                  className="input"
                  placeholder="Family code"
                  value={famCode}
                  onChange={(e) => setFamCode(normaliseCode(e.target.value))}
                  autoComplete="off"
                />
                <button className="btn" disabled={famCode.length !== 6}>
                  Join
                </button>
              </form>
            </div>
          </div>
        </section>

        <section className="how" aria-labelledby="how-title">
          <h2 id="how-title" className="sr-only">
            How it works
          </h2>
          <ol>
            <li>
              <h3>Tap what you mean</h3>
              <p>Pick two or three tiles: a need, a feeling, where it hurts. No typing, no spelling.</p>
            </li>
            <li>
              <h3>AI says it properly</h3>
              <p>Gemini Nano turns the taps into a clear sentence on the device. Languages it can't handle go to the cloud.</p>
            </li>
            <li>
              <h3>Nobody misses it</h3>
              <p>The message lands at the nurse station, is saved for the next shift, and syncs when Wi-Fi comes back.</p>
            </li>
          </ol>
        </section>
      </main>
    </>
  );
}
