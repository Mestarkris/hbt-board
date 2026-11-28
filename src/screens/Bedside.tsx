import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Patient } from "../characters/Characters";
import { BodyMap } from "../components/BodyMap";
import { appLink, QR } from "../components/QR";
import { customToTile } from "../components/TileEditor";
import { playVoice } from "../components/VoiceNote";
import { SpellBoard } from "../components/SpellBoard";
import { DemoBadge, fmtMs, langLabel, Logo, SettingsDrawer, SourceBadge, useScanner } from "../components/common";
import { pressSwitch, useBlinkSwitch, useHeadPointer, useHoldToSelect, type BlinkStatus, type PointerStatus } from "../lib/access";
import { composeFromTaps, hasBuiltInModel, warmOnDevice, type ComposeResult } from "../lib/ai";
import { composeOffline } from "../lib/compose-offline";
import { safetyCheck } from "../lib/safety";
import { alarmTone, forgetBed, go, rememberBed, speak, useBattery, useOnline, usePrefs, useWakeLock } from "../lib/device";
import { firebaseEnabled } from "../lib/firebase";
import { useBoard, useJoin, useMessages, useWardSettings } from "../lib/hooks";
import { RTL } from "../lib/languages";
import { store, type Board, type Message } from "../lib/store";
import { CATEGORIES, QUICK, type Tile } from "../lib/vocabulary";

type TabId = (typeof CATEGORIES)[number]["id"] | "pain" | "mine" | "spell";
const MAX_TAPS = 6;

export function Bedside({ code }: { code: string }) {
  const joined = useJoin(code, "patient");
  const { board, loading } = useBoard(joined === "ok" ? code : undefined);
  if (joined === "missing" || (!loading && !board)) {
    return <Missing code={code} />;
  }
  if (!board) return <div className="thinking">Opening the board…</div>;
  return <BedsideBoard board={board} />;
}

function Missing({ code }: { code: string }) {
  // A board that no longer exists shouldn't keep offering itself on the home page.
  useEffect(() => forgetBed(code), [code]);
  return (
    <main className="page empty-state">
      <Patient size={220} mood="worried" />
      <h1 style={{ fontSize: "1.6rem" }}>No board with code {code}</h1>
      <p>Check the six-letter code, or set up a new bedside board.</p>
      <a className="btn btn-primary" href="#/setup">
        Set up a board
      </a>
    </main>
  );
}

function BedsideBoard({ board }: { board: Board }) {
  const settings = useWardSettings();
  const [prefs, setPrefs] = usePrefs();
  const messages = useMessages(board.code);
  useEffect(() => rememberBed(board.code, board.bedLabel), [board.code, board.bedLabel]);
  const [tab, setTab] = useState<TabId>("need");
  // A refresh or a restart must not lose what the patient had started (see usePending).
  const [restored] = useState(() => readPending(board.code));
  const [taps, setTaps] = useState<Tile[]>(restored.taps);
  const [sheet, setSheet] = useState<null | { loading: true } | { loading: false; result: ComposeResult }>(null);
  const [chosen, setChosen] = useState(0);
  const [sent, setSent] = useState<null | { text: string; urgent: boolean }>(null);
  const [drawer, setDrawer] = useState(false);
  const [warm, setWarm] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const dir = RTL.has(board.patientLang) ? "rtl" : "ltr";

  // The orientation screen (see below). While it shows, scanning pauses and any switch press closes it.
  const [orient, setOrient] = useState(false);
  useEffect(() => {
    if (!orient) return;
    const close = (e: KeyboardEvent) => {
      e.preventDefault();
      setOrient(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [orient]);

  // The blink switch drives switch scanning, so it turns scanning on with it.
  const scanning = prefs.scanning || prefs.blinkSwitch;
  useScanner(scanning && !drawer && !orient, settings.scan_interval_s * 1000, rootRef);
  useHoldToSelect(prefs.holdToSelect && !drawer && !prefs.headPointer, settings.hold_to_select_ms, rootRef);
  const head = useHeadPointer(prefs.headPointer, 1200);
  const blink = useBlinkSwitch(prefs.blinkSwitch && !drawer, settings.blink_hold_ms, pressSwitch);

  // Download Gemini Nano on the first tap (Chrome requires a user gesture).
  const warmed = useRef(false);
  function warmOnce() {
    if (warmed.current || !firebaseEnabled || !hasBuiltInModel()) return;
    warmed.current = true;
    void warmOnDevice((p) => setWarm(p < 1 ? p : null)).then(() => setWarm(null));
  }

  function add(t: Tile) {
    warmOnce();
    if (prefs.oneTapSend) return startOneTap(t);
    if (prefs.speakAloud) speak(spokenLabel(t), "en");
    if (t.urgent) void alertNow(t);
    setTaps((old) => (old.length >= MAX_TAPS ? old : [...old, t]));
  }
  function toggle(t: Tile) {
    warmOnce();
    if (prefs.oneTapSend) return startOneTap(t);
    const adding = !taps.some((x) => x.id === t.id);
    // Say the tile the moment it's tapped, so anyone in the room hears it at once.
    if (adding && prefs.speakAloud) speak(spokenLabel(t), "en");
    if (adding && t.urgent) void alertNow(t);
    setTaps((old) => (old.some((x) => x.id === t.id) ? old.filter((x) => x.id !== t.id) : old.length >= MAX_TAPS ? old : [...old, t]));
  }

  // One-tap mode: for a patient who can manage only a single tap, each tile is a whole
  // message. It is spoken at once and sent after a short window in which any touch undoes it.
  // Danger tiles skip the window: alertNow sends them immediately.
  const [oneTap, setOneTap] = useState<null | { tile: Tile; n: number }>(() =>
    restored.oneTap ? { tile: restored.oneTap, n: Math.max(1, Math.round(settings.one_tap_undo_s)) } : null,
  );
  usePending(board.code, taps, oneTap?.tile ?? null);
  function startOneTap(t: Tile) {
    const text = composeOffline([t])[0];
    if (prefs.speakAloud) speak(text, "en");
    if (t.urgent) {
      void alertNow(t);
      setSent({ text, urgent: true });
      return;
    }
    setOneTap({ tile: t, n: Math.max(1, Math.round(settings.one_tap_undo_s)) });
  }
  useEffect(() => {
    if (!oneTap) return;
    if (oneTap.n <= 0) {
      const t = oneTap.tile;
      setOneTap(null);
      void sendOneTap(t);
      return;
    }
    const id = window.setTimeout(() => setOneTap((o) => (o ? { ...o, n: o.n - 1 } : o)), 1000);
    return () => window.clearTimeout(id);
  }, [oneTap]); // eslint-disable-line react-hooks/exhaustive-deps
  async function sendOneTap(t: Tile) {
    const text = composeOffline([t])[0];
    await store.addMessage(board.code, {
      author: "patient",
      authorName: board.patientName || undefined,
      original: text,
      originalLang: "en",
      translated: text,
      translatedLang: "en",
      urgent: !!t.urgent,
      source: "offline",
      routeReason: "One-tap mode: sent from a single tile",
      taps: [t.label],
    });
    setSent({ text, urgent: !!t.urgent });
  }

  // Danger tiles (can't breathe, suction, severe or chest pain) alert the nurse the moment
  // they're tapped. A patient in distress may never manage "Say it", so nothing waits on it.
  const alerted = useRef(new Map<string, number>());
  const [toast, setToast] = useState<string | null>(null);
  async function alertNow(t: Tile) {
    const last = alerted.current.get(t.id) ?? 0;
    if (Date.now() - last < 2 * 60_000) return; // one alert per tile every 2 minutes
    alerted.current.set(t.id, Date.now());
    const text = composeOffline([t])[0];
    setToast(
      navigator.onLine
        ? "The nurse has been alerted. You can keep tapping to say more."
        : "There's no internet, so the nurse station hasn't got this. Use the call bell or call out.",
    );
    await store.addMessage(board.code, {
      author: "patient",
      authorName: board.patientName || undefined,
      original: text,
      originalLang: "en",
      translated: text,
      translatedLang: "en",
      urgent: true,
      source: "offline",
      routeReason: "Danger tile: the nurse was alerted the moment it was tapped",
      taps: [t.label],
    });
  }
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 7000);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Share the half-built message with the nurse station, so a patient who stops halfway
  // is noticed. Debounced, and cleared when the message is sent or cleared.
  const draftKey = taps.map((t) => t.label).join("|");
  // Start from what the station already shows, so a stale draft left by a refresh is corrected.
  const lastDraft = useRef(board.draft?.taps.join("|") ?? "");
  useEffect(() => {
    if (draftKey === lastDraft.current) return;
    const id = window.setTimeout(() => {
      lastDraft.current = draftKey;
      store.setDraft(board.code, draftKey ? draftKey.split("|") : []);
    }, 800);
    return () => window.clearTimeout(id);
  }, [draftKey, board.code]);

  async function compose() {
    if (!taps.length) return;
    setSheet({ loading: true });
    setChosen(0);
    const result = await composeFromTaps(taps, board.patientLang, board.staffLang);
    setSheet({ loading: false, result });
    if (prefs.speakAloud) speak(result.options[0]?.patient ?? "", board.patientLang);
  }

  async function send(result: ComposeResult, i: number, auto = false) {
    const o = result.options[i];
    await store.addMessage(board.code, {
      author: "patient",
      authorName: board.patientName || undefined,
      original: o.patient,
      originalLang: board.patientLang,
      translated: o.staff,
      translatedLang: board.staffLang,
      urgent: result.urgent,
      urgentWhy: result.urgentWhy,
      source: result.source,
      routeReason: auto ? `${AUTO_REASON} (${result.route.reason.toLowerCase()})` : result.route.reason,
      ai: result.ai,
      taps: taps.map((t) => t.label),
    });
    setSheet(null);
    setTaps([]);
    setSent({ text: o.patient, urgent: result.urgent });
    if (prefs.speakAloud) speak(o.patient, board.patientLang);
  }

  // Auto-send. If the patient has started a message and then stops touching the screen,
  // a large countdown appears; any touch, key or switch press cancels it. At zero the plain
  // sentence is sent, built only from what was tapped, so nothing is invented.
  const [poke, setPoke] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  // While a countdown is showing, the touch that stops it must not also press a tile
  // underneath, so a short "Stopped" card stays up to absorb that touch.
  const [stopped, setStopped] = useState(false);
  const counting = useRef(false);
  counting.current = countdown !== null || oneTap !== null;
  useEffect(() => {
    const bump = () => {
      if (counting.current) setStopped(true);
      setPoke((p) => p + 1);
      setCountdown(null);
      setOneTap(null);
    };
    window.addEventListener("pointerdown", bump, true);
    window.addEventListener("keydown", bump, true);
    return () => {
      window.removeEventListener("pointerdown", bump, true);
      window.removeEventListener("keydown", bump, true);
    };
  }, []);
  const idleS = settings.auto_send_idle_s;
  const autoReady = prefs.autoSend && idleS > 0 && !sent && !drawer && ((taps.length > 0 && !sheet) || (!!sheet && !sheet.loading));
  useEffect(() => {
    if (!autoReady) {
      setCountdown(null);
      return;
    }
    const id = window.setTimeout(() => setCountdown(Math.max(1, Math.round(settings.auto_send_countdown_s))), idleS * 1000);
    return () => window.clearTimeout(id);
  }, [autoReady, poke, idleS, settings.auto_send_countdown_s, taps.length]);
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      void autoSend();
      return;
    }
    const id = window.setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [countdown]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!stopped) return;
    const id = window.setTimeout(() => setStopped(false), 1200);
    return () => window.clearTimeout(id);
  }, [stopped]);

  const autoPreview = sheet && !sheet.loading ? sheet.result.options[chosen]?.patient : composeOffline(taps)[0];

  async function autoSend() {
    if (sheet && !sheet.loading) return send(sheet.result, chosen, true);
    if (!taps.length) return;
    const text = composeOffline(taps)[0];
    const safety = safetyCheck(taps);
    await store.addMessage(board.code, {
      author: "patient",
      authorName: board.patientName || undefined,
      original: text,
      originalLang: "en",
      translated: text,
      translatedLang: "en",
      urgent: safety.urgent,
      urgentWhy: safety.why,
      source: "offline",
      routeReason: `${AUTO_REASON} (taps joined without AI)`,
      taps: taps.map((t) => t.label),
    });
    setTaps([]);
    setSent({ text, urgent: safety.urgent });
    if (prefs.speakAloud) speak(text, "en");
  }

  // Yes / No / Thank you: say it instantly, no AI round trip, and log it.
  async function quick(t: Tile) {
    warmOnce();
    if (prefs.speakAloud) speak(t.label, "en");
    await store.addMessage(board.code, {
      author: "patient",
      authorName: board.patientName || undefined,
      original: t.phrase,
      originalLang: "en",
      translated: t.phrase,
      translatedLang: "en",
      urgent: false,
      source: "offline",
      routeReason: "Quick answer, sent instantly without AI",
      taps: [t.label],
    });
  }

  // One-tap nurse call, always available.
  async function callNurse() {
    await store.addMessage(board.code, {
      author: "patient",
      authorName: board.patientName || undefined,
      original: "Please come to my bed.",
      originalLang: "en",
      translated: "Please come to my bed.",
      translatedLang: "en",
      urgent: true,
      source: "offline",
      routeReason: "Call button, sent instantly without AI",
      taps: ["Call nurse"],
    });
    setSent({ text: "The nurse has been called.", urgent: true });
  }

  // Delivery. A message is only "sent" once the server has it. With no internet (or Wi-Fi that
  // is up but going nowhere) messages wait on this tablet and send by themselves later, and the
  // bedside says so plainly instead of promising help that isn't on its way.
  const online = useOnline();
  const waiting = messages.filter((m) => m.author === "patient" && m.pending);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!waiting.length) return;
    const id = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [waiting.length]);
  const stuck = waiting.filter((m) => !online || Date.now() - m.createdAt > STUCK_MS);
  const delivery: Delivery = stuck.length ? "waiting" : waiting.length ? "sending" : "delivered";
  const hadStuck = useRef(false);
  useEffect(() => {
    if (stuck.length) hadStuck.current = true;
    else if (!waiting.length && hadStuck.current) {
      hadStuck.current = false;
      setToast("Delivered. The nurse station has your messages now.");
    }
  }, [stuck.length, waiting.length]);

  // Room alarm: a danger message that can't reach the station is called out loud in the room,
  // again and again, until it is delivered or someone at the bedside stops it.
  const [silenced, setSilenced] = useState<Set<string>>(() => new Set());
  // Clearly offline: alarm at once. Online but unconfirmed: allow a slow network more time
  // before calling it a failure, so a sluggish connection doesn't set off a false alarm.
  const alarmFor = stuck.filter(
    (m) => m.urgent && !silenced.has(m.id) && (!online || Date.now() - m.createdAt > ALARM_AFTER_MS),
  );
  const alarmKey = alarmFor.map((m) => m.id).join("|");
  const alarmText = alarmFor.at(-1)?.translated ?? "";
  useEffect(() => {
    if (!alarmKey) return;
    const call = board.staffLang.startsWith("en") ? `Help please. ${alarmText}` : alarmText;
    const ring = () => {
      alarmTone();
      window.setTimeout(() => speak(call, board.staffLang, 1), 1400);
    };
    ring();
    const id = window.setInterval(ring, ALARM_EVERY_MS);
    return () => {
      window.clearInterval(id);
      if (canCancelSpeech()) window.speechSynthesis.cancel();
    };
  }, [alarmKey, alarmText, board.staffLang]);
  function stopAlarm() {
    setSilenced((old) => new Set([...old, ...alarmFor.map((m) => m.id)]));
  }

  // Check-in. About once a minute (and when the battery changes) the tablet tells the station
  // it is alive and how much battery it has, so a flat or dead tablet is noticed at the station
  // instead of looking like a quiet patient. The screen is kept on so the board stays usable.
  const battery = useBattery();
  useWakeLock(true);
  const lowBattery = battery.level !== null && battery.charging === false && battery.level <= settings.battery_low;
  const veryLowBattery = lowBattery && battery.level! <= settings.battery_low / 2;
  useEffect(() => {
    const send = () => store.checkIn(board.code, battery);
    send();
    const id = window.setInterval(send, CHECK_IN_MS);
    window.addEventListener("online", send);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("online", send);
    };
  }, [board.code, battery.level, battery.charging]); // eslint-disable-line react-hooks/exhaustive-deps
  const warnedVeryLow = useRef(false);
  useEffect(() => {
    if (!veryLowBattery) {
      warnedVeryLow.current = false;
      return;
    }
    if (warnedVeryLow.current) return;
    warnedVeryLow.current = true;
    speak(board.staffLang.startsWith("en") ? "The tablet battery is almost flat. Please plug it in." : "", board.staffLang);
  }, [veryLowBattery, board.staffLang]);

  // A yes/no question from the nurse waits on screen with three huge answer buttons.
  const question = useMemo(() => openQuestion(messages), [messages]);
  const [later, setLater] = useState<string | null>(null);
  const spokenQ = useRef<string | null>(null);
  useEffect(() => {
    if (!question || spokenQ.current === question.id) return;
    spokenQ.current = question.id;
    if (prefs.speakAloud && Date.now() - question.createdAt < 60_000) speak(question.translated, board.patientLang);
  }, [question, prefs.speakAloud, board.patientLang]);
  async function answer(q: Message, t: Tile) {
    if (prefs.speakAloud) speak(t.label, "en");
    await store.addMessage(board.code, {
      kind: "answer",
      replyTo: q.id,
      author: "patient",
      authorName: board.patientName || undefined,
      original: t.phrase,
      originalLang: "en",
      translated: t.phrase,
      translatedLang: "en",
      urgent: false,
      source: "offline",
      routeReason: "Answer to a yes/no question, sent instantly without AI",
      taps: [t.label],
    });
    setSent({ text: t.phrase, urgent: false });
  }

  // Replies from the nurse station or family, newest after the patient's last message.
  const reply = useMemo(() => latestReply(messages), [messages]);
  const spokenReply = useRef<string | null>(null);
  useEffect(() => {
    if (!reply || spokenReply.current === reply.id) return;
    const first = spokenReply.current === null;
    spokenReply.current = reply.id;
    if (first || Date.now() - reply.createdAt > 60_000) return;
    if (reply.audio) playVoice(reply.audio); // a familiar voice, played as it arrives
    else if (prefs.speakAloud) speak(reply.translated, board.patientLang);
  }, [reply, prefs.speakAloud, board.patientLang]);

  // Orientation: when the board has been left alone, show the day, the time, where the patient is
  // and who is caring for them. Calms and reorients patients at risk of ICU delirium.
  const orientReady =
    prefs.orientation && !taps.length && !sheet && !sent && !oneTap && countdown === null && !alarmKey && !drawer && !(question && later !== question.id);
  // It closes on its own tap (onDone), not on finger-down, so that touch can't press a tile under it.
  useEffect(() => {
    if (!orientReady) setOrient(false);
  }, [orientReady]);
  useEffect(() => setOrient(false), [messages.length]);
  useEffect(() => {
    if (!orientReady || orient) return;
    const id = window.setTimeout(() => setOrient(true), settings.orient_idle_s * 1000);
    return () => window.clearTimeout(id);
  }, [orientReady, orient, poke, messages.length, settings.orient_idle_s]);

  const cat = CATEGORIES.find((c) => c.id === tab);
  const mine = useMemo(() => (board.customTiles ?? []).map(customToTile), [board.customTiles]);
  const urgentTapped = taps.some((t) => t.urgent);

  return (
    <div className={`board${scanning ? " scan-on" : ""}${prefs.holdToSelect ? " hold-on" : ""}`} ref={rootRef} dir={dir}>
      {(stuck.length > 0 || !online) && (
        <div className="undelivered" role="alert">
          <strong>No connection to the nurse station.</strong>{" "}
          {stuck.length === 0
            ? "Messages will wait on this tablet and send by themselves when the connection is back."
            : stuck.length === 1
              ? "1 message is waiting on this tablet and will send by itself when the connection is back."
              : `${stuck.length} messages are waiting on this tablet and will send by themselves when the connection is back.`}{" "}
          For help now, use the call bell or call out.
        </div>
      )}
      {lowBattery && (
        <div className={`battery-bar${veryLowBattery ? " critical" : ""}`} role="alert">
          <strong>Battery {Math.round(battery.level! * 100)}%.</strong> Please plug in this tablet
          {veryLowBattery ? " now, or the patient will lose their voice." : "."}
        </div>
      )}
      <header className="topbar" data-scan-group>
        <Logo sub={false} link={false} />
        <div className="grow">
          <div className="who">
            {board.bedLabel}
            {board.patientName ? ` · ${board.patientName}` : ""}
          </div>
          <div className="sub">
            {langLabel(board.patientLang)} → {langLabel(board.staffLang)}
            {settings.ward_banner ? ` · ${settings.ward_banner}` : ""}
            {warm !== null && ` · Preparing on-device AI ${Math.round(warm * 100)}%`}
          </div>
        </div>
        <DemoBadge />
        {prefs.blinkSwitch && <BlinkIndicator status={blink.status} videoRef={blink.videoRef} />}
        {prefs.headPointer && (
          <button className={`blink-pill head-${head.status}`} onClick={head.recenter} title="Look straight at the screen, then press to re-centre the pointer">
            {POINTER_TEXT[head.status]}
          </button>
        )}
        <button className="btn btn-sm" onClick={() => setDrawer(true)} aria-label="Display settings" data-no-hold>
          Display
        </button>
        <button className="btn btn-call" onClick={() => void callNurse()}>
          Call nurse
        </button>
      </header>

      <main className="board-main">
        {question && later !== question.id && (
          <div className="question-card" role="alertdialog" aria-label="Question from your nurse" data-scan-group>
            <p className="from">{question.authorName || "Your nurse"} asks</p>
            <p className="q" lang={board.patientLang}>
              {question.translated}
            </p>
            <div className="answers">
              {QUICK.slice(0, 3).map((t) => (
                <button key={t.id} className={`tile answer-${t.id}`} onClick={() => void answer(question, t)}>
                  <span className="pict" aria-hidden="true">
                    {t.icon}
                  </span>
                  {t.label}
                </button>
              ))}
            </div>
            <div className="q-actions">
              <button className="btn btn-sm" onClick={() => speak(question.translated, board.patientLang)}>
                Read again
              </button>
              <button className="btn btn-sm btn-ghost" onClick={() => setLater(question.id)}>
                Answer later
              </button>
            </div>
          </div>
        )}
        {reply && !(question && reply.id === question.id && later !== question.id) && (
          <div className="reply-banner" role="status" aria-live="polite">
            <span aria-hidden="true" style={{ fontSize: "1.8rem" }}>
              {reply.author === "family" ? "💛" : "🧑‍⚕️"}
            </span>
            <div className="text">
              <span className="from">{reply.author === "family" ? reply.authorName || "Your family" : reply.authorName || "Your nurse"} says</span>
              {reply.audio ? `A voice message${reply.audioS ? ` (${reply.audioS} seconds)` : ""}` : reply.translated}
            </div>
            {reply.audio ? (
              <button className="btn btn-sm btn-call" onClick={() => playVoice(reply.audio!)}>
                Play
              </button>
            ) : (
              <button className="btn btn-sm" onClick={() => speak(reply.translated, board.patientLang)}>
                Read again
              </button>
            )}
          </div>
        )}

        {toast && (
          <div className="alert-toast" role="alert">
            <span aria-hidden="true">🔔</span> {toast}
          </div>
        )}

        {scanning && (
          <p className="scan-hint">
            {prefs.blinkSwitch
              ? "Blink switch is on. Close your eyes slowly, for about a second, when the amber outline is on what you want."
              : "Switch scanning is on. Press your switch or the space bar when the amber outline is on what you want."}
          </p>
        )}
        {prefs.holdToSelect && !scanning && <p className="scan-hint">Hold your finger on a tile until the bar fills to choose it.</p>}

        <div className="quick" data-scan-group>
          {QUICK.map((t) => (
            <button key={t.id} data-id={t.id} className="tile" onClick={() => void quick(t)}>
              <span className="pict" aria-hidden="true">
                {t.icon}
              </span>
              {t.label}
            </button>
          ))}
        </div>

        <div className="tabs" role="tablist" aria-label="Tile groups" data-scan-group>
          {CATEGORIES.slice(0, 2).map((c) => (
            <button key={c.id} role="tab" className="tab" aria-selected={tab === c.id} onClick={() => setTab(c.id)}>
              {c.label}
            </button>
          ))}
          <button role="tab" className="tab urgent-tab" aria-selected={tab === "pain"} onClick={() => setTab("pain")}>
            Pain
          </button>
          {CATEGORIES.slice(2).map((c) => (
            <button key={c.id} role="tab" className="tab" aria-selected={tab === c.id} onClick={() => setTab(c.id)}>
              {c.label}
            </button>
          ))}
          <button role="tab" className="tab" aria-selected={tab === "spell"} onClick={() => setTab("spell")}>
            Spell
          </button>
          {mine.length > 0 && (
            <button role="tab" className="tab mine-tab" aria-selected={tab === "mine"} onClick={() => setTab("mine")}>
              My tiles
            </button>
          )}
        </div>

        <section role="tabpanel" aria-label={tab === "pain" ? "Pain" : cat?.label}>
          {tab === "pain" ? (
            <BodyMap onAdd={add} />
          ) : tab === "spell" ? (
            <SpellBoard onAdd={add} onSpeak={(t) => speak(t, board.patientLang)} />
          ) : tab === "mine" ? (
            <TileGrid tiles={mine} taps={taps} onToggle={toggle} />
          ) : (
            <TileGrid tiles={cat?.tiles ?? []} taps={taps} onToggle={toggle} />
          )}
        </section>
      </main>

      <div className="strip" data-scan-group>
        <div className="strip-inner">
          <div className="chips" aria-live="polite" aria-label="Your message so far">
            {taps.length === 0 ? (
              <span className="empty">{prefs.oneTapSend ? "One tap sends: tap a tile and it is said and sent to the nurse." : "Tap two or three tiles to build a message."}</span>
            ) : (
              taps.map((t, i) => (
                <span className="chip" key={t.id + i}>
                  <span aria-hidden="true">{t.icon}</span>
                  {t.label}
                  <button aria-label={`Remove ${t.label}`} onClick={() => setTaps((o) => o.filter((_, j) => j !== i))}>
                    ×
                  </button>
                </span>
              ))
            )}
          </div>
          <div className="strip-actions">
            <button className="btn" disabled={!taps.length} onClick={() => setTaps([])}>
              Clear
            </button>
            <button className={`btn ${urgentTapped ? "btn-danger" : "btn-call"}`} disabled={!taps.length} onClick={() => void compose()}>
              Say it
            </button>
          </div>
        </div>
      </div>

      {sheet && (
        <div className="sheet-backdrop" onClick={() => setSheet(null)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="Choose what to say" onClick={(e) => e.stopPropagation()} data-scan-group>
            <div className="sheet-inner">
              <div className="sheet-head">
                <h2>Is this what you mean?</h2>
                {!sheet.loading && <SourceBadge source={sheet.result.source} />}
              </div>
              {sheet.loading ? (
                <div className="thinking" role="status">
                  <Patient size={150} mood="speaking" />
                  Putting your words together…
                </div>
              ) : (
                <>
                  <p className="route-note">
                    {sheet.result.route.reason}.{sheet.result.ai?.ms ? ` Took ${fmtMs(sheet.result.ai.ms)}.` : ""}
                    {sheet.result.urgentWhy ? ` Marked urgent by this tablet's safety check: ${sheet.result.urgentWhy}.` : ""}
                  </p>
                  {sheet.result.options.map((o, i) => (
                    <button
                      key={i}
                      className={`option${sheet.result.urgent && i === 2 ? " urgent" : ""}`}
                      aria-pressed={chosen === i}
                      onClick={() => {
                        setChosen(i);
                        if (prefs.speakAloud) speak(o.patient, board.patientLang);
                      }}
                    >
                      <span className="say" lang={board.patientLang}>
                        {o.patient}
                      </span>
                      {o.staff !== o.patient && (
                        <span className="staff" lang={board.staffLang}>
                          Nurse sees: {o.staff}
                        </span>
                      )}
                    </button>
                  ))}
                  <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
                    <button className={`btn ${sheet.result.urgent ? "btn-danger" : "btn-call"}`} onClick={() => void send(sheet.result, chosen)}>
                      {sheet.result.urgent ? "Send urgent to nurse" : "Send to nurse"}
                    </button>
                    <button className="btn" onClick={() => speak(sheet.result.options[chosen].patient, board.patientLang)}>
                      Say it out loud
                    </button>
                    <button className="btn btn-ghost" onClick={() => setSheet(null)}>
                      Change taps
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {oneTap && (
        <div className="countdown" role="alertdialog" aria-label="Sending this tile">
          <div className="countdown-card">
            <div className="countdown-num" aria-live="assertive">
              <span key={oneTap.n}>{oneTap.n}</span>
            </div>
            <p className="countdown-title">Sending to the nurse…</p>
            <p className="said">"{composeOffline([oneTap.tile])[0]}"</p>
            <p>Touch anywhere to undo.</p>
          </div>
        </div>
      )}

      {stopped && !oneTap && countdown === null && (
        <div className="countdown" role="status" aria-label="Stopped">
          <div className="countdown-card">
            <p className="countdown-title">Stopped. Nothing was sent.</p>
          </div>
        </div>
      )}

      {countdown !== null && (
        <div className="countdown" role="alertdialog" aria-label="Sending automatically">
          <div className="countdown-card">
            <div className="countdown-num" aria-live="assertive">
              <span key={countdown}>{countdown}</span>
            </div>
            <p className="countdown-title">Sending to the nurse…</p>
            {autoPreview && <p className="said">"{autoPreview}"</p>}
            <p>Touch anywhere to stop.</p>
          </div>
        </div>
      )}

      {sent && !alarmKey && <Sent {...sent} delivery={delivery} onDone={() => setSent(null)} />}

      {alarmKey && (
        <div className="room-alarm" role="alertdialog" aria-label="Help needed: message not delivered" data-no-hold>
          <div className="room-alarm-card">
            <div className="call-light urgent" aria-hidden="true" />
            <p className="room-alarm-title">No internet: the nurse station hasn't got this</p>
            <p className="said">"{alarmFor.at(-1)!.original}"</p>
            <p>The tablet is calling out for help in the room and will keep trying to send.</p>
            <button className="btn btn-primary" onClick={stopAlarm}>
              Help is here, stop the alarm
            </button>
          </div>
        </div>
      )}

      {orient && <Orientation board={board} wardBanner={settings.ward_banner} onDone={() => setOrient(false)} />}

      <SettingsDrawer open={drawer} onClose={() => setDrawer(false)} prefs={prefs} setPrefs={setPrefs}>
        <label className="toggle">
          <span>
            <strong>Switch scanning</strong>
            <br />
            <small>For patients who can press only one button</small>
          </span>
          <input type="checkbox" checked={prefs.scanning} onChange={(e) => setPrefs({ scanning: e.target.checked })} />
        </label>
        <label className="toggle">
          <span>
            <strong>Clock and "where am I" screen</strong>
            <br />
            <small>After {Math.round(settings.orient_idle_s / 60)} minutes untouched, show the day, time, place and nurse. Helps patients who wake up confused</small>
          </span>
          <input type="checkbox" checked={prefs.orientation} onChange={(e) => setPrefs({ orientation: e.target.checked })} />
        </label>
        <label className="toggle">
          <span>
            <strong>Send when I stop</strong>
            <br />
            <small>If a started message is left for {settings.auto_send_idle_s} seconds, it is sent after a countdown</small>
          </span>
          <input type="checkbox" checked={prefs.autoSend} onChange={(e) => setPrefs({ autoSend: e.target.checked })} />
        </label>
        <label className="toggle">
          <span>
            <strong>One tap sends</strong>
            <br />
            <small>For patients who can manage only one tap: each tile is spoken and sent on its own, with {settings.one_tap_undo_s} seconds to undo</small>
          </span>
          <input type="checkbox" checked={prefs.oneTapSend} onChange={(e) => setPrefs({ oneTapSend: e.target.checked })} />
        </label>
        <label className="toggle">
          <span>
            <strong>Hold to select</strong>
            <br />
            <small>For shaky hands: a tile counts only after a steady press, so stray taps are ignored</small>
          </span>
          <input type="checkbox" checked={prefs.holdToSelect} onChange={(e) => setPrefs({ holdToSelect: e.target.checked })} />
        </label>
        <label className="toggle">
          <span>
            <strong>Blink switch (beta)</strong>
            <br />
            <small>A long blink selects. Uses the front camera on this tablet only; no video is saved or sent</small>
          </span>
          <input type="checkbox" checked={prefs.blinkSwitch} onChange={(e) => setPrefs({ blinkSwitch: e.target.checked, ...(e.target.checked ? { headPointer: false } : {}) })} />
        </label>
        <label className="toggle">
          <span>
            <strong>Head pointer (beta)</strong>
            <br />
            <small>Move the head to move a pointer; rest it on a button for a moment to press it. Uses the front camera on this tablet only; no video is saved or sent</small>
          </span>
          <input type="checkbox" checked={prefs.headPointer} onChange={(e) => setPrefs({ headPointer: e.target.checked, ...(e.target.checked ? { blinkSwitch: false } : {}) })} />
        </label>
        <div className="field">
          <span style={{ fontWeight: 700 }}>Family code</span>
          <div className="code-big" style={{ fontSize: "1.8rem" }}>
            {board.code}
          </div>
          <QR value={appLink(`/family/${board.code}`)} size={132} label="QR code for the family view" />
          <span className="hint">Family scan the QR code, or enter the code on the HBT Board home screen, to follow and send messages.</span>
        </div>
        <LeaveBoard />
      </SettingsDrawer>
    </div>
  );
}

function Orientation({ board, wardBanner, onDone }: { board: Board; wardBanner: string; onDone: () => void }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);
  const h = now.getHours();
  const part = h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 21 ? "evening" : "night";
  const place = board.careTeam?.place || wardBanner || "the hospital";
  const nurse = board.careTeam?.nurse;
  return (
    <div className={`orient orient-${part === "night" ? "night" : "day"}`} role="dialog" aria-label="Day, time and place" onClick={onDone}>
      <div className="orient-card">
        <p className="orient-part">
          <span aria-hidden="true">{part === "night" ? "🌙" : part === "evening" ? "🌆" : "☀️"}</span> It is {part}
        </p>
        <p className="orient-time">{now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
        <p className="orient-date">{now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
        <p className="orient-line">
          {board.patientName ? `${board.patientName}, you` : "You"} are in <strong>{place}</strong>.
        </p>
        {nurse && (
          <p className="orient-line">
            Your nurse today is <strong>{nurse}</strong>.
          </p>
        )}
        <p className="orient-line">You are safe. People here are looking after you.</p>
        {/* A real button too, so the head pointer and switch scanning users can close it. */}
        <button className="btn btn-call orient-btn" onClick={onDone}>
          Talk now
        </button>
        <p className="orient-tap">or touch anywhere</p>
      </div>
    </div>
  );
}

/** For staff: take this tablet off the bed. Two steps, so a patient can't do it by accident. */
function LeaveBoard() {
  const [sure, setSure] = useState(false);
  return (
    <div className="field leave">
      <span style={{ fontWeight: 700 }}>This tablet</span>
      {!sure ? (
        <button className="btn btn-sm" onClick={() => setSure(true)}>
          Leave this board
        </button>
      ) : (
        <>
          <span className="hint">The tablet will stop opening this bed's board. Messages already sent are kept.</span>
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            <button
              className="btn btn-sm btn-danger"
              onClick={() => {
                forgetBed();
                go("/");
              }}
            >
              Yes, leave the board
            </button>
            <button className="btn btn-sm" onClick={() => setSure(false)}>
              Stay
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function TileGrid({ tiles, taps, onToggle }: { tiles: (Tile & { photo?: string })[]; taps: Tile[]; onToggle: (t: Tile) => void }) {
  // Split into rows of four so switch scanning moves row by row, not tile by tile.
  const rows: (Tile & { photo?: string })[][] = [];
  for (let i = 0; i < tiles.length; i += 4) rows.push(tiles.slice(i, i + 4));
  return (
    <div className="grid">
      {rows.map((row, r) => (
        <div key={r} data-scan-group style={{ display: "contents" }}>
          {row.map((t) => {
            const idx = taps.findIndex((x) => x.id === t.id);
            return (
              <button key={t.id} className={`tile${t.urgent ? " urgent" : ""}`} aria-pressed={idx >= 0} onClick={() => onToggle(t)}>
                {idx >= 0 && <span className="count">{idx + 1}</span>}
                {t.photo ? (
                  <img className="photo" src={t.photo} alt="" />
                ) : (
                  <span className="pict" aria-hidden="true">
                    {t.icon}
                  </span>
                )}
                {t.label}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

type Delivery = "delivered" | "sending" | "waiting";
const STUCK_MS = 10_000; // still not confirmed after this long: treat as no connection
const ALARM_AFTER_MS = 20_000; // on a connection that looks up, alarm only after this long
const ALARM_EVERY_MS = 10_000;
const CHECK_IN_MS = 60_000;
const canCancelSpeech = () => typeof window !== "undefined" && "speechSynthesis" in window;

function Sent({ text, urgent, delivery, onDone }: { text: string; urgent: boolean; delivery: Delivery; onDone: () => void }) {
  // The parent re-renders often (messages, timers), so keep the latest callback in a ref
  // instead of restarting the close timer on every render.
  const done = useRef(onDone);
  done.current = onDone;
  const waiting = delivery === "waiting";
  // Stay open while sending, so the patient sees the outcome, then close on its own.
  useEffect(() => {
    if (delivery === "sending") return;
    const id = window.setTimeout(() => done.current(), waiting ? 12_000 : 6000);
    return () => window.clearTimeout(id);
  }, [delivery, waiting]);
  const line =
    delivery === "waiting"
      ? "Saved, but not delivered yet: there's no internet. It will send by itself when the connection is back. For help now, use the call bell."
      : delivery === "sending"
        ? "Sending to the nurse station…"
        : urgent
          ? "Marked urgent. The nurse station has been alerted."
          : "Sent to the nurse station.";
  return (
    <div className="sent" onClick={onDone} role="alertdialog" aria-label={waiting ? "Message not delivered yet" : "Message sent"}>
      <div className="sent-card">
        <div className={`call-light${waiting ? " waiting" : urgent ? " urgent" : ""}`} aria-hidden="true" />
        <p className="said">"{text}"</p>
        <p aria-live="polite">{line}</p>
        <button className="btn btn-primary" onClick={onDone}>
          OK
        </button>
      </div>
    </div>
  );
}

/** The newest unanswered yes/no question from the last 30 minutes, if any. */
function openQuestion(messages: Message[]): Message | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.kind === "answer") return null; // the patient has answered the latest question
    if (m.kind === "question") return Date.now() - m.createdAt < 30 * 60_000 ? m : null;
  }
  return null;
}

function latestReply(messages: Message[]): Message | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.author === "patient") return null;
    return m;
  }
  return null;
}

// Unfinished work is kept on this tablet, so a refresh, a crash or the app being closed doesn't
// wipe a half-built message or a one-tap message that was still counting down. Kept for 30
// minutes; after that the moment has passed and the board starts clean.
const PENDING_MAX_MS = 30 * 60_000;
type Pending = { taps: Tile[]; oneTap: Tile | null; at: number };
const pendingKey = (code: string) => `hbt:pending:${code}`;

function readPending(code: string): { taps: Tile[]; oneTap: Tile | null } {
  try {
    const p = JSON.parse(localStorage.getItem(pendingKey(code)) || "null") as Pending | null;
    if (!p || Date.now() - p.at > PENDING_MAX_MS) return { taps: [], oneTap: null };
    const ok = (t: unknown): t is Tile => !!t && typeof (t as Tile).id === "string" && typeof (t as Tile).label === "string";
    return { taps: Array.isArray(p.taps) ? p.taps.filter(ok).slice(0, MAX_TAPS) : [], oneTap: ok(p.oneTap) ? p.oneTap : null };
  } catch {
    return { taps: [], oneTap: null };
  }
}

function usePending(code: string, taps: Tile[], oneTap: Tile | null) {
  useEffect(() => {
    try {
      if (!taps.length && !oneTap) localStorage.removeItem(pendingKey(code));
      else localStorage.setItem(pendingKey(code), JSON.stringify({ taps, oneTap, at: Date.now() } satisfies Pending));
    } catch {
      /* storage full or blocked: nothing more we can do */
    }
  }, [code, taps, oneTap]);
}

const AUTO_REASON = "Sent automatically: the patient stopped after tapping";

const POINTER_TEXT: Record<PointerStatus, string> = {
  off: "Head pointer off",
  loading: "Starting camera…",
  "no-camera": "Camera blocked: allow it in the browser",
  error: "Head pointer couldn't start",
  "no-face": "Can't see your face",
  tracking: "Head pointer on · press to re-centre",
};

const BLINK_TEXT: Record<BlinkStatus, string> = {
  off: "Blink switch off",
  loading: "Starting camera…",
  "no-camera": "Camera blocked: allow it in the browser",
  error: "Blink switch couldn't start",
  "no-face": "Can't see your face",
  watching: "Watching for a long blink",
  closed: "Eyes closed…",
};

function BlinkIndicator({ status, videoRef }: { status: BlinkStatus; videoRef: RefObject<HTMLVideoElement | null> }) {
  return (
    <div className={`blink-pill blink-${status}`} role="status" aria-live="polite">
      <video ref={videoRef} className="blink-cam" muted playsInline aria-hidden="true" />
      <span>{BLINK_TEXT[status]}</span>
    </div>
  );
}

/** What the tablet says when a tile is tapped: "Chest pain 7/10" becomes "Chest pain, 7 out of 10". */
function spokenLabel(t: Tile): string {
  return t.label.replace(/\s*pain (\d+)\/10$/, " pain, $1 out of 10");
}
