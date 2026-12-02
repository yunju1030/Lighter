import type { ElementEdit } from "../editor/edits";
export type CanvasLayer={id:string;name:string;text?:string;color?:string;editable:boolean;fontSize?:number;geometry?:{x:number;y:number;width:number;height:number};reason?:string;box?:{x:number;y:number;w:number;h:number}};
export type CanvasDocument={name:string;layers:CanvasLayer[]};
export type FrameEdits=Record<string,ElementEdit>;

