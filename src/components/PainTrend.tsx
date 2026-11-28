import type { Message } from "../lib/store";

const PAIN = /^(.*) pain (\d+)\/10$/;

export interface PainPoint {
  at: number;
  part: string;
  level: number;
}

/** Pain scores the patient reported with the body map, oldest first. */
export function painPoints(msgs: Message[]): PainPoint[] {
  return msgs
    .filter((m) => m.author === "patient")
    .flatMap((m) =>
      (m.taps ?? []).flatMap((t) => {
        const x = PAIN.exec(t);
        return x ? [{ at: m.createdAt, part: x[1], level: Number(x[2]) }] : [];
      }),
    );
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** One line for handover: "Chest: 4 (01:10) → 7 (03:20)". */
export function painSummary(points: PainPoint[]): string {
  const parts = [...new Set(points.map((p) => p.part))];
  return parts
    .map((part) => {
      const ps = points.filter((p) => p.part === part).slice(-5);
      return `${part}: ${ps.map((p) => `${p.level} (${clock(p.at)})`).join(" → ")}`;
    })
    .join("; ");
}

/** Pain over time, one small chart per body part, with the urgent level marked. */
export function PainTrend({ msgs, urgentLevel }: { msgs: Message[]; urgentLevel: number }) {
  const points = painPoints(msgs);
  if (!points.length) return null;
  const parts = [...new Set(points.map((p) => p.part))];
  const t0 = points[0].at;
  const t1 = Math.max(Date.now(), points.at(-1)!.at + 1);
  const W = 260;
  const H = 70;
  const x = (t: number) => 8 + ((t - t0) / (t1 - t0)) * (W - 16);
  const y = (l: number) => 6 + (1 - l / 10) * (H - 12);
  return (
    <section className="pain-trend" aria-label="Pain scores over time">
      <h3>Pain reported</h3>
      <div className="pain-rows">
        {parts.map((part) => {
          const ps = points.filter((p) => p.part === part);
          const last = ps.at(-1)!;
          const prev = ps.at(-2);
          const trend = !prev ? "" : last.level > prev.level ? "rising" : last.level < prev.level ? "falling" : "steady";
          const high = last.level >= urgentLevel;
          return (
            <figure key={part} className={`pain-row${high ? " high" : ""}`}>
              <figcaption>
                <strong>{part}</strong>
                <span className="now">{last.level}/10</span>
                <small>
                  {trend ? `${trend} from ${prev!.level} · ` : ""}
                  {clock(last.at)}
                </small>
              </figcaption>
              <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${part} pain: ${ps.map((p) => `${p.level} at ${clock(p.at)}`).join(", ")}`}>
                <line className="limit" x1={0} x2={W} y1={y(urgentLevel)} y2={y(urgentLevel)} />
                <polyline className="line" points={ps.map((p) => `${x(p.at)},${y(p.level)}`).join(" ")} />
                {ps.map((p, i) => (
                  <circle key={i} className={p.level >= urgentLevel ? "dot high" : "dot"} cx={x(p.at)} cy={y(p.level)} r={i === ps.length - 1 ? 4.5 : 3} />
                ))}
              </svg>
            </figure>
          );
        })}
      </div>
      <p className="pain-key">Dashed line: urgent at {urgentLevel}/10 and above.</p>
    </section>
  );
}
