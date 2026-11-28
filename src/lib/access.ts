// Ways in for patients who can't tap cleanly or at all:
//  - useHoldToSelect: a tile only counts after a steady press, so tremor and stray taps are ignored.
//  - useBlinkSwitch: a long, deliberate blink seen by the tablet camera acts as the scanning switch.
// Both work alongside switch scanning (common.tsx), which they drive or complement.

import { useEffect, useRef, useState, type RefObject } from "react";

const TARGET = "button, [role=button]";

/** Fire a click that the hold filter lets through (detail 0, like a keyboard or switch press). */
function fire(el: Element) {
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window, detail: 0 }));
}

/**
 * Hold to select. While enabled, ordinary taps inside `root` do nothing; resting a finger on a
 * button for `ms` selects it, with a filling bar showing progress. Keyboard, switch-scanning and
 * blink selections (click events with detail 0) always pass. Elements inside [data-no-hold]
 * (the carer's settings panel) keep normal taps.
 */
export function useHoldToSelect(enabled: boolean, ms: number, root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!enabled || !el) return;
    let timer = 0;
    let target: HTMLElement | null = null;
    let start = { x: 0, y: 0 };

    const reset = () => {
      window.clearTimeout(timer);
      if (target) {
        target.classList.remove("holding");
        target.style.removeProperty("--hold-ms");
      }
      target = null;
    };
    const holdable = (t: EventTarget | null) => {
      const b = (t as Element | null)?.closest?.<HTMLElement>(TARGET);
      if (!b || !el.contains(b) || b.closest("[data-no-hold]") || (b as HTMLButtonElement).disabled) return null;
      return b;
    };
    const down = (e: PointerEvent) => {
      const b = holdable(e.target);
      if (!b) return;
      reset();
      target = b;
      start = { x: e.clientX, y: e.clientY };
      b.style.setProperty("--hold-ms", `${ms}ms`);
      b.classList.add("holding");
      timer = window.setTimeout(() => {
        if (target !== b) return;
        reset();
        navigator.vibrate?.(40);
        fire(b);
      }, ms);
    };
    const move = (e: PointerEvent) => {
      // A slide of more than a finger-width is a scroll or a slip, not a hold.
      if (target && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 24) reset();
    };
    const click = (e: MouseEvent) => {
      if (e.detail === 0) return; // keyboard, switch scanning, blink, or our own hold
      if (!holdable(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
    };

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", reset);
    el.addEventListener("pointercancel", reset);
    el.addEventListener("click", click, true);
    return () => {
      reset();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", reset);
      el.removeEventListener("pointercancel", reset);
      el.removeEventListener("click", click, true);
    };
  }, [enabled, ms, root]);
}

export type BlinkStatus = "off" | "loading" | "no-camera" | "error" | "no-face" | "watching" | "closed";

/**
 * Blink switch. Watches the front camera on this device only (no video is stored or sent) with
 * MediaPipe Face Landmarker, and calls onBlink when both eyes stay closed for `holdMs`.
 * Normal quick blinks are far shorter, so they are ignored.
 */
export function useBlinkSwitch(enabled: boolean, holdMs: number, onBlink: () => void) {
  const [status, setStatus] = useState<BlinkStatus>("off");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cb = useRef(onBlink);
  cb.current = onBlink;

  useEffect(() => {
    if (!enabled) {
      setStatus("off");
      return;
    }
    let stopped = false;
    let raf = 0;
    let stream: MediaStream | null = null;
    let landmarker: { detectForVideo: (v: HTMLVideoElement, t: number) => { faceBlendshapes?: { categories: { categoryName: string; score: number }[] }[] }; close: () => void } | null = null;

    (async () => {
      setStatus("loading");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 320, height: 240 }, audio: false });
      } catch {
        if (!stopped) setStatus("no-camera");
        return;
      }
      try {
        const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
        const base = import.meta.env.BASE_URL;
        const files = await FilesetResolver.forVisionTasks(`${base}mediapipe/wasm`);
        landmarker = await FaceLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: `${base}mediapipe/face_landmarker.task`, delegate: "CPU" },
          outputFaceBlendshapes: true,
          runningMode: "VIDEO",
          numFaces: 1,
        });
      } catch (e) {
        console.warn("[HBT] blink switch failed to start", e);
        if (!stopped) setStatus("error");
        return;
      }
      if (stopped) return;
      const video = videoRef.current ?? document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play().catch(() => undefined);

      let closedSince = 0;
      let firedThisBlink = false;
      let last = 0;
      let lastStatus: BlinkStatus = "loading";
      const set = (s: BlinkStatus) => {
        if (s !== lastStatus) setStatus((lastStatus = s));
      };
      const loop = (now: number) => {
        if (stopped) return;
        raf = requestAnimationFrame(loop);
        if (now - last < 66 || video.readyState < 2) return; // ~15 checks a second is plenty
        last = now;
        const res = landmarker!.detectForVideo(video, now);
        const cats = res.faceBlendshapes?.[0]?.categories;
        if (!cats) {
          closedSince = 0;
          firedThisBlink = false;
          set("no-face");
          return;
        }
        const score = (n: string) => cats.find((c) => c.categoryName === n)?.score ?? 0;
        const closed = score("eyeBlinkLeft") > 0.5 && score("eyeBlinkRight") > 0.5;
        if (!closed) {
          closedSince = 0;
          firedThisBlink = false;
          set("watching");
          return;
        }
        set("closed");
        if (!closedSince) closedSince = now;
        if (!firedThisBlink && now - closedSince >= holdMs) {
          firedThisBlink = true; // one selection per blink, however long the eyes stay shut
          cb.current();
        }
      };
      raf = requestAnimationFrame(loop);
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      landmarker?.close();
    };
  }, [enabled, holdMs]);

  return { status, videoRef };
}

/** Press the scanning switch, exactly as a Space key or a physical switch would. */
export function pressSwitch() {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true }));
}

export type PointerStatus = "off" | "loading" | "no-camera" | "error" | "no-face" | "tracking";

const PRESSABLE = "button:not([disabled]), [role=button], [role=tab], a[href], .key";

/**
 * Head pointer. The front camera follows the nose (and, a little, the eyes) with MediaPipe Face
 * Landmarker, on this device only. A pointer moves on screen; resting it on a button for
 * `dwellMs` presses it. For patients who can move their head but not their hands.
 */
export function useHeadPointer(enabled: boolean, dwellMs: number) {
  const [status, setStatus] = useState<PointerStatus>("off");
  const recenter = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!enabled) {
      setStatus("off");
      return;
    }
    let stopped = false;
    let raf = 0;
    let stream: MediaStream | null = null;
    let landmarker: { detectForVideo: (v: HTMLVideoElement, t: number) => { faceLandmarks?: { x: number; y: number }[][] }; close: () => void } | null = null;
    const cursor = document.createElement("div");
    cursor.className = "head-cursor";
    cursor.setAttribute("aria-hidden", "true");
    cursor.style.display = "none";
    document.body.appendChild(cursor);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;

    (async () => {
      setStatus("loading");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 320, height: 240 }, audio: false });
      } catch {
        if (!stopped) setStatus("no-camera");
        return;
      }
      try {
        const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
        const base = import.meta.env.BASE_URL;
        const files = await FilesetResolver.forVisionTasks(`${base}mediapipe/wasm`);
        landmarker = await FaceLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: `${base}mediapipe/face_landmarker.task`, delegate: "CPU" },
          runningMode: "VIDEO",
          numFaces: 1,
        });
      } catch (e) {
        console.warn("[HBT] head pointer failed to start", e);
        if (!stopped) setStatus("error");
        return;
      }
      if (stopped) return;
      video.srcObject = stream;
      await video.play().catch(() => undefined);

      // The resting position is learned from the first second of frames, and again on "Centre".
      let centre: { x: number; y: number } | null = null;
      let samples: { x: number; y: number }[] = [];
      recenter.current = () => {
        centre = null;
        samples = [];
      };
      let px = innerWidth / 2;
      let py = innerHeight / 2;
      let target: Element | null = null;
      let since = 0;
      let cooldownUntil = 0;
      let last = 0;
      let lastStatus: PointerStatus = "loading";
      const set = (s: PointerStatus) => {
        if (s !== lastStatus) setStatus((lastStatus = s));
      };

      const loop = (now: number) => {
        if (stopped) return;
        raf = requestAnimationFrame(loop);
        if (now - last < 66 || video.readyState < 2) return; // ~15 checks a second, as for the blink switch
        last = now;
        const lm = landmarker!.detectForVideo(video, now).faceLandmarks?.[0];
        if (!lm) {
          cursor.style.display = "none";
          target = null;
          set("no-face");
          return;
        }
        set("tracking");
        // Nose tip, nudged by where the irises sit between the eye corners.
        const nose = lm[1];
        const eye = (iris: number, a: number, b: number) => (lm[iris].x - (lm[a].x + lm[b].x) / 2) / Math.abs(lm[b].x - lm[a].x || 1);
        const gaze = lm.length > 473 ? (eye(468, 33, 133) + eye(473, 362, 263)) / 2 : 0;
        const p = { x: nose.x + gaze * 0.03, y: nose.y };
        if (!centre) {
          samples.push(p);
          if (samples.length < 15) return;
          centre = { x: samples.reduce((s, q) => s + q.x, 0) / samples.length, y: samples.reduce((s, q) => s + q.y, 0) / samples.length };
        }
        // The camera image is mirrored: moving the head to the patient's right moves the nose left.
        const tx = innerWidth / 2 + (centre.x - p.x) * innerWidth * 5;
        const ty = innerHeight / 2 + (p.y - centre.y) * innerHeight * 7;
        px += (Math.min(Math.max(tx, 4), innerWidth - 4) - px) * 0.35;
        py += (Math.min(Math.max(ty, 4), innerHeight - 4) - py) * 0.35;
        cursor.style.display = "block";
        cursor.style.transform = `translate(${px}px, ${py}px)`;

        const el = document.elementFromPoint(px, py)?.closest(PRESSABLE) ?? null;
        if (el !== target) {
          target?.classList.remove("dwell");
          target = el;
          since = now;
          el?.classList.add("dwell");
        }
        const progress = target && now > cooldownUntil ? Math.min(1, (now - since) / dwellMs) : 0;
        cursor.style.setProperty("--p", String(progress));
        if (target && progress >= 1) {
          // A pointerdown first, so it counts as activity (stops an auto-send countdown).
          target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
          target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
          navigator.vibrate?.(30);
          cooldownUntil = now + 900;
          since = now + 900;
        }
      };
      raf = requestAnimationFrame(loop);
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      landmarker?.close();
      cursor.remove();
      document.querySelectorAll(".dwell").forEach((e) => e.classList.remove("dwell"));
    };
  }, [enabled, dwellMs]);

  return { status, recenter: () => recenter.current() };
}
