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
