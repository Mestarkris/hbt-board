import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocFromCache,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from "firebase/firestore";
import type { AISource } from "./ai";
import { ensureUser, firebaseEnabled, firestore } from "./firebase";

export type Role = "patient" | "nurse" | "family";
export type Status = "new" | "seen" | "coming" | "done";

export interface Board {
  code: string;
  bedLabel: string;
  patientName: string; // first name or nickname only; optional
  patientLang: string;
  staffLang: string;
  createdAt: number;
  /** What the patient has tapped but not sent yet, shown live at the nurse station. */
  draft?: { taps: string[]; at: number } | null;
  /** The bedside tablet's last check-in, so the station notices a flat battery or a dead tablet. */
  seen?: TabletSeen | null;
  /** Tiles made for this patient by family or staff ("My dog Bisi", "Call Mum"). */
  customTiles?: CustomTile[];
  /** Shown on the bedside orientation screen: where the patient is and who is caring for them. */
  careTeam?: CareTeam | null;
}

export interface CustomTile {
  id: string;
  label: string;
  icon: string;
  phrase: string;
  /** Small JPEG data URL, optional. */
  photo?: string;
}

export interface CareTeam {
  place: string;
  nurse: string;
}

export interface TabletSeen {
  at: number;
  /** 0-1, or null where the browser doesn't report it (iPad, Firefox). */
  battery: number | null;
  charging: boolean | null;
}

/** text: an ordinary message. question: a nurse asks, the bedside shows Yes / No / Not sure.
 *  answer: the patient's reply to a question. voice: a family voice note. */
export type MessageKind = "text" | "question" | "answer" | "voice";

/** How a piece of AI work was done, for the "how was this written" panel. */
export interface AIInfo {
  ms?: number;
  model?: string;
  /** Names were swapped for a placeholder before the text went to the cloud. */
  redacted?: boolean;
}

export interface Message {
  id: string;
  kind?: MessageKind;
  /** For an answer: the question it answers. */
  replyTo?: string;
  /** For a voice note: the recording as a data URL, and its length. */
  audio?: string;
  audioS?: number;
  ai?: AIInfo;
  /** Why it was marked urgent, when the tablet's own safety check decided it. */
  urgentWhy?: string;
  /** When a nurse first answered it (On my way or Done), for response times. */
  respondedAt?: number;
  author: Role;
  authorName?: string;
  original: string;
  originalLang: string;
  translated: string;
  translatedLang: string;
  urgent: boolean;
  source: AISource;
  routeReason: string;
  taps?: string[];
  status: Status;
  createdAt: number;
  /** Saved on this device but not yet confirmed by the server (no internet, or still sending). */
  pending?: boolean;
}

export type NewMessage = Omit<Message, "id" | "createdAt" | "status">;

export interface Store {
  createBoard(b: Omit<Board, "code" | "createdAt">): Promise<Board>;
  joinBoard(code: string, role: Role): Promise<Board | null>;
  watchBoard(code: string, cb: (b: Board | null) => void): () => void;
  updateBoard(code: string, patch: Partial<Board>): Promise<void>;
  watchMessages(code: string, cb: (m: Message[]) => void): () => void;
  addMessage(code: string, m: NewMessage): Promise<void>;
  /** Change a message's status. The first "coming" or "done" also stamps when it was answered. */
  setStatus(code: string, id: string, status: Status, firstResponse?: boolean): Promise<void>;
  /** Share the half-built message (tile labels) with the care team; [] clears it. */
  setDraft(code: string, taps: string[]): void;
  /** The bedside tablet checks in (about once a minute) with its battery level. */
  checkIn(code: string, battery: { level: number | null; charging: boolean | null }): void;
}

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export function normaliseCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

// ---------- Firestore ----------

const firestoreStore: Store = {
  async createBoard(b) {
    const user = await ensureUser();
    const board: Board = { ...b, code: newCode(), createdAt: Date.now() };
    await setDoc(doc(firestore(), "boards", board.code), {
      ...board,
      createdAt: serverTimestamp(),
      members: { [user!.uid]: "patient" },
    });
    return board;
  },
  async joinBoard(code, role) {
    const user = await ensureUser();
    const ref = doc(firestore(), "boards", code);
    // A tablet that has already joined opens straight from its saved copy, so a board reloaded
    // with no internet still works instead of waiting on the server.
    try {
      const cached = await getDocFromCache(ref);
      const members = (cached.data()?.members ?? {}) as Record<string, string>;
      if (cached.exists() && members[user!.uid] === role) return fromBoardDoc(cached.id, cached.data());
    } catch {
      /* not saved on this device yet: join through the server below */
    }
    // Add ourselves to the member list first; security rules allow a signed-in user to
    // add only their own uid, and only to a board whose (unguessable) code they know.
    try {
      await updateDoc(ref, { [`members.${user!.uid}`]: role });
    } catch {
      return null;
    }
    const snap = await getDoc(ref);
    return snap.exists() ? fromBoardDoc(snap.id, snap.data()) : null;
  },
  watchBoard(code, cb) {
    return onSnapshot(
      doc(firestore(), "boards", code),
      (snap) => cb(snap.exists() ? fromBoardDoc(snap.id, snap.data()) : null),
      () => cb(null),
    );
  },
  async updateBoard(code, patch) {
    await updateDoc(doc(firestore(), "boards", code), patch);
  },
  watchMessages(code, cb) {
    const q = query(collection(firestore(), "boards", code, "messages"), orderBy("createdAt", "asc"), limit(300));
    // Metadata changes are included so each message reports whether the server has it yet:
    // the bedside must never claim "sent" for a message still waiting for the internet.
    return onSnapshot(q, { includeMetadataChanges: true }, (snap) =>
      cb(snap.docs.map((d) => ({ ...fromMessageDoc(d.id, d.data({ serverTimestamps: "estimate" })), pending: d.metadata.hasPendingWrites }))),
    );
  },
  async addMessage(code, m) {
    await ensureUser();
    // Not awaited on purpose: with the persistent cache the write lands locally at once
    // and syncs later, so the bedside never waits on hospital Wi-Fi.
    void addDoc(collection(firestore(), "boards", code, "messages"), {
      ...stripUndefined(m),
      status: "new",
      createdAt: serverTimestamp(),
    });
  },
  async setStatus(code, id, status, firstResponse) {
    void updateDoc(
      doc(firestore(), "boards", code, "messages", id),
      firstResponse ? { status, respondedAt: serverTimestamp() } : { status },
    );
  },
  setDraft(code, taps) {
    void updateDoc(doc(firestore(), "boards", code), {
      draft: taps.length ? { taps: taps.slice(0, 10), at: serverTimestamp() } : null,
    }).catch(() => undefined);
  },
  checkIn(code, b) {
    // Skipped while offline: queued check-ins would only replay as a burst later.
    if (!navigator.onLine) return;
    void updateDoc(doc(firestore(), "boards", code), {
      seen: { at: serverTimestamp(), battery: b.level, charging: b.charging },
    }).catch(() => undefined);
  },
};

function toMillis(v: unknown): number {
  if (v instanceof Timestamp) return v.toMillis();
  if (typeof v === "number") return v;
  return Date.now(); // pending server timestamp
}

function fromDraft(v: unknown): Board["draft"] {
  if (!v || typeof v !== "object") return null;
  const d = v as { taps?: unknown; at?: unknown };
  const taps = Array.isArray(d.taps) ? d.taps.map(String) : [];
  return taps.length ? { taps, at: toMillis(d.at) } : null;
}

function fromSeen(v: unknown): Board["seen"] {
  if (!v || typeof v !== "object") return null;
  const d = v as { at?: unknown; battery?: unknown; charging?: unknown };
  return {
    at: toMillis(d.at),
    battery: typeof d.battery === "number" ? d.battery : null,
    charging: typeof d.charging === "boolean" ? d.charging : null,
  };
}

function fromBoardDoc(id: string, d: Record<string, unknown>): Board {
  return {
    code: id,
    bedLabel: String(d.bedLabel ?? ""),
    patientName: String(d.patientName ?? ""),
    patientLang: String(d.patientLang ?? "en"),
    staffLang: String(d.staffLang ?? "en"),
    createdAt: toMillis(d.createdAt),
    draft: fromDraft(d.draft),
    seen: fromSeen(d.seen),
    customTiles: Array.isArray(d.customTiles) ? (d.customTiles as CustomTile[]) : [],
    careTeam: d.careTeam && typeof d.careTeam === "object" ? (d.careTeam as CareTeam) : null,
  };
}

function fromMessageDoc(id: string, d: Record<string, unknown>): Message {
  return {
    ...(d as unknown as Message),
    id,
    createdAt: toMillis(d.createdAt),
    respondedAt: d.respondedAt ? toMillis(d.respondedAt) : undefined,
  };
}

function stripUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

// ---------- Demo mode: this browser only, synced across tabs ----------

const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("hbt-board") : null;
const bump = (code: string) => channel?.postMessage(code);

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage full or blocked: the session still works in memory */
  }
}

function subscribe(code: string, fire: () => void): () => void {
  fire();
  const onMsg = (e: MessageEvent) => e.data === code && fire();
  const onStorage = (e: StorageEvent) => e.key?.endsWith(code) && fire();
  channel?.addEventListener("message", onMsg);
  window.addEventListener("storage", onStorage);
  window.addEventListener(`hbt:${code}`, fire);
  return () => {
    channel?.removeEventListener("message", onMsg);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(`hbt:${code}`, fire);
  };
}
const localBump = (code: string) => {
  bump(code);
  window.dispatchEvent(new Event(`hbt:${code}`));
};

const localStore: Store = {
  async createBoard(b) {
    const board: Board = { ...b, code: newCode(), createdAt: Date.now() };
    write(`hbt:board:${board.code}`, board);
    return board;
  },
  async joinBoard(code) {
    return read<Board | null>(`hbt:board:${code}`, null);
  },
  watchBoard(code, cb) {
    return subscribe(code, () => cb(read<Board | null>(`hbt:board:${code}`, null)));
  },
  async updateBoard(code, patch) {
    const b = read<Board | null>(`hbt:board:${code}`, null);
    if (b) write(`hbt:board:${code}`, { ...b, ...patch });
    localBump(code);
  },
  watchMessages(code, cb) {
    return subscribe(code, () => cb(read<Message[]>(`hbt:msgs:${code}`, [])));
  },
  async addMessage(code, m) {
    const list = read<Message[]>(`hbt:msgs:${code}`, []);
    // Demo mode has no server, so it imitates one: while the browser is offline a message
    // waits as "pending" and is delivered when the connection returns (see flushLocalPending).
    list.push({ ...m, id: crypto.randomUUID(), status: "new", createdAt: Date.now(), pending: !navigator.onLine });
    write(`hbt:msgs:${code}`, list.slice(-300));
    localBump(code);
  },
  async setStatus(code, id, status, firstResponse) {
    const list = read<Message[]>(`hbt:msgs:${code}`, []);
    write(
      `hbt:msgs:${code}`,
      list.map((m) => (m.id === id ? { ...m, status, ...(firstResponse ? { respondedAt: Date.now() } : {}) } : m)),
    );
    localBump(code);
  },
  setDraft(code, taps) {
    const b = read<Board | null>(`hbt:board:${code}`, null);
    if (b) write(`hbt:board:${code}`, { ...b, draft: taps.length ? { taps: taps.slice(0, 10), at: Date.now() } : null });
    localBump(code);
  },
  checkIn(code, bat) {
    if (!navigator.onLine) return;
    const b = read<Board | null>(`hbt:board:${code}`, null);
    if (b) write(`hbt:board:${code}`, { ...b, seen: { at: Date.now(), battery: bat.level, charging: bat.charging } });
    localBump(code);
  },
};

export const store: Store = firebaseEnabled ? firestoreStore : localStore;

// Demo mode: deliver messages that were waiting for the connection.
function flushLocalPending() {
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith("hbt:msgs:")) continue;
    const list = read<Message[]>(key, []);
    if (!list.some((m) => m.pending)) continue;
    write(key, list.map((m) => ({ ...m, pending: false })));
    localBump(key.slice("hbt:msgs:".length));
  }
}
if (typeof window !== "undefined") window.addEventListener("online", flushLocalPending);
