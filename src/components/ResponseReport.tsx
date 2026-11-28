import { useEffect, useMemo, useState } from "react";
import { useBoard, useMessages } from "../lib/hooks";
import type { Message } from "../lib/store";

/** Patient calls a nurse should answer: everything the patient sent except answers to questions. */
export function calls(msgs: Message[]): Message[] {
  return msgs.filter((m) => m.author === "patient" && m.kind !== "answer");
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const fmt = (ms: number | null) => (ms === null ? "–" : ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${(ms / 60_000).toFixed(1)} min`);

interface Stats {
  calls: number;
  urgent: number;
  times: number[];
  urgentTimes: number[];
  open: number;
}

function statsFor(msgs: Message[], since: number): Stats {
  const cs = calls(msgs).filter((m) => m.createdAt >= since);
  const timed = cs.filter((m) => m.respondedAt);
  return {
    calls: cs.length,
    urgent: cs.filter((m) => m.urgent).length,
    times: timed.map((m) => m.respondedAt! - m.createdAt),
    urgentTimes: timed.filter((m) => m.urgent).map((m) => m.respondedAt! - m.createdAt),
    open: cs.filter((m) => m.status !== "coming" && m.status !== "done").length,
  };
}

function Row({ code, since, onStats }: { code: string; since: number; onStats: (code: string, s: Stats) => void }) {
  const { board } = useBoard(code);
  const msgs = useMessages(code);
  const s = useMemo(() => statsFor(msgs, since), [msgs, since]);
  useEffect(() => onStats(code, s), [code, s]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <tr>
      <th scope="row">{board?.bedLabel ?? code}</th>
      <td>{s.calls}</td>
      <td>{s.urgent}</td>
      <td>{fmt(median(s.urgentTimes))}</td>
      <td>{fmt(median(s.times))}</td>
      <td>{fmt(s.times.length ? Math.max(...s.times) : null)}</td>
      <td className={s.open ? "open" : ""}>{s.open}</td>
    </tr>
  );
}

/** How fast calls were answered this shift (the first "On my way" or "Done"), per bed and overall. */
export function ResponseReport({ beds, onClose }: { beds: string[]; onClose: () => void }) {
  const [hours, setHours] = useState(12);
  const since = useMemo(() => Date.now() - hours * 3_600_000, [hours]);
  const [all, setAll] = useState<Record<string, Stats>>({});
  const total = Object.values(all);
  const urgentT = total.flatMap((s) => s.urgentTimes);
  const allT = total.flatMap((s) => s.times);
  return (
    <section className="side-panel report" aria-label="Response times">
      <div className="report-head">
        <h3>Response times</h3>
        <label>
          Last{" "}
          <select className="select select-sm" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            <option value={12}>12 hours</option>
            <option value={24}>24 hours</option>
            <option value={168}>7 days</option>
          </select>
        </label>
        <button className="btn btn-sm btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="report-kpis">
        <p>
          <strong>{fmt(median(urgentT))}</strong> typical answer to an urgent call
        </p>
        <p>
          <strong>{fmt(median(allT))}</strong> typical answer to any call
        </p>
        <p>
          <strong>{total.reduce((n, s) => n + s.open, 0)}</strong> calls still open
        </p>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Bed</th>
              <th scope="col">Calls</th>
              <th scope="col">Urgent</th>
              <th scope="col">Urgent answered in</th>
              <th scope="col">Any answered in</th>
              <th scope="col">Slowest</th>
              <th scope="col">Open</th>
            </tr>
          </thead>
          <tbody>
            {beds.map((c) => (
              <Row key={c} code={c} since={since} onStats={(code, s) => setAll((a) => ({ ...a, [code]: s }))} />
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">"Answered" is the first On my way or Done. Times are medians. Calls answered before this report existed have no time.</p>
    </section>
  );
}
