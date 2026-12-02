import { readPage, writeZip, type AppliedChanges, type SiteBundle } from "./archive.ts";
import { inspectPage } from "./inspection.ts";

import { editHtml } from "./edit.ts";
import type { Edits } from "../editor/edits.ts";
export function editedSiteFiles(bundle: SiteBundle, changes: AppliedChanges, edits: Edits = {}) {
  return bundle.files.map((file) => {
    const applied = Object.hasOwn(changes, file.path) ? changes[file.path] : [];
    const direct = Object.hasOwn(edits,file.path) ? edits[file.path] : {};
    if (!applied.length && !Object.keys(direct).length) return file;
    const source = readPage(bundle, file.path);
    const { findings } = inspectPage(source);
    return { ...file, bytes: new TextEncoder().encode(editHtml(source,direct,findings.filter(item=>item.patch&&applied.includes(item.id)).map(item=>String(item.offset))).html) };
  });
}

export function exportSite(bundle: SiteBundle, changes: AppliedChanges, edits: Edits = {}) {
  return writeZip(editedSiteFiles(bundle, changes, edits));
}


