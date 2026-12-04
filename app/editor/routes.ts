export type ScreenKind="figma"|"html"|"image";
export function projectStudioHref(project:string,target?:string,kind?:ScreenKind,item?:number){
  const query=new URLSearchParams();
  if(target&&kind){query.set("screen",target);query.set("kind",kind);}
  if(item!==undefined&&item>=0)query.set("item",String(item));
  return "/projects/"+encodeURIComponent(project)+"/design"+(query.size?"?"+query:"");
}

export function rememberReviewLocation(settings: URLSearchParams, screen?: { id: string; kind: ScreenKind }) {
  const url = new URL(window.location.href);
  for (const key of ["page", "finding", "view", "item", "zoom"]) url.searchParams.delete(key);
  settings.forEach((value, key) => url.searchParams.set(key, value));
  if (screen) {
    url.searchParams.set("screen", screen.id);
    url.searchParams.set("kind", screen.kind);
  }
  window.history.replaceState(window.history.state, "", url);
}
