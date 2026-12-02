export type ScreenKind="figma"|"html"|"image";
export function projectStudioHref(project:string,target?:string,kind?:ScreenKind,item?:number){
  const query=new URLSearchParams();
  if(target&&kind){query.set("screen",target);query.set("kind",kind);}
  if(item!==undefined&&item>=0)query.set("item",String(item));
  return "/projects/"+encodeURIComponent(project)+"/design"+(query.size?"?"+query:"");
}
