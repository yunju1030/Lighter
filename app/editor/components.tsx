"use client";
import { useState } from "react";
import type { ElementEdit } from "./edits";

export function ElementPanel({name,text,color,allowColor,fontSize,geometry,checkbox,disabled,apply}:{
  name:string;text?:string;color?:string;allowColor:boolean;fontSize?:number;geometry?:{x:number;y:number;width:number;height:number};checkbox?:boolean;disabled?:boolean;apply:(edit:ElementEdit)=>void;
}){
  const [draft,setDraft]=useState(text??"");
  const [shade,setShade]=useState(color??"#1d2924");
  const [size,setSize]=useState(fontSize??16);
  const [box,setBox]=useState(geometry);
  return <section className="change editor-properties"><h3>선택한 요소</h3><p>{name}</p><h3>속성</h3>
    {text!==undefined&&<><label>문구<input value={draft} maxLength={500} disabled={disabled} onChange={e=>setDraft(e.target.value)}/></label>
      <button type="button" className="button secondary" disabled={disabled||draft===text} onClick={()=>apply({text:draft})}>문구 변경 미리보기</button></>}
    {allowColor&&<><label>{text===undefined?"배경색":"텍스트 색상"}<input type="color" value={shade} disabled={disabled} onChange={e=>setShade(e.target.value)}/></label>
      <button type="button" className="button secondary" disabled={disabled||shade===color} onClick={()=>apply({color:shade})}>색상 변경 미리보기</button></>}
    {text!==undefined&&<><label>텍스트 크기(px)<input type="number" min={6} max={144} value={size} disabled={disabled} onChange={e=>setSize(Number(e.target.value))}/></label>
      <button type="button" className="button secondary" disabled={disabled||size<6||size>144||size===fontSize} onClick={()=>apply({fontSize:size})}>텍스트 크기 미리보기</button></>}
    {box&&<><div className="shape-controls">{(["x","y","width","height"] as const).map(key=><label key={key}>{{x:"가로 위치",y:"세로 위치",width:"너비",height:"높이"}[key]}<input type="number" min={0} max={10000} value={box[key]} disabled={disabled} onChange={e=>setBox({...box,[key]:Number(e.target.value)})}/></label>)}</div>
      <button type="button" className="button secondary" disabled={disabled||box.width<=0||box.height<=0} onClick={()=>apply(box)}>도형 위치·크기 미리보기</button></>}
    {checkbox&&<button type="button" className="button secondary" disabled={disabled} onClick={()=>apply({unchecked:true})}>기본 선택 해제 미리보기</button>}
    {text===undefined&&!checkbox&&!allowColor&&<p className="muted">직접 편집할 수 있는 단일 텍스트 또는 정적 체크박스를 선택해 주세요.</p>}
  </section>;
}

