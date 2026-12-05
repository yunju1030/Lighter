export type ProjectId = `project:${string}`;
export type FileId = `file:${string}`;
export type VersionId = `version:${string}`;
export type PageId = `page:${string}`;
export type ScreenId = `screen:${string}`;
export type ElementId = `element:${string}`;
export type FindingId = `finding:${string}`;
export type ProposalId = `proposal:${string}`;
export type HistoryId = `history:${string}`;

export type SourceFile = {
  id: FileId;
  path: string;
  originalPath?: string;
  originalVersionId: VersionId;
  workingVersionId: VersionId;
};

export type FileVersion = {
  id: VersionId;
  fileId: FileId;
  parentId: VersionId | null;
  bytesRef: string;
};

export type Page = { id: PageId; title: string; entryFileId: FileId };

export type Screen = {
  id: ScreenId;
  pageId: PageId;
  title: string;
  state: "default" | "modal" | "complete";
};

export type Transition = {
  id: string;
  from: ScreenId;
  to: ScreenId;
  triggerElementId: ElementId;
  label: string;
};

export type SourceLocation = {
  fileId: FileId;
  versionId: VersionId;
  start: number;
  end: number;
  line: number;
  column: number;
};

export type TargetElement = {
  id: ElementId;
  screenId: ScreenId;
  selector: string;
  text: string;
  source: SourceLocation;
};

export type Finding = {
  id: FindingId;
  elementId: ElementId;
  severity: "high" | "medium";
  title: string;
  category: string;
  rationale: string;
};

export type Selection = { screenId: ScreenId; findingId?: FindingId } | null;

export type CopyProposal = {
  id: ProposalId;
  projectId: ProjectId;
  findingId: FindingId;
  target: Pick<TargetElement, "id" | "screenId" | "source">;
  before: string;
  after: string;
  rationale: string;
};

export type ProposalState =
  | { status: "idle" }
  | { status: "review" | "stale"; proposal: CopyProposal }
  | { status: "applied"; proposal: CopyProposal; historyId: HistoryId };

type VersionChange = { fileId: FileId; from: VersionId; to: VersionId };

export type HistoryEntry = {
  id: HistoryId; at: string; change: VersionChange; additionalChanges?: VersionChange[]; reviewItemId?: string;
} & (
  | { kind: "apply"; proposalId: ProposalId }
  | { kind: "undo"; revertsId: HistoryId }
);

export type Project = {
  figma?: import("./figma-review").FigmaReview;
  parentProjectId?: ProjectId;
  id: ProjectId;
  name: string;
  origin: "fixture" | "upload";
  runtime: "static-web";
  entryPageId: PageId;
  files: SourceFile[];
  versions: FileVersion[];
  pages: Page[];
  screens: Screen[];
  transitions: Transition[];
  elements: TargetElement[];
  findings: Finding[];
  history: HistoryEntry[];
};
