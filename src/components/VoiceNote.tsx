import { useEffect, useRef, useState } from "react";

const MAX_CHARS = 390_000; // stays under the server's limit for one message

function pickType(): string {
  const types = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"];
  return typeof MediaRecorder !== "undefined" ? (types.find((t) => MediaRecorder.isTypeSupported?.(t)) ?? "") : "";
}

/** Record a short voice note, listen back, then send. Audio is compressed small enough to travel
 *  with the message; nothing is uploaded until "Send" is pressed. */
export function VoiceRecorder({ maxS, onSend, disabled }: { maxS: number; onSend: (audio: string, seconds: number) => Promise<void>; disabled?: boolean }) {
  const [state, setState] = useState<"idle" | "recording" | "ready" | "sending">("idle");
  const [secs, setSecs] = useState(0);
  const [clip, setClip] = useState<{ url: string; data: string; s: number } | null>(null);
  const [error, setError] = useState("");
  const rec = useRef<MediaRecorder | null>(null);
  const started = useRef(0);

  useEffect(() => {
    if (state !== "recording") return;
    const id = window.setInterval(() => {
      const s = Math.floor((Date.now() - started.current) / 1000);
      setSecs(s);
      if (s >= maxS) rec.current?.stop();
    }, 250);
    return () => window.clearInterval(id);
  }, [state, maxS]);

  useEffect(() => () => rec.current?.stream.getTracks().forEach((t) => t.stop()), []);

  async function start() {
    setError("");
    const type = pickType();
    if (!type || !navigator.mediaDevices?.getUserMedia) return setError("This browser can't record audio. Try Chrome or Safari.");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      return setError("The microphone is blocked. Allow it in the browser and try again.");
    }
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 24_000 });
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: type.split(";")[0] });
      const s = Math.max(1, Math.round((Date.now() - started.current) / 1000));
      const fr = new FileReader();
      fr.onload = () => {
        const data = String(fr.result);
        if (data.length > MAX_CHARS) {
          setState("idle");
          return setError("That recording is too long to send. Try a shorter one.");
        }
        setClip({ url: URL.createObjectURL(blob), data, s });
        setState("ready");
      };
      fr.readAsDataURL(blob);
    };
    rec.current = r;
    started.current = Date.now();
    setSecs(0);
    r.start();
    setState("recording");
  }

  return (
    <div className="voice-rec">
      {state === "idle" && (
        <button type="button" className="btn" onClick={() => void start()} disabled={disabled}>
          <span aria-hidden="true">🎙️</span> Record a voice note
        </button>
      )}
      {state === "recording" && (
        <>
          <span className="rec-dot" aria-hidden="true" />
          <span role="status">
            Recording… {secs} s of {maxS}
          </span>
          <button type="button" className="btn btn-primary" onClick={() => rec.current?.stop()}>
            Stop
          </button>
        </>
      )}
      {(state === "ready" || state === "sending") && clip && (
        <>
          <audio controls src={clip.url} />
          <button
            type="button"
            className="btn btn-primary"
            disabled={state === "sending"}
            onClick={() => {
              setState("sending");
              void onSend(clip.data, clip.s).then(() => {
                setClip(null);
                setState("idle");
              });
            }}
          >
            {state === "sending" ? "Sending…" : "Send voice note"}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => (setClip(null), setState("idle"))} disabled={state === "sending"}>
            Discard
          </button>
        </>
      )}
      {error && <p role="alert" className="voice-error">{error}</p>}
      <span className="hint">Up to {maxS} seconds. Played at the bedside and kept with this bed's messages.</span>
    </div>
  );
}

/** Play a voice note once (used at the bedside when one arrives). */
export function playVoice(data: string) {
  try {
    void new Audio(data).play().catch(() => undefined);
  } catch {
    /* no audio: the Play button is still there */
  }
}
