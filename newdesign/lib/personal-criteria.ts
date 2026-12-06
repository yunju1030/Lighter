import workbook from "../data/personal-taxonomy.json";
import library from "../../app/library-patterns.json";

export const personalCriteriaVersion = "personal-zip-2026-12-06-v7";
const sqlite: Record<string, string[]> = {
  hierarchy: ["choice_hierarchy"],
  cancel: ["cancel_channel", "cancel_friction", "cancel_discoverability"],
  hidden: ["withdrawal_disclosure", "withdrawal_misstatement"],
  repeat: ["repeated_interference"],
};
const staticIds: Record<string, string[]> = { drip: ["2"], preselect: ["3"], cancel: ["10"] };

export const personalTypes = workbook.types.map((entry) => {
  const position = library.findIndex(({ name }) => name === entry.name);
  if (position < 0) throw new Error("Workbook type has no matching library type: " + entry.id);
  const { id, definition } = library[position];
  return { ...entry, appId: id, officialId: String(position + 1), sqliteIds: sqlite[id] ?? [],
    staticIds: staticIds[id] ?? [], libraryDefinition: definition };
});

export function personalType(idOrName: string) {
  return personalTypes.find((item) => item.id === idOrName || item.appId === idOrName || item.name === idOrName ||
    "official:" + item.officialId === idOrName || item.sqliteIds.includes(idOrName) || item.staticIds.includes(idOrName));
}
