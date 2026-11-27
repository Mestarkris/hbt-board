import type { Tile } from "./vocabulary";

/**
 * Last-resort composer used when no AI is reachable at all (no on-device model and no
 * network). It never invents anything: it only joins the phrases the patient tapped.
 */
export function composeOffline(taps: Tile[]): string[] {
  const by = (k: Tile["kind"]) => taps.filter((t) => t.kind === k);
  const parts: string[] = [];

  const feelings = by("feel");
  const breathe = feelings.find((f) => f.id === "breathe");
  if (breathe) parts.push(breathe.phrase + ".");
  const otherFeelings = feelings.filter((f) => f.id !== "breathe").map((f) => f.phrase);
  if (otherFeelings.length) parts.push(`I feel ${joinList(otherFeelings)}.`);

  const pains = by("body").map((t) => t.phrase);
  if (pains.length) parts.push(`I have ${joinList(pains)}.`);

  const needs = by("need").map((t) => t.phrase);
  if (needs.length) parts.push(`I need ${joinList(needs)}.`);

  const people = by("person").map((t) => t.phrase);
  if (people.length) parts.push(`Please call ${joinList(people)}.`);

  by("ask").forEach((t) => parts.push(t.phrase));
  by("quick").forEach((t) => parts.push(t.phrase));

  const plain = capitalise(parts.join(" ").trim());
  const urgent = taps.some((t) => t.urgent);
  return [
    plain,
    `Please, ${/^I\b/.test(plain) ? plain : plain.charAt(0).toLowerCase() + plain.slice(1)}`,
    urgent ? `Urgent: ${plain} Please come now.` : `${plain} Please come when you can.`,
  ];
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
