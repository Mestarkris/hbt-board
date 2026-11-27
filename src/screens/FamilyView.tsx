import { useEffect, useRef, useState } from "react";
import { Family } from "../characters/Characters";
import { DemoBadge, langLabel, Logo, SourceBadge, timeAgo, useShownSince } from "../components/common";
import { translateReply } from "../lib/ai";
import { useBoard, useJoin, useMessages } from "../lib/hooks";
import { lang } from "../lib/languages";
import { store } from "../lib/store";

const KIND = ["We love you.", "I'm coming to see you today.", "Rest well. We're praying for you.", "Everyone at home is fine."];

export function FamilyView({ code }: { code: string }) {
  const joined = useJoin(code, "family");
  const { board, loading } = useBoard(joined === "ok" ? code : undefined);
  const msgs = useMessages(joined === "ok" ? code : undefined);
  const shownSince = useShownSince();
  const [name, setName] = useState(() => localStorage.getItem("hbt:famname") || "");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [msgs.length]);
  useEffect(() => {
    try {
      localStorage.setItem("hbt:famname", name);
    } catch {
      /* ignore */
    }
  }, [name]);

  if (joined === "missing" || (!loading && !board && joined === "ok")) {
    return (
      <main className="page empty-state">
        <Family size={140} mood="worried" />
        <h1 style={{ fontSize: "1.6rem" }}>That code didn't match a bed</h1>
        <p>Ask the nurse for the six-letter code on the bedside board.</p>
        <a className="btn" href="#/">
          Back
        </a>
      </main>
    );
  }
  if (!board) return <div className="thinking">Opening…</div>;

  async function send(t: string) {
    if (!board || !t.trim()) return;
    setSending(true);
    try {
      // Family write in the patient's language; the care team gets a translation.
      const tr = await translateReply(t.trim(), board.patientLang, board.staffLang);
      await store.addMessage(code, {
        author: "family",
        authorName: name.trim() || undefined,
        original: tr.text,
        originalLang: board.staffLang,
        translated: t.trim(),
        translatedLang: board.patientLang,
        urgent: false,
        source: tr.source,
        routeReason: tr.route.reason,
      });
      setText((cur) => (cur.trim() === t.trim() ? "" : cur));
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <header className="topbar">
        <Logo />
        <div className="grow">
          <div className="who">Family · {board.patientName || board.bedLabel}</div>
          <div className="sub">Messages are read aloud at the bedside in {lang(board.patientLang).name}</div>
        </div>
        <DemoBadge />
      </header>
      <main className="page" style={{ maxWidth: 760 }}>
        <div className="log">
          {msgs.length === 0 && (
            <div className="empty-state">
              <Family size={130} />
              <p>When {board.patientName || "your relative"} sends a message, it shows here. Send them one below.</p>
            </div>
          )}
          {msgs.map((m) => {
            // Family read in the patient's language.
            const t = m.author === "patient" ? m.original : m.translated;
            return (
              <article key={m.id} className={`msg${m.urgent ? " urgent" : ""}${m.author === "nurse" ? " from-staff" : ""}${m.author === "family" ? " from-family" : ""}${m.createdAt > shownSince ? " fresh" : ""}`}>
                <div className="meta">
                  <strong>{m.author === "patient" ? board.patientName || "Patient" : m.authorName || (m.author === "nurse" ? "Nurse" : "Family")}</strong>
                  <span>{timeAgo(m.createdAt)}</span>
                  {m.urgent && <span className="badge badge-urgent">Urgent</span>}
                  <SourceBadge source={m.source} />
                </div>
                <p className="main" lang={board.patientLang}>
                  {t}
                </p>
                {m.author === "patient" && m.status === "coming" && <p className="why">A nurse responded.</p>}
              </article>
            );
          })}
          <div ref={endRef} />
        </div>

        <div className="panel" style={{ marginTop: "1rem" }}>
          <div className="field">
            <label htmlFor="fname">Your name</label>
            <input id="fname" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Mama Ngozi" />
          </div>
          <form
            className="composer"
            style={{ marginTop: 0 }}
            onSubmit={(e) => {
              e.preventDefault();
              void send(text);
            }}
          >
            <label className="sr-only" htmlFor="ftext">
              Message
            </label>
            <input id="ftext" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={`Write in ${langLabel(board.patientLang)}`} />
            <button className="btn btn-primary" disabled={sending || !text.trim()}>
              {sending ? "Sending…" : "Send"}
            </button>
          </form>
          <div className="quick-replies">
            {KIND.map((k) => (
              <button key={k} className="btn btn-sm" onClick={() => void send(k)} disabled={sending}>
                {k}
              </button>
            ))}
          </div>
        </div>
      </main>
    </>
  );
}
