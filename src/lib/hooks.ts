import { useEffect, useState } from "react";
import { currentSettings, onSettings } from "./firebase";
import type { WardSettings } from "./settings";
import { store, type Board, type Message, type Role } from "./store";

export function useWardSettings(): WardSettings {
  const [s, setS] = useState(currentSettings);
  useEffect(() => {
    const off = onSettings(setS);
    return () => {
      off();
    };
  }, []);
  return s;
}

/** Register this device as a member of the board (needed before Firestore lets it read). */
export function useJoin(code: string | undefined, role: Role): "joining" | "ok" | "missing" {
  const [state, setState] = useState<"joining" | "ok" | "missing">("joining");
  useEffect(() => {
    if (!code) return;
    let live = true;
    setState("joining");
    store
      .joinBoard(code, role)
      .then((b) => live && setState(b ? "ok" : "missing"))
      .catch(() => live && setState("missing"));
    return () => {
      live = false;
    };
  }, [code, role]);
  return state;
}

export function useBoard(code: string | undefined): { board: Board | null; loading: boolean } {
  const [board, setBoard] = useState<Board | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!code) return;
    setLoading(true);
    return store.watchBoard(code, (b) => {
      setBoard(b);
      setLoading(false);
    });
  }, [code]);
  return { board, loading };
}

export function useMessages(code: string | undefined): Message[] {
  const [msgs, setMsgs] = useState<Message[]>([]);
  useEffect(() => {
    if (!code) return;
    return store.watchMessages(code, setMsgs);
  }, [code]);
  return msgs;
}
