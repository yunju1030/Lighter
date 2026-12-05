import { libraryContent } from "../../server/library";
import { notFound, redirect } from "next/navigation";
import { LibraryDetail, LibraryHome } from "../library";
import { StitchHeader } from "../stitch-templates";
import { libraryFolders, libraryPatterns } from "../library-content";
import { Home, NewProject, Project, Studio, Workspace } from "../screens";
import { workHref } from "../website/archive";
import { WebsiteStudio, type ReviewContext, type WebsiteView } from "../website/studio";
import { AcceptInvite } from "../account";
import { ProjectStudio } from "../editor/workspace";
import { FigmaStudio } from "../figma/studio";
import { ImageResult } from "../images/screens";
import { imageHref } from "../images/types";
import { AuthScreen } from "../auth-screen";
import { DemoStudio } from "../demo-studio";
import { projectStudioHref } from "../editor/routes";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function single(value: string | string[] | undefined) {
  return typeof value === "string" ? value : undefined;
}

function websiteView(value: string | string[] | undefined): WebsiteView | undefined {
  return value === "original" || value === "proposed" || value === "working" ? value : undefined;
}

function websiteContext(query: Record<string, string | string[] | undefined>): ReviewContext {
  return { page: single(query.page), finding: single(query.finding), view: websiteView(query.view) };
}

export default async function Page({ params, searchParams }: {
  params: Promise<{ screen?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { screen = [] } = await params;
  const [area, id, view, workId] = screen;
  if (screen.length === 0) return <Home />;
  if (area === "demo" && screen.length === 1) {
    const query = await searchParams;
    return <DemoStudio comparison={query.preview === "before" || query.preview === "after" ? query.preview : undefined} />;
  }
  if (area === "samples" && id === "studio-pass" && screen.length === 2) {
    return <WebsiteStudio projectId="sample" workId="studio-pass" context={websiteContext(await searchParams)} sample />;
  }
  if (area === "personal" && screen.length === 1) redirect("/projects");
  if (area === "teams" && screen.length === 1) redirect("/projects");
  if (area === "teams" && screen.length === 2 && id === "join") redirect("/projects");
  if (area === "teams" && screen.length === 2 && id === "new") redirect("/projects/new");
  if (area === "teams" && screen.length === 2 && uuid.test(id)) redirect(projectStudioHref(id));
  if (area === "newdesign" && screen.length === 1) redirect("/");
  if (area === "newdesign" && (id === "personal" || id === "teams" && (!view || view === "join"))) redirect("/projects");
  if (area === "newdesign" && id === "teams" && view === "new") redirect("/projects/new");
  if (area === "newdesign" && id === "projects" && view === "studio-pass") redirect("/samples/studio-pass");
  if (area === "newdesign" && (id === "projects" || id === "teams") && uuid.test(view ?? "")) {
    redirect(projectStudioHref(view, workId && uuid.test(workId) ? workId : undefined, "html"));
  }
  if (area === "projects" && id === "studio-pass" && screen.length === 2) redirect("/samples/studio-pass");
  if (area === "auth" && screen.length === 1) {
    const query = await searchParams;
    const next = single(query.next);
    const [path] = next?.split("?", 1) ?? [];
    const projectId = path?.match(/^\/projects\/([^/]+)\/design$/)?.[1];
    const redirectTo = next && projectId && uuid.test(projectId) && !/[\\\r\n]/.test(next) && next.length <= 2000
      ? next : query.redirect === "new-project" ? "/projects/new" : "/projects";
    return <AuthScreen redirectTo={redirectTo} />;
  }
  if (area === "invite" && screen.length === 2 && /^[A-Za-z0-9_-]{43}$/.test(id)) return <AcceptInvite token={id} />;
  if (area === "projects") {
    if (screen.length === 1) return <Workspace />;
    if (screen.length === 2) {
      const query = await searchParams;
      return id === "new" ? <NewProject /> : <Project key={id + String(query.scan)} id={id} scanImage={query.scan === "image"} scanFigma={query.scan === "figma"} scanWebsite={query.scan === "website"} saved={query.saved === "1"} />;
    }
    if(screen.length===3&&view==="design"&&uuid.test(id)){
      const query=await searchParams;
      const target=single(query.screen), index=Number(single(query.item));
      const {categories}=await libraryContent();
      const titles=Object.fromEntries(categories.flatMap(({patterns})=>patterns.map(({id,title})=>[id,title])));
      return <ProjectStudio project={id} target={target&&uuid.test(target)?target:undefined} item={Number.isInteger(index)&&index>=0?index:undefined} titles={titles}/>;
    }
    if (screen.length === 4 && view === "website" && uuid.test(id) && uuid.test(workId)) {
      const query = await searchParams;
      return <WebsiteStudio projectId={id} workId={workId} online={query.account === "1"} saved={query.saved === "1"} context={websiteContext(query)} />;
    }
    if (screen.length === 4 && view === "figma" && uuid.test(id) && uuid.test(workId)) return <FigmaStudio key={workId} project={id} scan={workId} />;
    if (screen.length === 4 && view === "image" && uuid.test(id) && uuid.test(workId)) {
      const query = await searchParams;
      const { categories } = await libraryContent();
      const titles = Object.fromEntries(categories.flatMap(({ patterns }) => patterns.map(({ id, title }) => [id,title])));
      return <ImageResult key={workId} project={id} scan={workId} initialItem={Number(single(query.item) ?? 0)} initialZoom={Number(single(query.zoom) ?? 100)} titles={titles} />;
    }
    if (screen.length === 3 && id === "example" && view === "studio") {
      const query = await searchParams;
      return <Studio initial={query.preview === "after" || query.preview === "before" ? query.preview : "initial"} gift={query.gift !== "0"} />;
    }
  }
  if (area === "library" && screen.length <= 2) {
    if (!id) return <LibraryHome header={<StitchHeader />} />;
    const folder = libraryFolders.find((folder) => folder.slug === id);
    const selected = folder ? libraryPatterns.find((pattern) => pattern.group === folder.name) : libraryPatterns.find((pattern) => pattern.routeId === id);
    if (!selected) notFound();
    const query = await searchParams;
    const context = new URLSearchParams();
    let back: string | undefined;
    if (query.from === "demo") {
      context.set("from","demo");
      back = "/demo";
    }
    if (query.from === "studio") {
      context.set("from", "studio");
      context.set("preview", query.preview === "after" || query.preview === "before" ? query.preview : "initial");
      context.set("gift", query.gift === "0" ? "0" : "1");
      back = "/projects/example/studio?" + context;
    }
    if (query.from === "studio-pass") {
      context.set("from", "studio-pass");
      for (const [key, value] of Object.entries(websiteContext(query))) {
        if (value) context.set(key, value);
      }
      back = "/samples/studio-pass?" + context;
    }
    const project = single(query.project);
    const work = single(query.work);
    if (query.from === "website" && project && work && uuid.test(project) && uuid.test(work)) {
      context.set("from", "website");
      context.set("project", project);
      context.set("work", work);
      if (query.account === "1") context.set("account","1");
      const settings = new URLSearchParams();
      for (const [key, value] of Object.entries(websiteContext(query))) {
        if (value) settings.set(key, value);
      }
      if (query.studio === "1") {
        context.set("studio", "1");
        back = projectStudioHref(project, work, "html") + "&" + settings;
      } else {
        if (query.account === "1") settings.set("account", "1");
        back = workHref(project, work) + "?" + settings;
      }
      settings.forEach((value, key) => context.set(key, value));
    }
    if (query.from === "image" && project && work && uuid.test(project) && uuid.test(work)) {
      const settings = new URLSearchParams();
      for (const key of ["item","zoom"]) {
        const value = single(query[key]);
        if (value && /^\d{1,3}$/.test(value)) settings.set(key,value);
      }
      if (query.studio === "1") {
        context.set("studio", "1");
        back = projectStudioHref(project, work, "image") + "&" + settings;
      } else {
        back = imageHref(project, work) + "?" + settings;
      }
      context.set("from","image"); context.set("project",project); context.set("work",work);
      settings.forEach((value,key) => context.set(key,value));
    }
    return <LibraryDetail selected={selected} back={back} context={context.toString()} header={<StitchHeader />} />;
  }
  notFound();
}




