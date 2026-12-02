import { imageHref } from "./types";
const memory = new Map<string,File>();
export const forgetCachedImage = (project:string,scan:string) => memory.delete(imageHref(project,scan));
export const cachedImage = (project:string,scan:string) => memory.get(imageHref(project,scan));
export function cacheImage(project:string,scan:string,file:File) {
  const key=imageHref(project,scan);
  memory.delete(key);memory.set(key,file);
  if(memory.size>8)memory.delete(memory.keys().next().value!);
}
