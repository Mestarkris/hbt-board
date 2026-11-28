import { useEffect, useMemo, useRef, useState } from "react";
import { Nurse } from "../characters/Characters";
import { PainTrend, painPoints, painSummary } from "../components/PainTrend";
import { TileEditor } from "../components/TileEditor";
import { calls, ResponseReport } from "../components/ResponseReport";
import { downloadFhir } from "../lib/fhir";
import { AIDetails, DemoBadge, langLabel, Logo, SettingsDrawer, SourceBadge, timeAgo, useShownSince } from "../components/common";
import { handoverSummary, translateReply, type AISource } from "../lib/ai";
import { alarmTone, chime, go, usePrefs } from "../lib/device";
import { useBoard, useJoin, useMessages, useWardSettings } from "../lib/hooks";
import { lang } from "../lib/languages";
import { normaliseCode, store, type Board, type Message, type Status } from "../lib/store";

const KEY = "hbt:station";
const loadBeds = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
};

/** Re-render every few seconds so "stopped halfway" appears without new data arriving. */
function useNow(ms = 5000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

/** The patient's half-built message: live while they tap, amber once they've stopped. */
function useDraft(board: Board | null): null | { taps: string[]; stalled: boolean; since: number } {
  const settings = useWardSettings();
  const now = useNow();
  const d = board?.draft;
  if (!d || !d.taps.length) return null;
  return { taps: d.taps, since: d.at, stalled: now - d.at > settings.draft_stalled_s * 1000 };
}

function DraftNote({ draft, name, compact }: { draft: NonNullable<ReturnType<typeof useDraft>>; name: string; compact?: boolean }) {
  return (
    <span className={`draft${draft.stalled ? " stalled" : ""}${compact ? " compact" : ""}`} role="status">
      <strong>{draft.stalled ? `${name} stopped halfway` : `${name} is writing`}</strong>
      {compact ? " " : ": "}
      {draft.taps.join(" + ")}
      {draft.stalled && !compact && <> · {timeAgo(draft.since)}. Go and check on them.</>}
    </span>
  );
}

/** The bedside tablet's health: battery, and whether it has stopped checking in. */
function useTablet(board: Board | null) {
  const settings = useWardSettings();
  const now = useNow();
  const s = board?.seen;
  if (!s) return null; // never checked in (older board, or not opened on a tablet yet)
  const quiet = now - s.at > settings.tablet_quiet_s * 1000;
  const low = s.battery !== null && s.charging === false && s.battery <= settings.battery_low;
  return { ...s, quiet, low };
}

function TabletNote({ tablet, compact }: { tablet: NonNullable<ReturnType<typeof useTablet>>; compact?: boolean }) {
  if (tablet.quiet) {
    return (
      <span className="tablet-note quiet" role="alert">
        <strong>Tablet has gone quiet</strong>
        {compact ? ` · ${timeAgo(tablet.at)}` : <> · last heard {timeAgo(tablet.at)}. The battery may be flat or it's offline. Check on the patient.</>}
      </span>
    );
  }
  if (tablet.low) {
    return (
      <span className="tablet-note low" role="status">
        <strong>Tablet battery {Math.round(tablet.battery! * 100)}%</strong>
        {compact ? "" : ". Plug it in on your next visit."}
      </span>
    );
  }
  return null;
}

function BatteryChip({ tablet }: { tablet: NonNullable<ReturnType<typeof useTablet>> }) {
  if (tablet.quiet || tablet.battery === null) return null;
  return (
    <small className={`battery-chip${tablet.low ? " low" : ""}`} title={tablet.charging ? "Charging" : "On battery"}>
      {tablet.charging ? "⚡ " : ""}
      {Math.round(tablet.battery * 100)}%
    </small>
  );
}

const QUICK_REPLIES = ["I'm coming now.", "Please wait 5 minutes, I'm coming.", "Yes.", "No.", "Your family is on the way.", "Try to rest. You are safe."];

export function Station({ add }: { add?: string }) {
  const [prefs, setPrefs] = usePrefs();
  const [drawer, setDrawer] = useState(false);
  const [beds, setBeds] = useState<string[]>(loadBeds);
  const [selected, setSelected] = useState<string | null>(add ?? beds[0] ?? null);
  const [code, setCode] = useState("");
  const [nurseName, setNurseName] = useState(() => localStorage.getItem("hbt:nurse") || "");

  useEffect(() => {
    if (add) setBeds((b) => (b.includes(add) ? b : [...b, add]));
    if (add) setSelected(add);
  }, [add]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(beds));
      localStorage.setItem("hbt:nurse", nurseName);
    } catch {
      /* ignore */
    }
  }, [beds, nurseName]);

  const [alerts, setAlerts] = useState<Record<string, number>>({});
  const [report, setReport] = useState(false);
  // Urgent calls nobody has answered in time, per bed. Shown at the top of every station; a
  // station marked as the charge nurse's also rings until someone answers.
  const [overdue, setOverdue] = useState<Record<string, Escalation | null>>({});
  const [charge, setCharge] = useState(() => localStorage.getItem("hbt:charge") === "1");
  useEffect(() => {
    try {
      localStorage.setItem("hbt:charge", charge ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [charge]);
  const escalations = Object.entries(overdue).filter((e): e is [string, Escalation] => !!e[1]);
  const ringing = charge && escalations.length > 0;
  useEffect(() => {
    if (!ringing) return;
    alarmTone();
    const id = window.setInterval(alarmTone, 15_000);
    return () => window.clearInterval(id);
  }, [ringing]);

  return (
    <>
      <header className="topbar">
        <Logo />
        <div className="grow">
          <div className="who">Nurse station</div>
          <div className="sub">{beds.length === 1 ? "1 bed" : `${beds.length} beds`}</div>
        </div>
        <DemoBadge />
        <button className="btn btn-sm" aria-expanded={report} onClick={() => setReport((r) => !r)}>
          Response times
        </button>
        <button className="btn btn-sm" onClick={() => setDrawer(true)}>
          Display
        </button>
      </header>
      {escalations.length > 0 && (
        <div className="escalation" role="alert">
          {escalations.map(([c, e]) => (
            <div key={c} className="esc-row">
              <span>
                <strong>
                  Escalated: {e.bed}, urgent call unanswered for {Math.floor(e.waitingS / 60)} min {e.waitingS % 60} s.
                </strong>{" "}
                "{e.text}"{charge ? " Charge nurse, please respond." : " The charge nurse has been alerted."}
              </span>
              <button className="btn btn-sm btn-primary" onClick={() => setSelected(c)}>
                Open bed
              </button>
            </div>
          ))}
        </div>
      )}
      {report && (
        <div className="page" style={{ paddingBottom: 0 }}>
          <ResponseReport beds={beds} onClose={() => setReport(false)} />
        </div>
      )}
      <main className="page station">
        <aside>
          <form
            className="composer"
            style={{ marginTop: 0, marginBottom: "0.8rem" }}
            onSubmit={(e) => {
              e.preventDefault();
              if (code.length !== 6) return;
              go(`/station/${code}`);
              setCode("");
            }}
          >
            <label className="sr-only" htmlFor="addbed">
              Add a bed by code
            </label>
            <input id="addbed" className="input" placeholder="Add bed code" value={code} onChange={(e) => setCode(normaliseCode(e.target.value))} />
            <button className="btn" disabled={code.length !== 6}>
              Add
            </button>
          </form>
          <div className="beds" role="list">
            {[...beds]
              .sort((a, b) => (alerts[b] ?? 0) - (alerts[a] ?? 0))
              .map((c) => (
                <BedCard
                  key={c}
                  code={c}
                  current={selected === c}
                  onSelect={() => setSelected(c)}
                  onAlert={(n) => setAlerts((a) => (a[c] === n ? a : { ...a, [c]: n }))}
                  onEscalate={(e) => setOverdue((o) => (sameEsc(o[c], e) ? o : { ...o, [c]: e }))}
                />
              ))}
          </div>
          {!beds.length && (
            <div className="empty-state">
              <Nurse size={110} />
              <p>Add a bed with the six-letter code shown on its bedside board.</p>
            </div>
          )}
        </aside>
        <section>
          {selected ? (
            <BedLog
              key={selected}
              code={selected}
              nurseName={nurseName}
              onRemove={() => {
                setBeds((b) => b.filter((x) => x !== selected));
                setSelected(null);
              }}
            />
          ) : (
            <div className="empty-state">
              <Nurse size={180} mood="relieved" />
              <h2>All quiet</h2>
              <p>Choose a bed to see its messages.</p>
            </div>
          )}
        </section>
      </main>
      <SettingsDrawer open={drawer} onClose={() => setDrawer(false)} prefs={prefs} setPrefs={setPrefs}>
        <div className="field">
          <label htmlFor="nname">Your name on replies</label>
          <input id="nname" className="input" maxLength={60} value={nurseName} onChange={(e) => setNurseName(e.target.value)} placeholder="Nurse Sam" />
        </div>
        <label className="toggle">
          <span>
            <strong>Charge nurse station</strong>
            <br />
            <small>Urgent calls left unanswered ring here with a loud alarm until someone answers</small>
          </span>
          <input type="checkbox" checked={charge} onChange={(e) => setCharge(e.target.checked)} />
        </label>
      </SettingsDrawer>
    </>
  );
}

interface Escalation {
  bed: string;
  text: string;
  waitingS: number;
}
const sameEsc = (a: Escalation | null | undefined, b: Escalation | null) =>
  (!a && !b) || (!!a && !!b && a.bed === b.bed && a.text === b.text && a.waitingS === b.waitingS);

function BedCard({
  code,
  current,
  onSelect,
  onAlert,
  onEscalate,
}: {
  code: string;
  current: boolean;
  onSelect: () => void;
  onAlert: (n: number) => void;
  onEscalate: (e: Escalation | null) => void;
}) {
  const joined = useJoin(code, "nurse");
  const { board } = useBoard(joined === "ok" ? code : undefined);
  const msgs = useMessages(joined === "ok" ? code : undefined);
  const open = calls(msgs).filter((m) => m.urgent && m.status !== "done" && m.status !== "coming");
  const settings = useWardSettings();
  const now = useNow();
  const late = open.filter((m) => !m.pending && now - m.createdAt > settings.escalate_after_s * 1000);
  const oldest = late[0];
  const esc: Escalation | null = oldest
    ? { bed: board?.bedLabel ?? code, text: oldest.translated, waitingS: Math.round((now - oldest.createdAt) / 5000) * 5 }
    : null;
  useEffect(() => onEscalate(esc), [esc?.text, esc?.waitingS, esc?.bed]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onEscalate(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  const last = [...msgs].reverse().find((m) => m.author === "patient");
  const draft = useDraft(board);
  // Chime once when a patient stops halfway through a message.
  const stalled = !!draft?.stalled;
  useEffect(() => {
    if (stalled) chime();
  }, [stalled]);
  // Chime once when the bedside tablet stops checking in.
  const tablet = useTablet(board);
  const quiet = !!tablet?.quiet;
  useEffect(() => {
    if (quiet) chime();
  }, [quiet]);

  // Chime once per new urgent message.
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const ids = new Set(open.map((m) => m.id));
    if (seen.current && [...ids].some((id) => !seen.current!.has(id))) chime();
    seen.current = ids;
    onAlert(open.length);
  }, [open.length]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <button role="listitem" className={`bed${open.length ? " alert" : ""}${esc ? " escalated" : ""}${draft?.stalled ? " stalled" : ""}${quiet ? " quiet" : ""}`} aria-current={current} onClick={onSelect}>
      <span className="top">
        <strong>{board?.bedLabel ?? (joined === "missing" ? "Unknown code" : "Loading…")}</strong>
        {open.length > 0 ? <span className="badge badge-urgent">{open.length} urgent</span> : <small>{code}</small>}
      </span>
      {tablet && <BatteryChip tablet={tablet} />}
      {tablet && <TabletNote tablet={tablet} compact />}
      {board?.patientName && <small>{board.patientName} · speaks {lang(board.patientLang).name}</small>}
      {draft ? (
        <DraftNote draft={draft} name={board?.patientName || "Patient"} compact />
      ) : (
        <span className="last">{last ? `${last.translated} · ${timeAgo(last.createdAt)}` : "No messages yet"}</span>
      )}
    </button>
  );
}

function BedLog({ code, nurseName, onRemove }: { code: string; nurseName: string; onRemove: () => void }) {
  const joined = useJoin(code, "nurse");
  const { board } = useBoard(joined === "ok" ? code : undefined);
  const shownSince = useShownSince();
  const msgs = useMessages(joined === "ok" ? code : undefined);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  // The first "On my way" or "Done" also records when the call was answered (response times).
  function setStatus(id: string, status: Status) {
    const m = msgs.find((x) => x.id === id);
    void store.setStatus(code, id, status, (status === "coming" || status === "done") && !!m && !m.respondedAt);
  }
  const [handover, setHandover] = useState<null | { loading: boolean; text?: string; source?: AISource }>(null);
  const draft = useDraft(board);
  const tablet = useTablet(board);
  const settings = useWardSettings();
  const [panel, setPanel] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [msgs.length]);

  // Mark new patient messages as seen when this log is open.
  useEffect(() => {
    msgs.filter((m) => m.author === "patient" && m.status === "new").forEach((m) => void store.setStatus(code, m.id, "seen"));
  }, [msgs, code]);

  if (joined === "missing") {
    return (
      <div className="empty-state">
        <h2>No bed with code {code}</h2>
        <button className="btn" onClick={onRemove}>
          Remove from station
        </button>
      </div>
    );
  }
  if (!board) return <div className="thinking">Loading bed…</div>;

  async function reply(t: string, status?: { id: string; status: Status }, fromBox = false, ask = false) {
    if (!board || !t.trim()) return;
    setSending(true);
    try {
      if (status) setStatus(status.id, status.status);
      const tr = await translateReply(t.trim(), board.staffLang, board.patientLang, [board.patientName, nurseName]);
      await store.addMessage(code, {
        kind: ask ? "question" : "text",
        author: "nurse",
        authorName: nurseName || undefined,
        original: t.trim(),
        originalLang: board.staffLang,
        translated: tr.text,
        translatedLang: board.patientLang,
        urgent: false,
        source: tr.source,
        routeReason: tr.route.reason,
        ai: tr.ai,
      });
      // Only clear the box when its own text was sent, so a quick reply never wipes a draft.
      if (fromBox) setText((cur) => (cur.trim() === t.trim() ? "" : cur));
    } finally {
      setSending(false);
    }
  }

  async function makeHandover() {
    if (!board) return;
    setHandover({ loading: true });
    const lines = msgs.map((m) => ({
      at: new Date(m.createdAt),
      from: m.author === "patient" ? "Patient" : m.author === "nurse" ? `Nurse${m.authorName ? ` ${m.authorName}` : ""}` : "Family",
      text: m.author === "patient" ? m.translated : m.original,
      urgent: m.urgent,
      status: m.author === "patient" ? m.status : undefined,
    }));
    const pain = painPoints(msgs);
    if (pain.length) lines.push({ at: new Date(), from: "Pain chart", text: `Pain scores this shift: ${painSummary(pain)}`, urgent: false, status: undefined });
    const r = await handoverSummary(lines, board.staffLang);
    setHandover({ loading: false, ...r });
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap", marginBottom: "0.8rem" }}>
        <div>
          <h2>
            {board.bedLabel}
            {board.patientName ? ` · ${board.patientName}` : ""}
          </h2>
          <p style={{ color: "var(--ink-3)", fontSize: "0.88rem" }}>
            Speaks {lang(board.patientLang).name}. Replies are translated and read aloud at the bedside. Code {board.code}.
          </p>
          {tablet && <TabletNote tablet={tablet} />}
          {draft && <DraftNote draft={draft} name={board.patientName || "The patient"} />}
        </div>
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          <button className="btn btn-sm" onClick={() => void makeHandover()} disabled={handover?.loading}>
            {handover?.loading ? "Writing handover…" : "Shift handover"}
          </button>
          <button className="btn btn-sm" aria-expanded={panel} onClick={() => setPanel((p) => !p)}>
            Bedside board
          </button>
          <a className="btn btn-sm" href={`#/card/${code}`}>
            Bed card
          </a>
          <button className="btn btn-sm" onClick={() => downloadFhir(board, msgs)} disabled={!msgs.length} title="Download this bed's messages and pain scores as FHIR R4 for the hospital record">
            Export (FHIR)
          </button>
          <button className="btn btn-sm btn-ghost" onClick={onRemove}>
            Remove bed
          </button>
        </div>
      </div>

      {handover && !handover.loading && (
        <div className="handover" style={{ marginBottom: "1rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", marginBottom: "0.5rem" }}>
            <h3>Handover note</h3>
            <span style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
              {handover.source && <SourceBadge source={handover.source} />}
              <button className="btn btn-sm" onClick={() => void navigator.clipboard?.writeText(handover.text ?? "")}>
                Copy
              </button>
              <button className="btn btn-sm btn-ghost" onClick={() => setHandover(null)}>
                Close
              </button>
            </span>
          </div>
          {handover.text}
        </div>
      )}

      {panel && (
        <div className="side-panel">
          <h3>Shown on the bedside board</h3>
          <CareTeamForm board={board} nurseName={nurseName} />
          <h3 style={{ marginTop: "1rem" }}>Personal tiles</h3>
          <TileEditor board={board} msgs={msgs} who="nurse" />
        </div>
      )}

      <PainTrend msgs={msgs} urgentLevel={settings.urgent_pain_level} />

      <div className="log" aria-live="polite">
        {msgs.length === 0 && (
          <div className="empty-state">
            <Nurse size={120} mood="calm" />
            <p>No messages from this bed yet.</p>
          </div>
        )}
        {msgs.map((m) => (
          <MessageRow key={m.id} m={m} fresh={m.createdAt > shownSince} board={board} onAct={(t, status) => void reply(t, status)} onStatus={(s) => setStatus(m.id, s)} answer={m.kind === "question" ? msgs.find((a) => a.replyTo === m.id) : m.kind === "answer" ? msgs.find((q) => q.id === m.replyTo) : undefined} />
        ))}
        <div ref={endRef} />
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          void reply(text, undefined, true);
        }}
      >
        <label className="sr-only" htmlFor="reply">
          Reply to the patient
        </label>
        <input id="reply" className="input" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder={`Reply in ${lang(board.staffLang).name}. It's read aloud in ${lang(board.patientLang).name}.`} />
        <button className="btn btn-primary" disabled={sending || !text.trim()}>
          {sending ? "Sending…" : "Send"}
        </button>
        <button
          type="button"
          className="btn"
          disabled={sending || !text.trim()}
          title="The bedside shows big Yes, No and Not sure buttons"
          onClick={() => void reply(text, undefined, true, true)}
        >
          Ask yes/no
        </button>
      </form>
      <div className="quick-replies">
        {QUICK_REPLIES.map((q) => (
          <button key={q} className="btn btn-sm" disabled={sending} onClick={() => void reply(q)}>
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Where the patient is and who their nurse is today, shown on the bedside clock screen. */
function CareTeamForm({ board, nurseName }: { board: Board; nurseName: string }) {
  const [place, setPlace] = useState(board.careTeam?.place ?? "");
  const [nurse, setNurse] = useState(board.careTeam?.nurse || nurseName);
  const [saved, setSaved] = useState(false);
  return (
    <form
      className="care-form"
      onSubmit={(e) => {
        e.preventDefault();
        void store.updateBoard(board.code, { careTeam: { place: place.trim().slice(0, 80), nurse: nurse.trim().slice(0, 60) } }).then(() => setSaved(true));
      }}
    >
      <div className="field">
        <label htmlFor="care-place">Where the patient is</label>
        <input id="care-place" className="input" value={place} onChange={(e) => (setPlace(e.target.value), setSaved(false))} placeholder="St Mary's Hospital, intensive care" />
      </div>
      <div className="field">
        <label htmlFor="care-nurse">Their nurse today</label>
        <input id="care-nurse" className="input" value={nurse} onChange={(e) => (setNurse(e.target.value), setSaved(false))} placeholder="Ada" />
      </div>
      <button className="btn btn-sm">{saved ? "Saved" : "Save"}</button>
      <span className="hint">The bedside shows these, with the day and time, when the board has been left alone.</span>
    </form>
  );
}

function MessageRow({
  m,
  fresh,
  board,
  onAct,
  onStatus,
  answer,
}: {
  answer?: Message;
  m: Message;
  fresh?: boolean;
  board: Board;
  onAct: (text: string, status?: { id: string; status: Status }) => void;
  onStatus: (s: Status) => void;
}) {
  const fromPatient = m.author === "patient";
  const staffText = fromPatient ? m.translated : m.original;
  const otherText = fromPatient ? m.original : m.translated;
  const showOther = otherText && otherText !== staffText;
  const who = fromPatient ? board.patientName || "Patient" : m.author === "family" ? m.authorName || "Family" : m.authorName || "Nurse";
  const statusLabel = useMemo(
    () => ({ new: "New", seen: "Seen", coming: "Nurse on the way", done: "Done" })[m.status],
    [m.status],
  );

  return (
    <article className={`msg${m.urgent ? " urgent" : ""}${m.author === "nurse" ? " from-staff" : ""}${m.author === "family" ? " from-family" : ""}${fresh ? " fresh" : ""}`}>
      <div className="meta">
        <strong>{who}</strong>
        <span>{timeAgo(m.createdAt)}</span>
        {m.urgent && <span className="badge badge-urgent">Urgent</span>}
        <AIDetails m={m} />
        {m.routeReason.startsWith("Sent automatically") && <span className="badge badge-auto">Sent by itself</span>}
        {m.routeReason.startsWith("Danger tile") && <span className="badge badge-auto">Instant alert</span>}
        {m.routeReason.startsWith("One-tap mode") && <span className="badge badge-auto">One tap</span>}
        {m.kind === "question" && <span className="badge badge-auto">Yes/no question</span>}
        {m.urgentWhy && <span className="badge badge-safety" title={m.urgentWhy}>Safety check</span>}
        {m.pending && <span className="badge badge-wait">Not sent yet: waiting for internet</span>}
        {fromPatient && <span className={`status status-${m.status}`}>{statusLabel}</span>}
      </div>
      <p className="main" lang={fromPatient ? board.staffLang : undefined}>
        {staffText}
      </p>
      {m.audio && <audio controls src={m.audio} className="voice-play" aria-label={staffText} />}
      {showOther && (
        <p className="orig" lang={fromPatient ? board.patientLang : board.patientLang}>
          {fromPatient ? `In ${langLabel(m.originalLang)}: ` : `Patient hears: `}
          {otherText}
        </p>
      )}
      {m.taps && m.taps.length > 1 && <p className="why">Tapped: {m.taps.join(" + ")}</p>}
      {m.urgentWhy && <p className="why">Marked urgent by the tablet's safety check: {m.urgentWhy}</p>}
      {m.kind === "question" && (
        <p className={`answer-line${answer ? "" : " waiting"}`}>
          {answer ? (
            <>
              Answer: <strong>{answer.translated.replace(/\.$/, "")}</strong> · {Math.max(1, Math.round((answer.createdAt - m.createdAt) / 1000))} s later
            </>
          ) : (
            "Waiting for the patient's answer…"
          )}
        </p>
      )}
      {m.kind === "answer" && answer && <p className="why">Answer to: {answer.original}</p>}
      {fromPatient && m.kind !== "answer" && m.status !== "done" && (
        <div className="acts">
          {m.status !== "coming" && (
            <button className="btn btn-sm btn-call" onClick={() => onAct("A nurse is on the way.", { id: m.id, status: "coming" })}>
              On my way
            </button>
          )}
          <button className="btn btn-sm" onClick={() => onStatus("done")}>
            Mark done
          </button>
        </div>
      )}
    </article>
  );
}
