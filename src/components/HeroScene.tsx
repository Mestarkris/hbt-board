import { Fragment, useEffect, useRef, useState } from "react";
import { Nurse, Patient } from "../characters/Characters";

// The home-page hero tells the product in one loop, in the order it really happens:
// the patient taps two tiles, the chips appear, the AI writes the sentence, it flies to the
// nurse, the nurse answers, the patient relaxes. Pauses when off screen or in a background
// tab; with reduced motion it shows the finished story as a still picture.

const SENTENCE = `"I have strong pain in my chest. Please call the nurse."`;
const WORDS = SENTENCE.split(" ");

// step → when it starts (ms from the loop start)
const STEPS = [
  { at: 0 }, // 0 rest: empty
  { at: 700 }, // 1 first tap: Chest 7/10
  { at: 1500 }, // 2 second tap: Nurse
  { at: 2300 }, // 3 AI composing
  { at: 3200 }, // 4 sentence written
  { at: 4700 }, // 5 sent: flies to the nurse
  { at: 5400 }, // 6 nurse heard it, answers
  { at: 6300 }, // 7 patient relieved
  { at: 11200 }, // 8 fade out
];
const LOOP_MS = 11900;
const FINAL = 7;

function prefersReduced() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function HeroScene() {
  const [reduced] = useState(prefersReduced);
  const [step, setStep] = useState(reduced ? FINAL : 0);
  const root = useRef<HTMLDivElement>(null);
  const flyer = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (reduced) return;
    const el = root.current;
    if (!el) return;
    let timers: number[] = [];
    let running = false;
    let onScreen = false;

    const stop = () => {
      timers.forEach(clearTimeout);
      timers = [];
      running = false;
    };
    const loop = () => {
      STEPS.forEach((s, i) => timers.push(window.setTimeout(() => setStep(i), s.at)));
      timers.push(window.setTimeout(loop, LOOP_MS));
    };
    const sync = () => {
      const want = onScreen && document.visibilityState === "visible";
      if (want && !running) {
        running = true;
        setStep(0);
        timers.push(window.setTimeout(loop, 250));
      } else if (!want && running) {
        stop();
      }
    };
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      sync();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", sync);
    return () => {
      stop();
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [reduced]);

  // Step 5: the message travels from the tablet to the nurse's call-light badge.
  useEffect(() => {
    if (step !== 5 || reduced) return;
    const el = root.current;
    const dot = flyer.current;
    const from = el?.querySelector(".tablet")?.getBoundingClientRect();
    const to = el?.querySelector(".nurse .badge-light")?.getBoundingClientRect();
    if (!el || !dot || !from || !to || typeof dot.animate !== "function") return;
    const box = el.getBoundingClientRect();
    const x0 = from.left + from.width / 2 - box.left;
    const y0 = from.top + from.height / 2 - box.top;
    const x1 = to.left + to.width / 2 - box.left;
    const y1 = to.top + to.height / 2 - box.top;
    const lift = Math.min(y0, y1) - 70;
    const a = dot.animate(
      [
        { transform: `translate(${x0}px, ${y0}px) scale(0.6)`, opacity: 0 },
        { transform: `translate(${x0}px, ${y0}px) scale(1)`, opacity: 1, offset: 0.12 },
        { transform: `translate(${(x0 + x1) / 2}px, ${lift}px) scale(1.1)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${x1}px, ${y1}px) scale(0.7)`, opacity: 1, offset: 0.95 },
        { transform: `translate(${x1}px, ${y1}px) scale(0.4)`, opacity: 0 },
      ],
      { duration: 720, easing: "cubic-bezier(0.77, 0, 0.175, 1)", fill: "forwards" },
    );
    return () => a.cancel();
  }, [step, reduced]);

  const patientMood = step >= 7 ? "relieved" : "worried";
  const tap = step === 1 ? "a" : step === 2 ? "b" : undefined;

  return (
    <div
      ref={root}
      className="hero-art hero-scene"
      aria-hidden="true"
      data-step={step}
      data-tap={tap}
      data-static={reduced || undefined}
    >
      <div className={`bubble${step >= 1 && step < 8 ? " on" : ""}`}>
        <div className="taps">
          <span className={step >= 1 && step < 8 ? "on" : ""}>📍 Chest 7/10</span>
          <span className={step >= 2 && step < 8 ? "on" : ""}>🧑‍⚕️ Nurse</span>
        </div>
        <div className="said">
          <span className={`typing${step === 3 ? " on" : ""}`}>
            <i />
            <i />
            <i />
          </span>
          <span className="words">
            {WORDS.map((w, i) => (
              <Fragment key={i}>
                <span className={step >= 4 && step < 8 ? "on" : ""} style={{ transitionDelay: step >= 4 && step < 8 ? `${i * 45}ms` : "0ms" }}>
                  {w}
                </span>{" "}
              </Fragment>
            ))}
          </span>
        </div>
        <small className="foot">
          <span className={step >= 3 && step < 6 ? "on" : ""}>Writing it on this device…</span>
          <span className={step >= 6 && step < 8 ? "on" : ""}>Composed on this device · sent to the nurse station ✓</span>
        </small>
      </div>

      <Patient size={360} mood={patientMood} alive />

      <div className={`nurse-wrap${step >= 6 && step < 8 ? " heard" : ""}`}>
        <div className={`reply${step >= 6 && step < 8 ? " on" : ""}`}>On my way</div>
        <Nurse size={120} className="nurse" mood={step >= 6 && step < 8 ? "speaking" : "calm"} alive />
      </div>

      <span ref={flyer} className="flyer" />
    </div>
  );
}
