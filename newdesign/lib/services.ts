import type {
  CopyProposal, FileId, FileVersion, Finding, Project, ScreenId, TargetElement,
} from "./domain";

export interface WorkspaceSnapshot {
  readonly project: Project;
  /** Reads the exact immutable version identified by the snapshot. */
  readVersion(version: FileVersion, signal?: AbortSignal): Promise<Uint8Array>;
}

export interface ProjectInspector {
  inspect(snapshot: WorkspaceSnapshot, signal?: AbortSignal): Promise<{
    projectId: Project["id"];
    findings: Finding[];
    elements: TargetElement[];
  }>;
}

export interface CopyAssistant {
  propose(input: {
    snapshot: WorkspaceSnapshot;
    finding: Finding;
    element: TargetElement;
    instruction: string;
  }, signal?: AbortSignal): Promise<CopyProposal>;
}

export interface ProjectRuntime {
  open(input: {
    snapshot: WorkspaceSnapshot;
    screenId: ScreenId;
    files: ReadonlyMap<FileId, FileVersion>;
  }, signal?: AbortSignal): Promise<{
    /** An isolated preview URL. The caller disposes it after closing the preview. */
    url: string;
    dispose(): void;
  }>;
}
