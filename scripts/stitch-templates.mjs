import { readFileSync, writeFileSync } from "node:fs";
import { parse } from "parse5";

const directory = new URL("../##stitch_lighter_dark_pattern_studio_new/".replaceAll("#", "%23"), import.meta.url);
const originals = Array.from({ length: 6 }, (_, index) => readFileSync(new URL(`lighter_${index + 1}/code.html`, directory), "utf8"));
function nodes(node, predicate) {
  return (predicate(node) ? [node] : []).concat((node.childNodes ?? []).flatMap((child) => nodes(child, predicate)));
}
const attr = (node, name) => node.attrs?.find((item) => item.name === name)?.value;
const byTag = (node, tag) => nodes(node, (item) => item.tagName === tag);
const byId = (node, id) => nodes(node, (item) => attr(item, "id") === id)[0];
const documents = originals.map((html) => parse(html));
const bodies = documents.map((document) => byTag(document, "body")[0]);
const names = { class:"className", for:"htmlFor", tabindex:"tabIndex", maxlength:"maxLength", minlength:"minLength", colspan:"colSpan" };
const voidTags = new Set(["area","br","col","embed","hr","img","input","link","meta","source","wbr"]);
const boolean = new Set(["disabled","required","multiple","checked","readonly"]);
const routes = [
  [/Home\.html/, "/"], [/Projects\.html\?view=new/, "/projects/new"], [/Projects\.html/, "/projects"],
  [/Library\.html/, "/library"], [/Auth\.html/, "/auth"], [/Studio\.html/, "/demo"],
];
function react(node, overrides, depth = 1) {
  if (node.nodeName === "#text") return node.value.trim() ? `{${JSON.stringify(node.value.replace(/\s+/g," "))}}` : "";
  if (!node.tagName || node.tagName === "script") return "";
  const change = overrides.get(node) ?? {};
  if (change.replace) return change.replace;
  const tag = change.tag ?? node.tagName;
  const attrs = Object.fromEntries(node.attrs.filter(({ name }) => !name.startsWith("on")).map(({ name, value }) => {
    if (name === "style") return [name, JSON.stringify(Object.fromEntries(value.split(";").filter((rule) => rule.includes(":")).map((rule) => {
      const [key, ...parts] = rule.split(":");
      return [key.trim().replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()), parts.join(":").trim()];
    })))];
    if (name === "href") value = routes.find(([match]) => match.test(value))?.[1] ?? value;
    if (name === "class") value = value.replaceAll("min-h-[1024px]", "min-h-screen");
    const prop = names[name] ?? (name.startsWith("data-") || name.startsWith("aria-") ? name : name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()));
    return [prop === "checked" ? "defaultChecked" : prop === "value" ? "defaultValue" : prop,
      boolean.has(name) ? "true" : ["tabIndex","maxLength","minLength","colSpan"].includes(prop) ? String(Number(value)) : JSON.stringify(value)];
  }));
  Object.assign(attrs, change.attrs);
  const props = Object.entries(attrs).filter(([, value]) => value !== null).map(([key, value]) => ` ${key}={${value}}`).join("");
  if (voidTags.has(tag)) return `<${tag}${props} />`;
  const children = change.children ?? (node.childNodes ?? []).map((child) => react(child, overrides, depth + 1)).filter(Boolean);
  if (typeof children === "string") return `<${tag}${props}>${children}</${tag}>`;
  const pad = "  ".repeat(depth);
  return children.length ? `<${tag}${props}>\n${children.map((child) => pad + child).join("\n")}\n${pad.slice(2)}</${tag}>` : `<${tag}${props} />`;
}

const exports = [];
function component(name, node, params = "", overrides = []) {
  exports.push(`export function ${name}(${params}) {\n  return (\n    ${react(node, new Map(overrides), 3)}\n  );\n}`);
}
const [home, projects, analyzing, studio, library, auth] = bodies;
const homeMain = byTag(home, "main")[0];
const previewButtons = byTag(homeMain, "button");
const accountSlot = (header) => {
  const link = byTag(header,"a").find((node)=>attr(node,"href")?.includes("Auth.html"));
  return [link,{replace:`<AccountNavigation className={${JSON.stringify(attr(link,"class"))}} />`}];
};
component("StitchHome", home.childNodes.find((node) => node.tagName === "div"), "", previewButtons.map((node, index) => [node, {
  tag:"a", attrs:{ type:null, href:JSON.stringify("/demo?preview=" + (index ? "after" : "before")) },
}]).concat([accountSlot(byTag(home,"header")[0])]));
component("StitchHeader", byTag(projects, "header")[0], "", [accountSlot(byTag(projects,"header")[0])]);
const main = byTag(projects, "main")[0];
const projectList = byId(main, "view-list");
const demo = byTag(projectList, "article")[0];
const demoTexts = byTag(demo, "p");
component("StitchProjectCard", demo, "{ name, type, description, detail, href, studio, menu }: { name:string; type:string; description?:string; detail?:string; href:string; studio:string; menu?:ReactNode }", [
  [byTag(demo,"h2")[0], {children:"{name}"}], [byTag(demo,"h2")[0].parentNode.childNodes.find((node) => node.tagName === "span"), {children:"{type}"}],
  [demoTexts[0],{children:"{description}"}], [demoTexts[1],{children:"{detail}"}],
  [nodes(demo,(node)=>attr(node,"class")?.startsWith("absolute top-3"))[0],{replace:"{menu}"}],
  [nodes(demo,(node)=>attr(node,"class")?.startsWith("font-label text-label-sm text-light-primary"))[0],{children:"{name}"}],
  [byTag(demo,"button")[0],{tag:"a",attrs:{type:null,href:"href"}}],
  [byTag(demo,"a")[0],{attrs:{href:"studio"}}],
]);
const newCard = byTag(projectList,"button").at(-1);
component("StitchNewCard",newCard,"",[[newCard,{tag:"a",attrs:{type:null,href:'"/projects/new"'}}]]);
const nav = main.childNodes.find((node)=>node.tagName==="div");
component("StitchProjectNav",nav,"{ current, repo }: { current:'list'|'new'|'repo'; repo?: string }",byTag(nav,"button").map((node,index)=>[node,{
  tag:"a",attrs:{type:null,href:["'/projects'","'/projects/new'","repo ?? '/projects'","'/projects/new'"][index],
    ...(index<3 ? {className:`"px-3.5 py-1.5 rounded font-label text-label-md " + (current === '${["list","new","repo"][index]}' ? "bg-light-surface-container text-light-on-surface" : "text-light-on-surface-variant hover:bg-light-surface-container-low")`,
      "aria-current":`current === '${["list","new","repo"][index]}' ? "page" : undefined`} : {})},
}]));
const formSection = byId(main,"view-new");
const form = byTag(formSection,"form")[0];
const inputs = byTag(form,"input");
const controls = byTag(form,"button");
component("StitchProjectForm",formSection,"{ submit, disabled, label, messages }: { submit:FormEventHandler<HTMLFormElement>; disabled:boolean; label:string; messages:ReactNode }",[
  [formSection,{attrs:{className:'"max-w-2xl mx-auto"'}}], [form,{attrs:{onSubmit:"submit"}}],
  [inputs[0],{attrs:{defaultValue:null,name:'"name"',maxLength:"80"}}], [inputs[1],{attrs:{name:'"description"',maxLength:"500"}}],
  [controls[0],{tag:"a",attrs:{type:null,href:'"/projects"'}}], [controls[1],{attrs:{disabled:"disabled"},children:"{label}"}],
  [controls[0].parentNode,{children:`{messages}${react(controls[0],new Map([[controls[0],{tag:"a",attrs:{type:null,href:'"/projects"'}}]]))}${react(controls[1],new Map([[controls[1],{attrs:{disabled:"disabled"},children:"{label}"}]]))}`}],
]);
for (const kind of ["web","image","figma"]) {
  const card = byId(main,"card-"+kind);
  component("Stitch"+kind[0].toUpperCase()+kind.slice(1), card, "{ selected, select }: { selected:boolean; select:()=>void }",[[card,{
    attrs:{onClick:"select","aria-pressed":"selected",className:'"text-left bg-light-surface rounded-md p-5 flex flex-col gap-gutter-md hover:border-cobalt-selection hover:bg-light-surface-container-low transition-colors duration-state-change " + (selected ? "border-2 border-cobalt-selection" : "border border-light-outline-variant")'},
  }]]);
}
const libraryHero = byTag(library,"section")[0];
const folderKinds = ["deceptive","misleading","obstruction","pressure"];
component("StitchLibraryShelf",libraryHero,"{ active, select }: { active:number; select:(index:number)=>void }", byTag(libraryHero,"button").map((node,index)=>[node,{
  attrs:{onClick:`()=>select(${index%4})`,"aria-pressed":`active === ${index%4}`,...(index < 4 ? {
    className:JSON.stringify(attr(node,"class")+" stitch-folder"),
    onKeyDown:`(event)=>{if(event.key==="ArrowLeft"||event.key==="ArrowRight"){event.preventDefault();const next=(${index}+(event.key==="ArrowRight"?1:3))%4;select(next);event.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();}}`,
  } : {})},
}]).concat(folderKinds.flatMap((kind,index)=>{
  const folder=byId(libraryHero,"folder-"+kind);
  const [tab,body]=folder.childNodes.filter((node)=>node.tagName==="div");
  const [illustration,title]=body.childNodes.filter((node)=>node.tagName);
  return [[tab,{attrs:{className:JSON.stringify("stitch-folder-tab inline-block px-3.5 py-1 rounded-t-md bg-light-surface border border-b-0 border-light-outline-variant font-label text-label-sm text-light-on-surface-variant")}}],
    [body,{attrs:{className:JSON.stringify("stitch-folder-body bg-light-surface border border-light-outline-variant rounded-b-md rounded-tr-md p-4 h-44 flex flex-col justify-between")}}],
    [illustration,{attrs:{className:JSON.stringify(attr(illustration,"class").replace("h-28","h-24"))}}],
    [title,{attrs:{className:JSON.stringify("stitch-folder-title font-headline text-title-md text-light-on-surface")}}]];
})));
const authCard = byTag(auth,"main")[0];
const authForm = byId(authCard,"auth-step-signup");
const choices = byId(authCard,"auth-step-initial");
component("StitchAuth",auth.childNodes.find((node)=>node.tagName==="div"),
  "{ mode, setMode, login, submit, googleDisabled, disabled, messages }: { mode:'initial'|'login'|'signup'; setMode:(value:'initial'|'login'|'signup')=>void; login:()=>void; submit:FormEventHandler<HTMLFormElement>; googleDisabled:boolean; disabled:boolean; messages:ReactNode }",[
    [byId(authCard,"auth-title"),{children:'{mode === "signup" ? "LIGHTER 계정 만들기" : "계정에 로그인하세요"}'}],
    [choices,{attrs:{className:'mode === "initial" ? "flex flex-col gap-gutter-sm" : "hidden"'}}],
    [byTag(choices,"button")[0],{attrs:{onClick:"login",disabled:"googleDisabled"}}],
    [byTag(choices,"button")[1],{attrs:{onClick:"()=>setMode('signup')"}}],
    [authForm,{attrs:{onSubmit:"submit",className:'mode === "initial" ? "hidden" : "flex flex-col gap-gutter-md"'}}],
    [byTag(authForm,"input")[0],{attrs:{name:'"email"',maxLength:"254",autoComplete:'"email"'}}],
    [byTag(authForm,"input")[1],{attrs:{name:'"password"',minLength:"8",maxLength:"128",autoComplete:'mode === "signup" ? "new-password" : "current-password"'}}],
    [byTag(authForm,"button")[0],{attrs:{disabled:"disabled"},children:'{mode === "signup" ? "가입하고 시작하기" : "로그인"}'}],
    [byTag(authForm,"button")[1],{attrs:{onClick:"()=>setMode('initial')"}}],
    [authCard.childNodes.filter((node)=>node.tagName==="div").at(-1),{children:`{messages}{mode === "initial" && <button className="block mx-auto mb-2 text-label-md text-light-primary" onClick={()=>setMode("login")}>이메일로 로그인</button>}<a href="/" className="text-label-sm text-light-on-surface-variant hover:text-light-primary">홈으로 돌아가기</a>`}],
  ]);
const analysisMain = byTag(analyzing,"main")[0];
const analysisSections = byTag(analysisMain,"section");
const target = analysisSections[0].childNodes.find((node)=>node.tagName==="div");
const magnifier = nodes(target,(node)=>attr(node,"class")?.includes("animate-lens"))[0];
component("StitchAnalysis",analysisMain,"{ name, preview, steps }: { name:string; preview?:ReactNode; steps:ReactNode }",[
  [target,{children:`{preview ?? <div className="h-48 rounded bg-light-surface-container-low" aria-hidden="true" />}${react(magnifier,new Map())}`}],
  [byId(analysisMain,"analyzing-file"),{children:"{name}"}],
  [byId(analysisMain,"progress-pct"),{children:"분석 중"}],
  [byId(analysisMain,"progress-bar"),{attrs:{style:null,className:'"h-full w-1/3 bg-light-primary rounded-full stitch-indeterminate"'}}],
  [byId(analysisMain,"step-list"),{children:"{steps}"}],
  [byId(analysisMain,"studio-link"),{replace:"{null}"}],
]);

const studioHeader = byTag(studio,"header")[0];
const studioButtons = byTag(studioHeader,"button");
const projectBreadcrumb = byTag(studioHeader,"nav")[0];
component("StitchStudioToolbar",studioHeader,
  "{ project, name, status, undo, redo, toggleLeft, toggleRight, exportWork }: { project?:string; name?:string; status?:string; undo?:()=>void; redo?:()=>void; toggleLeft:()=>void; toggleRight:()=>void; exportWork?:()=>void }",[
    [studioButtons[0],{attrs:{onClick:"toggleLeft"}}],
    [byTag(projectBreadcrumb,"span").at(-1),{children:'{project ? <a href={"/projects/"+project}>저장소</a> : "예시 프로젝트"}'}],
    [byId(studioHeader,"studio-filename"),{children:"{name}"}],
    [byId(studioHeader,"save-status"),{children:"{status}"}],
    [studioButtons[1],{attrs:{onClick:"undo",disabled:"!undo"}}],
    [studioButtons[2],{attrs:{onClick:"redo",disabled:"!redo"}}],
    [studioButtons[3],{attrs:{onClick:"toggleRight",className:'"px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-on-surface"'}}],
    [studioButtons[4],{attrs:{onClick:"exportWork",disabled:"!exportWork"}}],
  ]);

const stage = byId(studio,"canvas-stage");
const inline = byId(stage,"inline-edit-bar");
const stageClass = (id, condition) => {
  const node = byId(stage,id);
  return [node,{attrs:{className:`${JSON.stringify(attr(node,"class").replace(/^hidden /,""))} + (${condition} ? " hidden" : "")`}}];
};
component("StitchDemoCanvas",stage,
  "{ applied, markers, zoom, copy, large, editing, setCopy, setLarge, review, fee, align, save, close }: { applied:boolean; markers:boolean; zoom:number; copy:string; large:boolean; editing:boolean; setCopy:(value:string)=>void; setLarge:(value:boolean)=>void; review:()=>void; fee:()=>void; align:()=>void; save:()=>void; close:()=>void }",[
    [stage,{attrs:{style:'{transform:"scale("+zoom/100+")"}'}}],
    stageClass("canvas-defer-before-slot","applied"),
    [byId(stage,"defer-selection-box"),{attrs:{onClick:"review",onKeyDown:'(event)=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();review();}}'}}],
    [byId(stage,"defer-btn-text"),{children:"{copy}",attrs:{className:'large ? "font-label text-label-lg" : "font-body text-body-sm text-light-on-surface-variant"'}}],
    stageClass("defer-marker","!markers"),
    stageClass("inline-edit-bar","!editing"),
    [byId(stage,"edit-copy-input"),{attrs:{defaultValue:null,value:"copy",onChange:"(event)=>setCopy(event.target.value)",maxLength:"60"}}],
    [byId(stage,"edit-size-select"),{attrs:{value:'large?"lg":"sm"',onChange:'(event)=>setLarge(event.target.value==="lg")'}}],
    [byTag(inline,"option")[1],{attrs:{selected:null}}],
    ...byTag(inline,"button").map((node,index)=>[node,{attrs:{onClick:["close","align","save"][index]}}]),
    [byId(stage,"popup-headline"),{children:'{applied ? "월 회비가 7,890원으로 변경됩니다" : "더 많은 혜택으로 계속 이용하세요"}'}],
    [byId(stage,"fee-marker"),{attrs:{onClick:"fee",hidden:"!markers",className:`${JSON.stringify(attr(byId(stage,"fee-marker"),"class"))} + (markers ? "" : " !hidden")`}}],
    stageClass("popup-actions-before","applied"),
    stageClass("popup-actions-after","!applied"),
    [byId(stage,"after-defer-btn"),{children:"{copy}",attrs:{onClick:"review"}}],
    [byId(stage,"after-agree-btn"),{attrs:{onClick:"fee"}}],
  ]);

writeFileSync(new URL("../app/stitch-templates.tsx", import.meta.url),
  "// Generated from the LIGHTER Stitch HTML by scripts/stitch-templates.mjs.\n" +
  'import type { FormEventHandler, ReactNode } from "react";\nimport { AccountNavigation } from "./account";\n\n' + exports.join("\n\n") + "\n");
