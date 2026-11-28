import { painPoints } from "../components/PainTrend";
import type { Board, Message } from "./store";

// Export a bed's conversation as a FHIR R4 Bundle, the standard hospital record systems import:
// each message is a Communication, each pain score an Observation (LOINC 72514-3, 0-10 pain).
// No hospital numbers or full names are stored in HBT Board, so the subject is the bed label.

const iso = (ms: number) => new Date(ms).toISOString();
const urn = (id: string) => `urn:uuid:${id}`;

function uuid(seed: string): string {
  // Stable per message, so exporting twice gives the same ids.
  let h = 0x811c9dc5;
  const hex: string[] = [];
  for (let round = 0; round < 4; round++) {
    for (const c of `${round}:${seed}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
    hex.push(h.toString(16).padStart(8, "0"));
  }
  const s = hex.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-4${s.slice(13, 16)}-a${s.slice(17, 20)}-${s.slice(20, 32)}`;
}

export function toFhirBundle(board: Board, msgs: Message[]): object {
  const subject = { display: `${board.bedLabel} (HBT Board ${board.code})` };
  const who = (m: Message) =>
    m.author === "patient"
      ? { display: board.patientName ? `Patient (${board.patientName})` : "Patient" }
      : m.author === "nurse"
        ? { display: m.authorName ? `Nurse ${m.authorName}` : "Nurse" }
        : { display: m.authorName ? `Family (${m.authorName})` : "Family" };
  const comms = msgs
    .filter((m) => !m.pending)
    .map((m) => {
      const fromPatient = m.author === "patient";
      const staffText = fromPatient ? m.translated : m.original;
      const otherText = fromPatient ? m.original : m.translated;
      const payload: object[] = [{ contentString: staffText }];
      if (otherText && otherText !== staffText) payload.push({ contentString: `[${fromPatient ? m.originalLang : m.translatedLang}] ${otherText}` });
      if (m.audio) payload.push({ contentAttachment: { contentType: m.audio.slice(5, m.audio.indexOf(";")), title: `Voice note, ${m.audioS ?? "?"} s` } });
      return {
        fullUrl: urn(uuid(m.id)),
        resource: {
          resourceType: "Communication",
          id: uuid(m.id),
          status: "completed",
          category: [{ text: m.kind === "question" ? "Yes/no question" : m.kind === "answer" ? "Answer" : fromPatient ? "Patient message" : `Message from ${m.author}` }],
          priority: m.urgent ? "urgent" : "routine",
          subject,
          sent: iso(m.createdAt),
          sender: who(m),
          recipient: [fromPatient ? { display: "Care team" } : { display: "Patient" }],
          ...(m.replyTo ? { inResponseTo: [{ reference: urn(uuid(m.replyTo)) }] } : {}),
          payload,
          note: [
            { text: `AI: ${m.source === "on_device" ? "on device" : m.source === "in_cloud" ? "cloud" : "none"}. ${m.routeReason}` },
            ...(m.urgentWhy ? [{ text: `Urgent by bedside safety check: ${m.urgentWhy}` }] : []),
            ...(m.taps?.length ? [{ text: `Tapped: ${m.taps.join(" + ")}` }] : []),
            ...(m.respondedAt ? [{ text: `First answered ${iso(m.respondedAt)}` }] : []),
          ],
        },
      };
    });
  const pains = painPoints(msgs).map((p, i) => ({
    fullUrl: urn(uuid(`pain-${p.at}-${p.part}-${i}`)),
    resource: {
      resourceType: "Observation",
      id: uuid(`pain-${p.at}-${p.part}-${i}`),
      status: "final",
      category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/observation-category", code: "survey", display: "Survey" }] }],
      code: {
        coding: [{ system: "http://loinc.org", code: "72514-3", display: "Pain severity - 0-10 verbal numeric rating [Score] - Reported" }],
        text: "Pain score",
      },
      subject,
      effectiveDateTime: iso(p.at),
      valueInteger: p.level,
      bodySite: { text: p.part },
      performer: [{ display: "Patient, via HBT Board body map" }],
    },
  }));
  return {
    resourceType: "Bundle",
    type: "collection",
    timestamp: new Date().toISOString(),
    meta: { tag: [{ display: "Exported from HBT Board" }] },
    entry: [...comms, ...pains],
  };
}

export function downloadFhir(board: Board, msgs: Message[]) {
  const blob = new Blob([JSON.stringify(toFhirBundle(board, msgs), null, 2)], { type: "application/fhir+json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `hbt-${board.code}-${new Date().toISOString().slice(0, 10)}.fhir.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
