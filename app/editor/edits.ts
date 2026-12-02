export type ElementEdit = { text?: string; color?: string; unchecked?: boolean; fontSize?:number; x?:number; y?:number; width?:number; height?:number };
export type Edits = Record<string,Record<string,ElementEdit>>;
export const validColor = (value: unknown): value is string => typeof value==="string" && /^#[0-9a-f]{6}$/i.test(value);
export function readEdits(input:unknown):Edits {
  if(!input||typeof input!=="object"||Array.isArray(input))throw new Error("수정 형식을 확인해 주세요.");
  let count=0;
  return Object.fromEntries(Object.entries(input).map(([page,nodes])=>{
    if(page.length>1000||!nodes||typeof nodes!=="object"||Array.isArray(nodes))throw new Error("페이지를 확인해 주세요.");
    return [page,Object.fromEntries(Object.entries(nodes).map(([id,value])=>{
      if(++count>200||id.length>128||!value||typeof value!=="object"||Array.isArray(value))throw new Error("수정 요소를 확인해 주세요.");
      const edit=value as ElementEdit;
      if(Object.keys(edit).some(k=>!["text","color","unchecked","fontSize","x","y","width","height"].includes(k))
        ||edit.text!==undefined&&(typeof edit.text!=="string"||edit.text.length>500)
        ||edit.color!==undefined&&!validColor(edit.color)
        ||edit.fontSize!==undefined&&(!Number.isFinite(edit.fontSize)||edit.fontSize<6||edit.fontSize>144)
        ||[edit.x,edit.y,edit.width,edit.height].some(v=>v!==undefined&&(!Number.isFinite(v)||v<0||v>10000))
        ||edit.unchecked!==undefined&&edit.unchecked!==true)throw new Error("수정 속성을 확인해 주세요.");
      return [id,edit];
    }))];
  }));
}
export function mergeEdit(current:Edits,page:string,id:string,edit:ElementEdit):Edits {
  const nodes=Object.hasOwn(current,page)?current[page]:{};
  return {...current,[page]:{...nodes,[id]:{...nodes[id],...edit}}};
}
export type Timeline={past:Edits[];present:Edits;future:Edits[]};
export function timeline(state:Timeline,action:{edits?:Edits;move?:"undo"|"redo"|"load"}):Timeline{
  if(action.move==="load")return {past:[],present:action.edits??{},future:[]};
  if(action.move==="undo")return state.past.length?{past:state.past.slice(0,-1),present:state.past.at(-1)!,future:[state.present,...state.future]}:state;
  if(action.move==="redo")return state.future.length?{past:[...state.past,state.present],present:state.future[0],future:state.future.slice(1)}:state;
  return action.edits?{past:[...state.past.slice(-49),state.present],present:action.edits,future:[]}:state;
}

