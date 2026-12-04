"use client";
import { useEffect, useReducer, useState } from "react";
import { accountCall } from "../account";
import { mergeEdit,timeline,type Edits,type ElementEdit } from "./edits";

export function useDesignState(project:string,target:string,kind:"html"|"figma",online:boolean) {
  const [state,dispatch]=useReducer(timeline,{past:[],present:{},future:[]});
  const [stored,setStored]=useState({revision:0,edits:{} as Edits});
  const [approved,setApproved]=useState<Edits>({});
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState("");
  const [remoteRevision, setRemoteRevision] = useState<number>();
  const key="lighter.design.v1:"+project+":"+target;
  useEffect(()=>{
    let active=true;
    async function load(){
      try{
        const result=online?await accountCall<typeof stored>("design:load",{project,target,kind}):JSON.parse(localStorage.getItem(key)??'{"revision":0,"edits":{}}');
        if(active){setStored(result);setApproved(result.edits);dispatch({move:"load",edits:result.edits});setReady(true);}
      }catch{if(active)setStatus("저장된 수정본을 읽을 수 없어요.");}
    }
    void load();return()=>{active=false;};
  },[project,target,kind,online,key]);
  const awaitingApproval=JSON.stringify(state.present)!==JSON.stringify(approved);
  const dirty = JSON.stringify(state.present) !== JSON.stringify(stored.edits);
  useEffect(() => {
    if (!online || !ready || busy) return;
    let active = true;
    async function refresh() {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await accountCall<typeof stored>("design:load", { project, target, kind });
        if (!active || next.revision <= stored.revision) return;
        if (dirty) {
          setRemoteRevision(next.revision);
          return;
        }
        setStored(next);
        setApproved(next.edits);
        dispatch({ move: "load", edits: next.edits });
        setRemoteRevision(undefined);
        setStatus("팀에서 저장한 최신 수정본을 불러왔어요.");
      } catch { /* Keep the last successfully loaded revision. */ }
    }
    const timer = window.setInterval(refresh, 7000);
    window.addEventListener("focus", refresh);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [project, target, kind, online, ready, busy, dirty, stored.revision]);

  async function save(){
    if(!ready||busy||awaitingApproval)return;
    setBusy(true);setStatus("");
    try{
      const next=online?await accountCall<typeof stored>("design:save",{project,target,kind,revision:stored.revision,edits:approved}):{revision:stored.revision+1,edits:approved};
      if(!online)localStorage.setItem(key,JSON.stringify(next));
      setStored(next);setStatus("Lighter 수정본을 저장했어요.");
    }catch(error){setStatus((error as Error).message);}
    finally{setBusy(false);}
  }
  return {remoteRevision,edits:state.present,stored,ready,busy,status,save,awaitingApproval,approve:()=>{if(ready&&!busy){setApproved(state.present);setStatus("");}},
    change:(page:string,id:string,edit:ElementEdit)=>{if(ready&&!busy)dispatch({edits:mergeEdit(state.present,page,id,edit)});},
    // 한 요소의 여러 속성을 한 번에 되돌림 (적용한 수정안 하나를 정확히 취소할 때)
    removeMany:(page:string,id:string,properties:(keyof ElementEdit)[])=>{
      const entry=state.present[page]?.[id];
      if(!ready||busy||!entry)return;
      const next={...entry};for(const property of properties)delete next[property];
      const entries={...state.present[page]};
      if(Object.keys(next).length)entries[id]=next;else delete entries[id];
      dispatch({edits:{...state.present,[page]:entries}});
    },
    remove:(page:string,id:string,property:keyof ElementEdit)=>{
      const entry=state.present[page]?.[id];
      if(!ready||busy||!entry)return;
      const next={...entry};delete next[property];
      const entries={...state.present[page]};
      if(Object.keys(next).length)entries[id]=next;else delete entries[id];
      dispatch({edits:{...state.present,[page]:entries}});
    },
    undo:()=>dispatch({move:"undo"}),redo:()=>dispatch({move:"redo"}),canUndo:!!state.past.length,canRedo:!!state.future.length,
    dirty};
}
