import "server-only";
import type { InspectionInput } from "../inspection-input";
import { isPrivateSource } from "../journey-analysis";

export function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function text(value: unknown, max: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

export function array(value: unknown, max: number): value is unknown[] {
  return Array.isArray(value) && value.length <= max;
}

const screen = (value: unknown) => text(value, 80) && /^screen:[\w-]+$/.test(value);
const edge = (value: unknown) => text(value, 80) && /^edge-[\w-]+$/.test(value);
const file = (value: unknown) => text(value, 1024) && /\.(?:html?|m?js|cjs)$/i.test(value) &&
  !/[\\:]/.test(value) && !isPrivateSource(value) &&
  value.split("/").every((part) => part && !/^(?:api[-_.]?keys?|tokens?|passwords?)(?:[._-]|$)/i.test(part));
const positive = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const optionalText = (value: unknown, cap: number) => typeof value === "string" && value.length <= cap;

function location(value: unknown) {
  return object(value) && file(value.file) && positive(value.line) && positive(value.column);
}

export function readInspectionRequest(value: unknown, minimumSteps = 2): InspectionInput | null {
  if (!object(value) || !text(value.projectId, 100) || !/^project:[\w-]+$/.test(value.projectId) ||
      !object(value.journey) || !array(value.sources, 48)) return null;
  const { journey } = value;
  if (typeof journey.index !== "number" || !Number.isSafeInteger(journey.index) || journey.index < 0 || !text(journey.name, 160) ||
      !array(journey.steps, 24) || journey.steps.length < minimumSteps ||
      !array(journey.transitions, 23) || !array(journey.branches, 32)) return null;
  const steps = journey.steps;
  const screens = new Set<unknown>();
  for (const item of steps) {
    if (!object(item) || !screen(item.screen) || screens.has(item.screen) || !text(item.label, 160) || !file(item.file)) return null;
    screens.add(item.screen);
  }
  const ids = new Map<string, Set<unknown>>();
  for (const item of [...journey.transitions, ...journey.branches]) {
    if (!object(item) || !edge(item.id) || typeof item.id !== "string" || ids.has(item.id) || !screens.has(item.from) ||
        (item.to !== undefined && !screen(item.to)) || (item.state !== undefined && !text(item.state, 180)) ||
        !["confirmed", "unconfirmed"].includes(String(item.codeStatus)) || item.browserStatus !== "not-recorded" ||
        !["html", "script"].includes(String(item.kind)) || !["forward", "branch", "menu", "back"].includes(String(item.role)) ||
        !text(item.trigger, 170) || !optionalText(item.condition, 400) || !optionalText(item.destination, 280) ||
        !location(item.evidence) || (item.registration !== undefined && !location(item.registration))) return null;
    const from = steps.find((step) => object(step) && step.screen === item.from);
    ids.set(item.id, new Set([object(from) ? from.file : undefined, (item.evidence as { file: string }).file,
      (item.registration as { file: string } | undefined)?.file]));
  }
  const seen = new Set<string>();
  let size = 0;
  for (const entry of value.sources) {
    if (!object(entry) || typeof entry.connectionId !== "string" || !ids.has(entry.connectionId) ||
        seen.has(entry.connectionId) || !array(entry.excerpts, 3)) return null;
    seen.add(entry.connectionId);
    for (const excerpt of entry.excerpts) {
      if (!object(excerpt) || !file(excerpt.file) || !ids.get(entry.connectionId)?.has(excerpt.file) ||
          !["transition", "registration", "control"].includes(String(excerpt.kind)) ||
          !text(excerpt.versionId, 100) || !excerpt.versionId.startsWith("version:") ||
          !positive(excerpt.anchorLine) || !array(excerpt.lines, 31) || !excerpt.lines.length) return null;
      let previous = 0;
      let hasAnchor = false;
      for (const line of excerpt.lines) {
        if (!object(line) || !positive(line.line) || (previous !== 0 && line.line !== previous + 1) ||
            !optionalText(line.text, 360)) return null;
        previous = line.line as number;
        if (previous === excerpt.anchorLine) hasAnchor = true;
        size += (line.text as string).length + 1;
      }
      if (!hasAnchor || size > 32_000) return null;
    }
  }
  return value as InspectionInput;
}
