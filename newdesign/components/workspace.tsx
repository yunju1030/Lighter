"use client";

import {
  Check, ChevronDown, ChevronRight, CircleUserRound, Download, FileCode2, GitFork, Info, Layers2, PanelLeft, PanelRight, ScanSearch, Undo2, UserRound, UsersRound, Zap,
} from "lucide-react";
import Link from "next/link";
import { FigmaFindings, FigmaReviewPanel } from "./figma-review";
import { ProjectImportLinks } from "./project-import-links";
import { StudioInspectionStatus, StudioToolbar } from "./studio-toolbar";
import "./personal-studio.css";
import { PersonalDetails, PersonalNavigation, PersonalReviewProvider, usePersonalInspection } from "./personal-review";
import { useFindingRevisions } from "./use-finding-revisions";
import { useWorkingInspection } from "./use-working-inspection";
import { changedInspectionSource } from "../lib/working-inspection";
import { personalFigmaFindings, type PersonalFinding } from "../lib/personal-inspection";
import { usePathname } from "next/navigation";
import { hasProjection } from "./entry/project-projection";
import { Group, Panel, Separator, usePanelRef } from "react-resizable-panels";
import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Project, Screen, ScreenId, Selection } from "../lib/domain";
import type { CanvasView, CanvasViewport, SavedProject } from "../lib/import-project";
import { readProjectRecord, rememberScreen, saveCanvasView, saveLocalProjectView, updateProjectRecord } from "../lib/project-storage";
import { readReviewLocation, recordReviewLocation, type ReviewLocation } from "../lib/workspace-history";
import { applyCopyPatch, applyReviewRevision, exportWorkingZip, latestAppliedEdit, ProjectEditError, sendReviewHistory, undoCopyPatch } from "../lib/project-edits";
import { CanvasHint, frameWidth, JourneyCanvas, type OpenFrame } from "./canvas";
import type { CodeLink } from "../lib/journey-analysis";
import { arrangeJourney, journeyEdges } from "../lib/journey-layout";
import { JourneyEvidence } from "./journey-evidence";
import { FlowInspection, type FlowInspectionState } from "./flow-inspection";
import type { ReviewComparison } from "./review-revision-preview";
import type { ReviewRevision } from "../lib/review-revision";
import type { FlowInspectionResult } from "../lib/inspection-result";
import { TeamCommentMode, useTeamComments } from "./team-comments";
import { useTeamFrameLayout } from "./team-layout";
import { TeamEditingControls, type TeamEditing } from "./team-editing";
import { TeamProjectAccess } from "./team-project-access";
import type { TeamInspection, TeamProject } from "../lib/team-project";
import { ElementCard } from "./element-card";
import { FlowProjection } from "./entry/flow-projection";
import type { CopyPatch, CopyTarget } from "../lib/copy-suggestion";
import type { CanvasElementSelection, PickedPreviewElement, PreviewRect } from "../lib/preview-selection";

type RevisionState = { flow: number; index: number; screenId: ScreenId } & (
  | { status: "generating" }
  | { status: "message"; message: string }
  | { status: "ready"; comparison: ReviewComparison; baseWorkVersion?: string }
);

type WorkspaceSelection = NonNullable<Selection> & { element?: CanvasElementSelection; patch?: CopyPatch };

const mobileQuery = "(max-width: 950px)";
function subscribeToMobile(callback: () => void) {
  const media = window.matchMedia(mobileQuery);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
const isMobile = () => window.matchMedia(mobileQuery).matches;
const isDesktop = () => false;
const frameSpacing = frameWidth + 88;

function Navigation({ project, selection, pick, collapsed = false }: {
  project: Project; selection: Selection; pick: (selection: NonNullable<Selection>) => void; collapsed?: boolean;
}) {
  return (
    <aside className="rail-content navigation" aria-label="프로젝트 탐색" inert={collapsed}>
      <div className="rail-heading"><Layers2 size={17} /><h2>프로젝트 탐색</h2></div>
      <section className="rail-section">
        <div className="section-label"><h3>페이지</h3><span>{project.pages.length}</span></div>
        <ul className="nav-list">
          {project.screens.map((screen) => {
            const active = selection?.screenId === screen.id;
            return (
              <li key={screen.id}>
                <button type="button" className={`nav-item page-item${screen.state === "modal" ? " nested" : ""}${active ? " active" : ""}`}
                  aria-pressed={active} onClick={() => pick({ screenId: screen.id })}>
                  {screen.state === "modal" ? <Layers2 size={15} /> : <FileCode2 size={15} />}
                  <span>{screen.title}</span>
                  {screen.state === "modal" && <small>모달</small>}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <div className="rail-footer"><FileCode2 size={15} /> 정적 웹 · HTML / CSS / JS</div>
    </aside>
  );
}

function Review({ project, selection, evidence, flowInspection, origin, team }: {
  project: Project; selection: NonNullable<Selection>; evidence?: React.ReactNode; flowInspection?: React.ReactNode; origin?: string; team: boolean;
}) {
  const screen = project.screens.find(({ id }) => id === selection.screenId);
  const page = project.pages.find(({ id }) => id === screen?.pageId);
  const file = project.files.find(({ id }) => id === page?.entryFileId);

  return (
    <aside className="rail-content review" aria-label="선택한 페이지 정보">
      <div className="review-body">
        <h3>{screen?.title}</h3>
        {file && (
          <section className="review-section">
            <h4>소스 위치</h4>
            <div className="source-box"><FileCode2 size={16} /><code>{file.path}</code></div>
          </section>
        )}
        {flowInspection}
        {origin && <p className="studio-page-origin"><GitFork size={14} aria-hidden="true" />{origin}</p>}
        {evidence}
      </div>
      <div className="rail-footer"><span className="status-dot" /> {team ? "팀 공유 프로젝트" : "이 브라우저에 저장된 프로젝트"}</div>
    </aside>
  );
}

export function Workspace({ record: initialRecord, team, teamEditing, teamInspection, account, resume }: {
  record: SavedProject; team?: TeamProject; teamEditing?: TeamEditing; teamInspection?: TeamInspection; account?: string; resume?: boolean;
}) {
  const comments = useTeamComments();
  const sharedLayout = useTeamFrameLayout(comments?.layout);
  const [localRecord, setRecord] = useState(initialRecord);
  const record = teamEditing?.record ?? localRecord;
  const [teamInspections, setTeamInspections] = useState<Partial<Record<number, FlowInspectionResult>>>({});
  const [inspectionAttempt, setInspectionAttempt] = useState<FlowInspectionState | null>(null);
  const [revision, setRevision] = useState<RevisionState | null>(null);
  const revisionRequest = useRef<AbortController | null>(null);
  const [reviewFocus, setReviewFocus] = useState<{ screenId: ScreenId } | null>(null);
  const inspecting = useRef(false);
  const { project, analysis } = record;
  const path = usePathname();
  const [entryPlace] = useState(() => readReviewLocation(path, project.screens, analysis?.journeys.length ?? 0));
  const [journeyIndex, setJourneyIndex] = useState<ReviewLocation["journey"]>(() => {
    if (project.figma) return null;
    if (!resume && hasProjection(path)) return "summary";
    if (entryPlace) return entryPlace.journey;
    const saved = initialRecord.canvasView?.journeyIndex;
    if (resume && saved === "summary") return null;
    if (saved === "summary" || saved === null) return saved;
    return analysis?.journeys.length ? saved !== undefined && analysis.journeys[saved] ? saved : 0 : null;
  });
  const journey = typeof journeyIndex === "number" ? analysis?.journeys[journeyIndex] : undefined;
  const personal = !team;
  const zipStudio = !project.figma;
  const showFindingPanels = personal || zipStudio;
  const findingScope = typeof journeyIndex === "number" ? journeyIndex : null;
  const workingSource = useMemo(() => personal && zipStudio ? changedInspectionSource(record.project) : undefined,
    [personal, zipStudio, record.project]);
  const workingInspection = useWorkingInspection(record, workingSource, (source, review) => {
    setRecord((latest) => {
      if (changedInspectionSource(latest.project) !== source) return latest;
      return source ? { ...latest, workingImportReview: { source, review } } : { ...latest, personalImportReview: review };
    });
  }, account);
  const currentInspection = teamInspection ?? workingInspection;
  const importedReview = currentInspection ? currentInspection.review : record.personalImportReview;
  const localInspection = usePersonalInspection(record, personal && !importedReview && !workingInspection ? findingScope : null, account, !resume);
  const findings = project.figma ? personalFigmaFindings(project.figma)
    : importedReview ? findingScope === null ? importedReview.findings : importedReview.flows[findingScope] ?? []
      : currentInspection ? [] : localInspection.attempt?.findings ?? [];
  const projectFindings = importedReview?.findings ?? findings;
  const attempt = currentInspection ? { state: currentInspection.state, error: currentInspection.error, findings }
    : importedReview ? { state: "done" as const, findings } : localInspection.attempt;
  const retryDetection = currentInspection?.retry ?? localInspection.retry;
  const studioWarnings = projectFindings.filter(({ severity }) => severity === "red").length;
  const projectLimitations = [...new Set(importedReview ? importedReview.limitations?.flatMap(group => group.items)
    : localInspection.attempt?.followUp)];
  const scopeLimitations = [...new Set(importedReview ? importedReview.limitations
    ?.filter((limit) => findingScope === null || findingScope === limit.index).flatMap((limit) => limit.items)
    : localInspection.attempt?.followUp)];
  const [findingId, setFindingId] = useState(entryPlace?.results?.findingId);
  const [resultsScope, setResultsScope] = useState<"project" | "page">(entryPlace?.results?.scope ?? "project");
  const openProjectOnReturn = useRef(false);
  const [reviewSection, setReviewSection] = useState<"finding" | "page">("finding");
  function pickFinding(item: PersonalFinding) {
    const outsideFlow = item.screen && journey && (!layout?.[item.screen] || !findings.some(finding => finding.id === item.id));
    const destination = outsideFlow ? null : journeyIndex;
    if (zipStudio) {
      const from = currentReviewLocation(true);
      recordReviewLocation(path, from, { journey: destination, screenId: item.screen ?? selection.screenId,
        results: { scope: resultsScope, findingId: item.id } }, !from.results?.findingId);
    }
    if (item.screen) openScreen({ screenId: item.screen }, {
      view: destination, keepJourney: true, history: zipStudio ? "restore" : "push",
    });
    setFindingId(item.id);
    setReviewSection("finding");
    if (!mobile) {
      if (!zipStudio) nav.current?.expand();
      review.current?.expand();
    } else if (zipStudio || team) setDrawer("review");
  }
  const savedInspection = typeof journeyIndex === "number" ? (team ? teamInspections[journeyIndex] : record.flowInspections?.[journeyIndex]) : undefined;
  const inspection = useMemo<FlowInspectionState | null>(() => {
    if (inspectionAttempt && inspectionAttempt.index === journeyIndex) return inspectionAttempt;
    return savedInspection && typeof journeyIndex === "number"
      ? { index: journeyIndex, status: "done", result: savedInspection } : null;
  }, [inspectionAttempt, journeyIndex, savedInspection]);
  const [manualPositions, setManualPositions] = useState(() => initialRecord.canvasView?.framePositions ?? {});
  const positions = team ? sharedLayout.positions : manualPositions;
  const [evidenceEdge, setEvidenceEdge] = useState<CodeLink | null>(null);
  const layout = useMemo(() => analysis ? arrangeJourney(analysis.graph, journey) : null, [analysis, journey]);
  const codeLinks = useMemo(() => analysis ? journeyEdges(analysis.graph, journey) : undefined, [analysis, journey]);
  const stageLabels = useMemo(() => journey ? Object.fromEntries(journey.steps.map(({ screen, label }, index) =>
    [screen, String(index + 1).padStart(2, "0") + " " + label])) : undefined, [journey]);
  const reviewItems = useMemo(() => {
    if (!journey || inspection?.status !== "done" || !codeLinks) return undefined;
    const sources = new Map(codeLinks.filter((edge) => edge.to && edge.kind === "script" &&
      (edge.role === "forward" || edge.role === "branch") &&
      edge.condition && edge.condition !== "쿼리 또는 앵커 값은 실행 시 결정")
      .map(({ id, from }) => [id, from]));
    const items = new Map<ScreenId, { index: number; fact: string }[]>();
    inspection.result.observations.forEach(({ rules, code, fact }, index) => {
      if (!rules.length) return;
      const matches = new Set(code.flatMap(({ connectionId }) => {
        const screen = sources.get(connectionId);
        return screen ? [screen] : [];
      }));
      const [screen] = matches;
      if (matches.size !== 1) return;
      const existing = items.get(screen);
      if (existing) existing.push({ index, fact });
      else items.set(screen, [{ index, fact }]);
    });
    return items;
  }, [journey, inspection, codeLinks]);
  const mobile = useSyncExternalStore(subscribeToMobile, isMobile, isDesktop);
  const [selection, setSelection] = useState<WorkspaceSelection>(() => ({
    screenId: entryPlace?.screenId ?? project.screens.find(({ id }) => id === record.lastScreen)?.id
      ?? project.screens.find(({ pageId }) => pageId === project.entryPageId)!.id,
  }));
  const selectedFinding = findingId ? projectFindings.find(item => item.id === findingId &&
    (!item.screen || item.screen === selection.screenId)) : undefined;
  const [frames, setFrames] = useState<OpenFrame[]>(() => {
    const valid = new Set(project.screens.map(({ id }) => id));
    return [...new Set([...(record.openScreenIds ?? []), selection.screenId])]
      .filter((id) => valid.has(id))
      .map((screenId, index) => ({ screenId,
        position: team ? defaultTeamPosition(screenId) :
          record.canvasView?.framePositions?.[screenId] ?? { x: index * frameSpacing, y: 0 }, hash: "",
      }));
  });
  const visibleFrames = layout ? Object.entries(layout).map(([id, position]) => {
    const screenId = id as ScreenId;
    return { screenId, position: positions[screenId] ?? position,
      hash: frames.find((frame) => frame.screenId === screenId)?.hash ?? "" };
  }) : frames.map((frame) => ({ ...frame, position: positions[frame.screenId] ?? frame.position }));
  const [initialViewport] = useState(() => initialRecord.canvasView?.viewport);
  const lastViewport = useRef(initialViewport);
  const [canvasSaveIssue, setCanvasSaveIssue] = useState(false);
  const [links, setLinks] = useState<Partial<Record<ScreenId, string[]>>>({});
  const [focusRequest, setFocusRequest] = useState<{ screenId?: ScreenId; overview?: boolean; viewport?: CanvasViewport } | null>(null);
  const [saveIssue, setSaveIssue] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [canvasBoundary, setCanvasBoundary] = useState<HTMLDivElement | null>(null);
  const [canvasDock, setCanvasDock] = useState<HTMLDivElement | null>(null);
  const [comparison, setComparison] = useState<{ patch: CopyPatch; accepted: boolean } | null>(null);
  const compared = comparison?.patch === selection.patch ? comparison : null;
  const compareError = compared?.accepted === false
    ? "현재 화면 상태에서 수정안을 표시할 수 없습니다. 원본 상태에서 요소를 다시 선택해 주세요."
    : "";
  const [editing, setEditing] = useState(false);
  const editLock = useRef(false);
  const [editStatus, setEditStatus] = useState("");
  const [appliedCopy, setAppliedCopy] = useState("");
  const [savedElement, setSavedElement] = useState<{ versionId: CopyTarget["versionId"]; elementId: number } | null>(null);
  const undoTarget = latestAppliedEdit(project.history);
  const revisions = useFindingRevisions(record, teamEditing?.version, saveFindingRevision);
  const findingReview = showFindingPanels ? { findings, selected: selectedFinding, pick: pickFinding,
    workingSource: currentInspection?.state === "done", revisions: zipStudio ? { ...revisions,
      applyBlock: editing || teamEditing?.busy ? "작업을 처리하고 있습니다." : team && !teamEditing?.canEdit
        ? !teamEditing?.ready ? "공유 작업본을 동기화하고 있습니다." : teamEditing.editorName
          ? teamEditing.editorName + "님이 편집 중입니다." : "팀 작업본에 적용하려면 편집을 시작하세요." : undefined,
      acquire: teamEditing?.ready && !teamEditing.canEdit && !teamEditing.editorName && !teamEditing.busy ? teamEditing.acquire : undefined,
    } : undefined } : null;
  const openedScreens = useRef(new Set(frames.map(({ screenId }) => screenId)));
  const lastSavedSelection = useRef<ScreenId | null>(selection.screenId);
  const saveQueue = useRef(Promise.resolve());

  function persistCanvas(change: CanvasView) {
    void saveCanvasView(project.id, change, !!team, account).then(
      () => setCanvasSaveIssue(false),
      () => setCanvasSaveIssue(true),
    );
  }

  function persistViewport(viewport: CanvasViewport) {
    const previous = lastViewport.current;
    if (previous?.x === viewport.x && previous.y === viewport.y && previous.zoom === viewport.zoom) return;
    lastViewport.current = viewport;
    persistCanvas({ viewport });
  }

  function defaultTeamPosition(id: ScreenId) {
    return { x: project.screens.findIndex((screen) => screen.id === id) * frameSpacing, y: 0 };
  }

  function placeFrames(patch: NonNullable<CanvasView["framePositions"]>) {
    if (comments) {
      comments.layout.publish(patch, true);
      return;
    }
    setManualPositions((previous) => ({ ...previous, ...patch }));
    persistCanvas({ framePositions: patch });
  }

  function clearRevision() {
    revisionRequest.current?.abort();
    revisionRequest.current = null;
    setRevision(null);
  }

  function changeJourneyView(index: typeof journeyIndex) {
    if (index !== journeyIndex) setFindingId(undefined);
    comments?.show(null);
    clearRevision();
    setReviewFocus(null);
    setJourneyIndex(index);
    persistCanvas({ journeyIndex: index });
  }

  function currentReviewLocation(fromResult = false): ReviewLocation {
    return { journey: journeyIndex, screenId: selection.screenId,
      results: zipStudio && (fromResult || reviewSection === "finding") ? {
        scope: resultsScope, findingId: reviewSection === "finding" ? selectedFinding?.id : undefined, viewport: lastViewport.current,
      } : undefined };
  }

  function openScreen(next: WorkspaceSelection, {
    focus = true, hash, keepJourney = false, view = journeyIndex, history = focus ? "push" : "replace",
  }: { focus?: boolean; hash?: string; keepJourney?: boolean; view?: ReviewLocation["journey"]; history?: "push" | "replace" | "restore" } = {}) {
    setReviewFocus(null);
    const { screenId } = next;
    const destination = !keepJourney && journey && layout && !layout[screenId] ? null : view;
    if (history !== "restore" && (screenId !== selection.screenId || destination !== journeyIndex || focus)) {
      recordReviewLocation(path, currentReviewLocation(), { journey: destination, screenId }, history === "push");
      setFindingId(undefined);
    }
    if (destination !== journeyIndex) changeJourneyView(destination);
    setFrames((open) => {
      const frame = open.find((item) => item.screenId === screenId);
      if (frame) {
        if (hash === undefined || frame.hash === hash) return open;
        return open.map((item) => item === frame ? { ...item, hash } : item);
      }
      const position = team ? defaultTeamPosition(screenId) :
        { x: Math.max(...open.map((item) => positions[item.screenId]?.x ?? item.position.x)) + frameSpacing, y: 0 };
      return [...open, { screenId, position, hash: hash ?? "" }];
    });
    setEvidenceEdge(null);
    setSelection((previous) => !next.element && previous.screenId === screenId && previous.findingId === next.findingId
      ? previous : next);
    if (focus) setFocusRequest({ screenId });

    if (lastSavedSelection.current === screenId) return;
    lastSavedSelection.current = screenId;
    openedScreens.current.add(screenId);
    const opened = [...openedScreens.current];
    // Persist the small view snapshot before an immediate refresh can cancel the queued write.
    if (!account) saveLocalProjectView(project.id, screenId, opened);
    if (team) return;
    saveQueue.current = saveQueue.current.then(() => rememberScreen(project.id, project.name, screenId, opened, account)).then(
      () => { if (lastSavedSelection.current === screenId) setSaveIssue(false); },
      () => {
        if (lastSavedSelection.current !== screenId) return;
        lastSavedSelection.current = null;
        setSaveIssue(true);
      },
    );
  }

  function showJourney(index: number | null, target?: ScreenId) {
    if (index === journeyIndex || (index !== null && !analysis?.journeys[index])) return;
    const next = index === null ? undefined : analysis?.journeys[index];
    openScreen({ screenId: target ?? next?.steps[0]?.screen ?? analysis?.graph.entry ?? selection.screenId },
      { view: index, focus: Boolean(target), keepJourney: true, history: "push" });
    if (!target) setFocusRequest({});
  }

  function showSummary() {
    recordReviewLocation(path, currentReviewLocation(),
      { journey: "summary", screenId: selection.screenId }, true);
    closeElement();
    setDrawer(null);
    changeJourneyView("summary");
  }

  const restoreHistory = useEffectEvent(() => {
    const place = readReviewLocation(path, project.screens, analysis?.journeys.length ?? 0);
    if (!place) return;
    closeElement();
    openScreen({ screenId: place.screenId }, {
      view: place.journey, focus: place.journey !== "summary", keepJourney: true, history: "restore",
    });
    setFindingId(place.results?.findingId);
    if (place.results) {
      setResultsScope(openProjectOnReturn.current ? "project" : place.results.scope);
      setReviewSection("finding");
      if (place.results.viewport) setFocusRequest({ viewport: place.results.viewport });
      if (mobile) setDrawer("review");
      else review.current?.expand();
    } else {
      setDrawer(null);
    }
    openProjectOnReturn.current = false;
  });
  useEffect(() => {
    window.addEventListener("popstate", restoreHistory);
    return () => window.removeEventListener("popstate", restoreHistory);
  }, []);

  function autoArrange() {
    if (!layout) return;
    placeFrames(layout);
    setFocusRequest({ overview: true });
  }

  function closeElement() {
    setSelection((previous) => previous.element
      ? { screenId: previous.screenId, findingId: previous.findingId }
      : previous);
  }

  function pickElement(screen: Screen, element: PickedPreviewElement) {
    if (!selectionMode) return;
    openScreen({ screenId: screen.id, element: { ...element, projectId: project.id, pageId: screen.pageId } },
      { focus: false });
  }

  function updateElementRect(screenId: ScreenId, elementId: number, rect: PreviewRect | null) {
    setSelection((previous) => previous.screenId === screenId && previous.element?.id === elementId
      ? { ...previous, element: { ...previous.element, rect } }
      : previous);
  }

  function navigate(path: string, hash: string) {
    const file = project.files.find((item) => item.path === path);
    const page = project.pages.find(({ entryFileId }) => entryFileId === file?.id);
    const screen = project.screens.find(({ pageId }) => pageId === page?.id);
    if (screen) openScreen({ screenId: screen.id }, { hash });
  }
  const [drawer, setDrawer] = useState<"navigation" | "review" | null>(null);
  const drawerContent = useRef<HTMLDivElement>(null);
  const navigationToggle = useRef<HTMLButtonElement>(null);
  const reviewToggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!mobile || !drawer || !drawerContent.current) return;
    const target = drawerContent.current.querySelector<HTMLElement>("[data-drawer-heading], [aria-current=step]") ?? drawerContent.current;
    target.focus({ preventScroll: true });
  }, [drawer, mobile]);
  function dismissDrawer() {
    (drawer === "review" ? reviewToggle : navigationToggle).current?.focus({ preventScroll: true });
    setDrawer(null);
  }
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const nav = usePanelRef();
  const review = usePanelRef();
  const selectedPage = project.pages.find((page) => page.id === selection.element?.pageId);
  const elementFile = project.files.find((file) => file.id === selectedPage?.entryFileId);
  const target: CopyTarget | null = elementFile && selectedPage && selection.element ? {
    projectId: project.id, pageId: selectedPage.id, screenId: selection.screenId,
    elementId: selection.element.id, fileId: elementFile.id, versionId: elementFile.workingVersionId,
    location: selection.element.source, before: selection.element.text,
  } : null;

  async function editProject(operation: () => Promise<void>, failure: string) {
    if (editLock.current || (team && !teamEditing?.canEdit)) return false;
    editLock.current = true;
    setEditing(true);
    setEditStatus("");
    setAppliedCopy("");
    try {
      await operation();
      return true;
    } catch (error) {
      setEditStatus(error instanceof ProjectEditError ? error.message : failure);
      return false;
    } finally {
      editLock.current = false;
      setEditing(false);
    }
  }

  function apply() {
    const patch = selection.patch;
    if (!patch || !compared?.accepted) return;
    void persistCopy(patch, true);
  }

  function persistCopy(patch: CopyPatch, fromSelection = false) {
    return editProject(async () => {
      let saved: Awaited<ReturnType<typeof applyCopyPatch>>;
      try {
        saved = await applyCopyPatch(patch, account);
      } catch (error) {
        if (error instanceof ProjectEditError) {
          const latest = await readProjectRecord(project.id, account);
          if (latest) setRecord(latest);
          setSelection((previous) => previous.patch === patch ? { screenId: previous.screenId } : previous);
        }
        throw error;
      }
      setRecord(saved.record);
      if (fromSelection) setSavedElement({ versionId: saved.location.versionId, elementId: patch.target.elementId });
      setSelection((previous) => {
        if (previous.screenId !== patch.target.screenId) return previous;
        if (!fromSelection || !previous.element || previous.element.id !== patch.target.elementId) return { screenId: previous.screenId };
        return { ...previous, patch: undefined, element: {
          ...previous.element, text: saved.text, source: saved.location, context: "", keyboard: false,
        } };
      });
      setComparison(null);
      setAppliedCopy(saved.text);
    }, "저장하지 못했습니다. 작업 사본은 변경되지 않았습니다.");
  }

  function undo() {
    if (!undoTarget) return;
    if (teamEditing) {
      void editProject(async () => {
        try { await teamEditing.undo(undoTarget.id); }
        catch (error) { throw new ProjectEditError(error instanceof Error ? error.message : "되돌리기에 실패했습니다."); }
        clearRevision();
        setEditStatus("공유 작업본을 되돌렸습니다.");
      }, "되돌리기를 저장하지 못했습니다.");
      return;
    }
    void editProject(async () => {
      const restored = await undoCopyPatch(project.id, undoTarget.id, account);
      setRecord(restored);
      setSavedElement(null);
      closeElement();
      setComparison(null);
      clearRevision();
      if (undoTarget.reviewItemId) await syncHistory(restored, "작업본 되돌림");
      else setEditStatus("마지막 변경을 되돌리고 저장했습니다.");
    }, "되돌리기를 저장하지 못했습니다.");
  }

  function download() {
    void editProject(async () => {
      const { zip, name } = await exportWorkingZip(project.id, account);
      const url = URL.createObjectURL(zip);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setEditStatus("저장된 작업 사본으로 ZIP을 만들었습니다.");
    }, "수정본 ZIP을 만들지 못했습니다. 다시 시도해 주세요.");
  }

  function togglePanel(side: "navigation" | "review") {
    if (mobile) {
      setDrawer((open) => open === side ? null : side);
      return;
    }
    const panel = side === "navigation" ? nav.current : review.current;
    if (panel?.isCollapsed()) panel.expand();
    else panel?.collapse();
  }

  function openEvidence(edge: CodeLink) {
    setReviewFocus(null);
    setEvidenceEdge(edge);
    setReviewSection("page");
    if (mobile) setDrawer("review");
    else review.current?.expand();
  }

  function openFrameReview(screenId: ScreenId) {
    if (!reviewItems?.has(screenId)) return;
    openScreen({ screenId }, { focus: false });
    setReviewFocus({ screenId });
    setReviewSection("page");
    if (mobile) setDrawer("review");
    else review.current?.expand();
  }

  async function saveInspection(index: number, result: FlowInspectionResult) {
    if (team) {
      setTeamInspections((previous) => ({ ...previous, [index]: result }));
      setInspectionAttempt(null);
      return;
    }
    try {
      const saved = await updateProjectRecord(project.id, (current) => ({
        ...current, flowInspections: { ...current.flowInspections, [index]: result },
      }), account);
      setRecord((current) => ({ ...current, flowInspections: saved.flowInspections }));
      setInspectionAttempt(null);
    } catch {
      setInspectionAttempt({ index, status: "done", result, unsaved: true });
    }
  }

  async function retryInspectionSave() {
    if (inspection?.status !== "done" || !inspection.unsaved || inspecting.current) return;
    inspecting.current = true;
    setInspectionAttempt({ index: inspection.index, status: "running" });
    try { await saveInspection(inspection.index, inspection.result); }
    finally { inspecting.current = false; }
  }

  async function inspectFlow() {
    if (typeof journeyIndex !== "number" || !journey || inspecting.current) return;
    const index = journeyIndex;
    inspecting.current = true;
    setReviewFocus(null);
    clearRevision();
    setInspectionAttempt({ index, status: "running" });
    setReviewSection("page");
    if (mobile) setDrawer("review");
    else review.current?.expand();
    try {
      const { buildInspectionInput } = await import("../lib/inspection-input");
      const input = await buildInspectionInput(record, { index });
      if (!input) throw new Error("선택한 흐름을 읽을 수 없습니다.");
      const response = await fetch("/api/inspection/flow", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input), signal: AbortSignal.timeout(62_000),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "검사 요청을 완료하지 못했습니다.");
      await saveInspection(index, result as FlowInspectionResult);
    } catch (error) {
      const message = error instanceof Error && error.name === "TimeoutError" ? "검사 대기 시간이 초과되었습니다."
        : error instanceof Error && /[가-힣]/.test(error.message) ? error.message : "검사 요청을 완료하지 못했습니다.";
      setInspectionAttempt({ index, status: "failed", message });
    } finally {
      inspecting.current = false;
    }
  }

  async function generateRevision(index: number, screenId: ScreenId) {
    if (typeof journeyIndex !== "number" || inspection?.status !== "done") return;
    const observation = inspection.result.observations[index];
    const screen = analysis?.graph.screens.find(({ id }) => id === screenId);
    if (!observation || !screen) return;
    revisionRequest.current?.abort();
    const request = new AbortController();
    revisionRequest.current = request;
    const target = { flow: journeyIndex, index, screenId };
    const baseWorkVersion = teamEditing?.version;
    setRevision({ ...target, status: "generating" });
    try {
      const { prepareReviewRevision } = await import("../lib/review-revision-input");
      const prepared = await prepareReviewRevision(record, journeyIndex, observation, screen.path);
      if (!prepared) throw new ProjectEditError("현재 작업본에서 검사 근거를 확인할 수 없어 수정안을 만들 수 없습니다.");
      const response = await fetch("/api/inspection/revision", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(prepared.input),
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(45_000)]),
      });
      const answer = await response.json();
      if (!response.ok) throw new ProjectEditError(answer.error ?? "AI 수정안을 생성하지 못했습니다.");
      if (answer.kind === "insufficient") {
        if (!request.signal.aborted) setRevision({ ...target, status: "message", message: "수정안 생성 불가 · " + answer.reason });
        return;
      }
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([journeyIndex, index, observation])));
      const itemId = "review:" + Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
      const proposal: ReviewRevision = {
        id: crypto.randomUUID(), projectId: project.id, itemId, reason: answer.reason, edits: answer.edits,
      };
      const { compareReviewRevision } = await import("../lib/review-comparison");
      const comparison = await compareReviewRevision(record, proposal, screen.path, prepared.regionLine);
      if (!request.signal.aborted) setRevision({ ...target, status: "ready", baseWorkVersion, comparison });
    } catch (error) {
      if (request.signal.aborted) return;
      setRevision({ ...target, status: "message", message: error instanceof ProjectEditError
        ? error.message : "수정안 또는 화면 조각을 만들지 못했습니다. 다시 시도해 주세요." });
    } finally {
      if (revisionRequest.current === request) revisionRequest.current = null;
    }
  }

  async function syncHistory(saved: SavedProject, status: string) {
    try {
      const synced = await sendReviewHistory(project.id, saved.pendingReviewHistory ?? [], account);
      if (synced) setRecord((current) => ({ ...current, pendingReviewHistory: synced.pendingReviewHistory }));
      const pending = (synced ?? saved).pendingReviewHistory?.length;
      setEditStatus(status + (pending ? " · 이력 기록 실패" : " · 이력 기록됨"));
    } catch {
      setEditStatus(status + " · 이력 기록 실패");
    }
  }

  async function saveFindingRevision(proposal: ReviewRevision, version?: string) {
    let failure: unknown;
    const done = await editProject(async () => {
      try {
        if (teamEditing) {
          await teamEditing.apply(proposal, version ?? "");
          setEditStatus("팀 작업본에 적용했습니다.");
        } else {
          const saved = await applyReviewRevision(proposal, account);
          setRecord(saved);
          closeElement();
          await syncHistory(saved, "작업본에 적용했습니다.");
        }
        clearRevision();
      } catch (error) {
        failure = new ProjectEditError(error instanceof Error ? error.message : "작업본에 적용하지 못했습니다.");
        throw failure;
      }
    }, "작업본에 적용하지 못했습니다.");
    if (!done) throw failure ?? new ProjectEditError("편집 상태를 확인하고 다시 시도해 주세요.");
  }

  function applyRevision() {
    if (revision?.status !== "ready" || revision.flow !== journeyIndex) return;
    void saveFindingRevision(revision.comparison.revision, revision.baseWorkVersion).catch((error) => {
      setRevision({ flow: revision.flow, index: revision.index, screenId: revision.screenId,
        status: "message", message: error.message });
    });
  }

  function revisionAction(index: number) {
    const entry = [...(reviewItems ?? [])].find(([, items]) => items.some((item) => item.index === index));
    if (!entry) return null;
    const [screenId] = entry;
    const current = revision?.index === index ? revision : null;
    return <div className="review-revision-request">
      <button type="button" className="import-secondary" disabled={editing || revision?.status === "generating"}
        onClick={() => void generateRevision(index, screenId)}>{current?.status === "ready" ? "수정안 다시 만들기" : "수정안 만들기"}</button>
      {current && <p role="status">{current.status === "generating" ? "수정안을 만드는 중입니다." :
        current.status === "ready" ? "수정안이 준비됐습니다. 캔버스의 검토 마커를 열어 비교하세요." : current.message}</p>}
    </div>;
  }

  const focusedItems = reviewFocus && reviewItems?.get(reviewFocus.screenId);
  const flowInspection = inspection
    ? <FlowInspection state={inspection} retry={() => void inspectFlow()}
      retrySave={() => void retryInspectionSave()}
      focusRequest={focusedItems && reviewFocus ? reviewFocus : null} items={focusedItems || undefined}
      canFocus={mobile ? drawer === "review" : rightOpen} clearFocus={() => setReviewFocus(null)} revisionAction={revisionAction} /> : undefined;
  const evidence = analysis && <JourneyEvidence graph={analysis.graph} edge={evidenceEdge}
    close={() => setEvidenceEdge(null)} select={openEvidence} screen={selection.screenId} />;

  if (journeyIndex === "summary") {
    const journeys = analysis?.journeys ?? [];
    return (
      <div className="journey-overview">
        <header className="topbar">
          <div className="brand"><span className="brand-mark"><Zap size={17} fill="currentColor" /></span><strong>Lighter</strong></div>
          <ChevronRight className="breadcrumb-arrow" size={15} />
          <span className="project-name">{project.name}</span>
          <Link className="sample-link" href="/projects">나의 저장소</Link>
          {team && <div className="journey-overview-team">
            <TeamProjectAccess member={team.member} code={team.code} />
          </div>}
        </header>
        <main className="journey-overview-body">
          <FlowProjection record={record} journeys={journeys} team={!!team}
            open={showJourney} openProject={() => showJourney(null)} />
        </main>
      </div>
    );
  }

  function pickNavigationScreen(screenId: ScreenId) {
    openScreen({ screenId }, { keepJourney: showFindingPanels });
    if (mobile) dismissDrawer();
  }
  const navigationPanel = showFindingPanels ? <PersonalNavigation record={record} report={importedReview} index={findingScope} choose={(index) => {
    showJourney(index);
    if (mobile) dismissDrawer();
  }} detailsInPanel={!!team} screen={selection.screenId} pickScreen={pickNavigationScreen} attempt={attempt} retry={() => void retryDetection()}
    collapsed={!mobile && !leftOpen} /> :
    <Navigation project={project} selection={selection} pick={({ screenId }) => pickNavigationScreen(screenId)} collapsed={!mobile && !leftOpen} />;

  const rightCollapsed = !mobile && !rightOpen;
  const title = project.screens.find(({ id }) => id === selection.screenId)?.title ?? project.name;
  function returnToResults(projectScope = false) {
    const place = readReviewLocation(path, project.screens, analysis?.journeys.length ?? 0);
    if (selectedFinding && place?.results?.findingId === selectedFinding.id) {
      openProjectOnReturn.current = projectScope;
      window.history.back();
      return;
    }
    setFindingId(undefined);
    if (projectScope) setResultsScope("project");
  }

  function openInspectionResults() {
    returnToResults(true);
    setReviewSection("finding");
    if (mobile) setDrawer("review");
    else review.current?.expand();
  }
  const rightPanel = !zipStudio ? personal ? <PersonalDetails right /> :
    <FigmaReviewPanel review={project.figma!} teamId={project.id.slice(8)} /> :
    <div className="team-inspector" inert={rightCollapsed}>
      <div className="team-review-sections" role="group" aria-label="상세 검토 보기">
        <button type="button" aria-pressed={reviewSection === "finding"} onClick={() => setReviewSection("finding")}><ScanSearch size={15} aria-hidden="true" />검사 결과</button>
        <button type="button" aria-pressed={reviewSection === "page"} onClick={() => setReviewSection("page")}><Info size={15} aria-hidden="true" />페이지 정보</button>
      </div>
      {reviewSection === "finding" ? <PersonalDetails right studio team={!!team} record={record} screen={selection.screenId}
        projectFindings={projectFindings} scope={resultsScope} onScopeChange={setResultsScope} onBack={() => returnToResults()}
        attempt={attempt} limitations={resultsScope === "project" ? projectLimitations : scopeLimitations} retry={() => void retryDetection()} /> :
        <Review project={project} selection={selection} evidence={evidence} flowInspection={flowInspection} team={!!team}
          origin={analysis ? analysis.status === "ai" ? "코드에서 확인 · AI 분류" : "코드에서 확인 · 기본 분류" : undefined} />}
    </div>;

  return (
    <FigmaFindings><PersonalReviewProvider value={findingReview}><div
      className={zipStudio ? team ? "workspace personal-studio team-studio" : "workspace personal-studio" : "workspace"}
      data-comment-mode={comments?.mode || undefined} onKeyDown={(event) => {
      if (event.key === "Escape" && mobile && drawer) dismissDrawer();
    }}>
      <header className="topbar">
        {zipStudio ? <Link href="/projects" className="brand studio-home" aria-label="Lighter · 나의 저장소">
          <span className="brand-mark"><Zap size={17} fill="currentColor" aria-hidden="true" /></span><strong>Lighter</strong>
        </Link> : <div className="brand"><span className="brand-mark"><Zap size={17} fill="currentColor" /></span><strong>Lighter</strong></div>}
        <ChevronRight className="breadcrumb-arrow" size={15} aria-hidden="true" />
        {zipStudio && <span className="studio-space">{team ? <UsersRound size={14} aria-hidden="true" /> : <UserRound size={14} aria-hidden="true" />}
          {team ? "팀" : "개인"}</span>}
        {team && zipStudio ? <details className="team-project-menu" onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
        }} onKeyDown={(event) => {
          if (event.key === "Escape" && event.currentTarget.open) {
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }
        }}>
          <summary aria-label={project.name + " 프로젝트 작업"} title="프로젝트 작업">
            <span className="project-name">{project.name}</span><ChevronDown size={14} aria-hidden="true" />
          </summary>
          <div className="studio-project-flyout">
            <TeamProjectAccess member={team.member} code={team.code} />
            <ProjectImportLinks project={project} team={team} />
          </div>
        </details> : <span className="project-name">{project.name}</span>}

        <div className="top-actions">
          {personal && zipStudio && !!project.history.length && <div className="working-actions">
            {!!record.pendingReviewHistory?.length && <button type="button" className="import-secondary" disabled={editing}
              onClick={() => void editProject(() => syncHistory(record, "작업본 저장됨"), "이력 기록에 실패했습니다.")}>이력만 다시 기록</button>}
            <button className="import-secondary" type="button" disabled={editing || !undoTarget} aria-label="되돌리기" title="되돌리기" onClick={undo}><Undo2 size={15} /></button>
            <button className="import-secondary" type="button" disabled={editing} aria-label="수정본 ZIP 받기" title="수정본 ZIP 받기" onClick={download}><Download size={15} /><span>수정본 ZIP 받기</span></button>
          </div>}
          {zipStudio && <StudioInspectionStatus state={attempt?.state} limited={projectLimitations.length > 0}
            warnings={studioWarnings} cautions={projectFindings.length - studioWarnings} open={openInspectionResults} />}
          <Link className={zipStudio ? "sample-link studio-import" : "sample-link"} aria-label="나의 저장소"
            href="/projects">
            {zipStudio && <CircleUserRound size={15} aria-hidden="true" />}
            <span>나의 저장소</span>
          </Link>
          <span className="tool-divider" />
          <button ref={navigationToggle} className="icon-button" type="button" onClick={() => togglePanel("navigation")}
            aria-label="프로젝트 탐색 패널" aria-expanded={mobile ? drawer === "navigation" : leftOpen} title="프로젝트 탐색 패널"><PanelLeft size={18} /></button>
          <button ref={reviewToggle} className="icon-button" type="button" onClick={() => togglePanel("review")}
            aria-label="상세 검토 패널" aria-expanded={mobile ? drawer === "review" : rightOpen} title="상세 검토 패널"><PanelRight size={18} /></button>
        </div>
      </header>
      {!zipStudio && <ProjectImportLinks project={project} team={team} account={account} />}
      <Group className="workspace-group" orientation="horizontal">
        {!mobile && [
          <Panel key="navigation" id="navigation" panelRef={nav} defaultSize={zipStudio ? 230 : 252} minSize={208} maxSize={390}
            collapsible groupResizeBehavior="preserve-pixel-size" onResize={({ inPixels }) => setLeftOpen(inPixels > 0)}>
            {navigationPanel}
          </Panel>,
          <Separator key="left-separator" className="panel-separator" aria-label="프로젝트 탐색 패널 크기 조절" />,
        ]}
        <Panel key="canvas" id="journey" minSize={mobile ? 0 : 360}>
          <main className="canvas-layout">
            {zipStudio ? <StudioToolbar title={title} scope={journey?.name} frameCount={visibleFrames.length}
              summary={showSummary} arrange={layout && visibleFrames.length > 1 ? autoArrange : undefined}
              inspect={team && journey ? () => void inspectFlow() : undefined} inspecting={inspectionAttempt?.status === "running"}>
              {team && <div className="studio-tool-group studio-collab" role="group" aria-label="팀 협업">
                <TeamCommentMode />
                {teamEditing ? <TeamEditingControls editing={teamEditing} undo={undo} undoDisabled={editing || !undoTarget} /> :
                  <div className="preview-mode" role="group" aria-label="미리보기 모드">
                    <button type="button" aria-pressed={!selectionMode} onClick={() => { setSelectionMode(false); closeElement(); }}>동작 모드</button>
                    <button type="button" aria-pressed={selectionMode} onClick={() => setSelectionMode(true)}>선택 모드</button>
                  </div>}
              </div>}
            </StudioToolbar> : <header className="canvas-header">
              <div><span className="canvas-kicker"><GitFork size={15} /> 프로젝트 미리보기</span><h1>{title}</h1></div>
              <span className="screen-count">열린 화면 {visibleFrames.length}개</span>
            </header>}
            {!zipStudio && analysis && <div className="journey-toolbar">
              {!showFindingPanels && <div className="journey-tabs" role="group" aria-label="사용자 흐름">
                {analysis.journeys.map((item, index) => <button key={index} type="button" aria-pressed={index === journeyIndex}
                  onClick={() => showJourney(index)}>{item.name}</button>)}
                <button type="button" aria-pressed={journeyIndex === null} onClick={() => showJourney(null)}>전체 페이지</button>
                </div>}
              <span className="journey-origin">{analysis.status === "ai" ? "코드에서 확인 · AI 분류" : "코드에서 확인 · 기본 분류"}</span>
              <button type="button" className="import-secondary" onClick={autoArrange}>자동 정렬</button>
            </div>}
            <div className="canvas-surface" ref={setCanvasBoundary}>
              <JourneyCanvas record={record} frames={visibleFrames} selectedId={selection.screenId} focusRequest={focusRequest}
                initialViewport={initialViewport} dockHost={zipStudio ? canvasDock : undefined}
                previewMove={comments?.layout.publish} move={placeFrames}
                saveViewport={persistViewport} codeLinks={codeLinks} stageLabels={stageLabels} openEvidence={openEvidence}
                reviewItems={personal ? undefined : reviewItems} openFrameReview={openFrameReview}
                reviewComparison={revision?.status === "ready" && revision.flow === journeyIndex ? revision : undefined}
                applyRevision={applyRevision}
                reviewApplyBlock={teamEditing && revision?.status === "ready"
                  ? revision.baseWorkVersion !== teamEditing.version ? "공유 작업본이 바뀌었습니다. 수정안을 다시 만들어 주세요."
                    : !teamEditing.canEdit ? "편집권을 가져온 뒤 적용할 수 있습니다." : undefined
                  : undefined}
                focus={(screenId) => openScreen({ screenId })}
                links={links} reportLinks={(screenId, paths) => setLinks((previous) => ({ ...previous, [screenId]: paths }))}
                select={(screenId) => openScreen({ screenId }, { focus: false })} navigate={navigate}
                selectionMode={selectionMode} pickedId={selection.element?.id ?? null} patch={selection.patch}
                editing={editing} onApplyFinding={personal || team ? undefined : persistCopy}
                onComparisonResult={(patch, accepted) => setComparison({ patch, accepted })}
                onPick={pickElement} onRect={updateElementRect} onDismiss={closeElement} />
              {!personal && !team && selection.element && target && canvasBoundary && (
                <ElementCard key={`${selection.screenId}:${selection.element.id}:${target.versionId}`} element={selection.element}
                  path={elementFile?.path ?? ""} boundary={canvasBoundary} onClose={closeElement}
                  target={target} comparing={!!compared?.accepted}
                  edit={{ busy: editing, saved: savedElement?.versionId === target.versionId &&
                    savedElement.elementId === target.elementId, pending: !!selection.patch && !compared, apply }}
                  onCompare={(patch) => {
                    setSelection((previous) =>
                      previous.screenId === target.screenId && previous.element?.id === target.elementId
                        ? { ...previous, patch: patch ?? undefined }
                        : previous);
                  }} />
              )}
            </div>
            <footer className="canvas-footer"><span role="status">
              {appliedCopy ? <span className="canvas-save-receipt"><Check size={14} aria-hidden="true" /> 작업 사본에 저장됨
                <span title={appliedCopy}>{appliedCopy.length > 45 ? `${appliedCopy.slice(0, 45)}…` : appliedCopy}</span>
              </span> : editing ? "작업 처리 중…" : sharedLayout.error || compareError || teamEditing?.status ||
                (record.pendingReviewHistory?.length ? "작업본 저장됨 · 이력 기록 실패" : "") || (canvasSaveIssue ? "캔버스 배치를 저장하지 못했습니다." :
                saveIssue ? "열린 화면과 선택을 저장하지 못했습니다." : comments?.connection === "denied" ? "팀 연결을 열 수 없습니다." :
                comments?.connection === "connecting" ? "팀에 연결 중…" : teamEditing && !teamEditing.ready ? "공유 작업본 동기화 중" :
                comments?.mode ? "페이지에서 댓글을 남길 위치를 선택하세요." : editStatus ||
                (teamEditing?.editorName ? teamEditing.editorName + "님이 편집 중" : team && zipStudio ? "팀 캔버스 연결됨" : account ? "계정에 연결된 프로젝트" : "격리된 정적 미리보기"))}
            </span>{zipStudio && <div ref={setCanvasDock} className="studio-dock-host" />}<CanvasHint /></footer>
          </main>
        </Panel>
        {!mobile && [
          <Separator key="right-separator" className="panel-separator" aria-label="상세 검토 패널 크기 조절" />,
          <Panel key="review" id="review" panelRef={review} defaultSize={zipStudio ? 272 : 300} minSize={zipStudio ? 232 : 252} maxSize={425}
            collapsible groupResizeBehavior="preserve-pixel-size" onResize={({ inPixels }) => setRightOpen(inPixels > 0)}>
            {rightPanel}
          </Panel>,
        ]}
      </Group>
      {mobile && drawer && (
        <div ref={drawerContent} tabIndex={-1} role="region" aria-label={drawer === "review" ? "상세 검토 패널" : "프로젝트 탐색 패널"}
          className={`drawer drawer-${drawer}`}>
          {drawer === "navigation" ? navigationPanel : rightPanel}
        </div>
      )}
    </div></PersonalReviewProvider></FigmaFindings>
  );
}
