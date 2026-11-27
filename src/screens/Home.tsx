import { useEffect, useRef, useState } from "react";
import type React from "react";
import { Family, Nurse, Patient } from "../characters/Characters";
import { DemoBadge, Logo } from "../components/common";
import { HeroScene } from "../components/HeroScene";
import { forgetBed, go, rememberedBed } from "../lib/device";
import { normaliseCode } from "../lib/store";

export function Home() {
  const [famCode, setFamCode] = useState("");
  const [nurseCode, setNurseCode] = useState("");
  const [bedCode, setBedCode] = useState("");
  const [bed, setBed] = useState(rememberedBed);
  const roles = useRef<HTMLDivElement>(null);

  // Each role card plays its little scene once, when the cards first scroll into view.
  useEffect(() => {
    const el = roles.current;
    if (!el || typeof IntersectionObserver !== "function") return;
    let timer = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          el.classList.add("play");
          io.disconnect();
          // Drop the class once it has played, so a hover later doesn't replay it on mouse-out.
          timer = window.setTimeout(() => el.classList.remove("play"), 4200);
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      clearTimeout(timer);
    };
  }, []);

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
        {bed && (
          <section className="back-to-bed" aria-label="This tablet's bedside board">
            <Patient size={96} mood="calm" />
            <div className="text">
              <strong>This tablet is {bed.label}'s bedside board.</strong>
              <span>Tap the button to go back to the picture board.</span>
            </div>
            <button className="btn btn-call" onClick={() => go(`/bed/${bed.code}`)} autoFocus>
              Back to the board
            </button>
            <button
              className="btn btn-sm btn-ghost forget"
              onClick={() => {
                forgetBed();
                setBed(null);
              }}
            >
              Not this bed? Forget it
            </button>
          </section>
        )}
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

          <HeroScene />
        </section>

        <section aria-labelledby="who">
          <h2 id="who">Who is using this screen?</h2>
          <div className="roles" ref={roles}>
            <div className="role" style={{ "--i": 0 } as React.CSSProperties}>
              <div className="art">
                <Patient size={150} mood="calm" alive />
              </div>
              <div>
                <h3>Patient bedside</h3>
                <p>Big picture tiles, a pain map, and yes/no buttons. Works with one switch for patients who can barely move.</p>
              </div>
              <div className="role-actions">
                <form
                  className="join"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (bedCode.length === 6) go(`/bed/${bedCode}`);
                  }}
                >
                  <label className="sr-only" htmlFor="bed-code">
                    Bed code
                  </label>
                  <input
                    id="bed-code"
                    className="input"
                    placeholder="Bed code"
                    value={bedCode}
                    onChange={(e) => setBedCode(normaliseCode(e.target.value))}
                    autoComplete="off"
                  />
                  <button className="btn" disabled={bedCode.length !== 6} aria-label="Open bedside board">
                    Open
                  </button>
                </form>
                <button className="btn btn-primary" onClick={() => go("/setup")}>
                  Set up a new bed
                </button>
              </div>
            </div>

            <div className="role" style={{ "--i": 1 } as React.CSSProperties}>
              <div className="art">
                <Nurse size={80} alive />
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

            <div className="role" style={{ "--i": 2 } as React.CSSProperties}>
              <div className="art">
                <Family size={78} alive />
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
