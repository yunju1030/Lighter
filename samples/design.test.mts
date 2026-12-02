import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { editHtml,htmlTargets } from "../app/website/edit.ts";
import { mergeEdit,readEdits,timeline } from "../app/editor/edits.ts";
import { exportSite } from "../app/website/export.ts";
import { openSite,readPage } from "../app/website/archive.ts";
import { createPreview } from "../app/website/preview.ts";
import { prepareFigmaCanvas,renderFigmaCanvas } from "../server/design-figma.ts";

test("multiple properties and elements survive undo, redo, saved JSON, and ZIP export",async()=>{
 const source='<!doctype html><button class="same" id="offer"><svg aria-label="icon"><path d="M0 0"/></svg> Winter sale</button><button class="same">Other offer</button><label><input type="checkbox" checked id="gift"> Gift (+3,000 won)</label><output id="total"></output><script>const gift=document.querySelector("#gift");function recalc(){document.querySelector("#total").textContent=28000+(gift.checked?3000:0)}gift.addEventListener("change",recalc);recalc()</script>';
 const original=await openSite(new File([source],"checkout.html"));
 const [file]=original.pages;
 const targets=htmlTargets(source).targets;
 const [first,second]=targets.filter(t=>t.name.startsWith("button"));
 const checkbox=targets.find(t=>t.unchecked);
 let history={past:[],present:{},future:[]};
 for(const [target,edit] of [[first,{text:"Winter selection"}],[first,{color:"#445566"}],[second,{text:"Other selection"}],[checkbox,{unchecked:true}]]){
  history=timeline(history,{edits:mergeEdit(history.present,file,target.id,edit)});
 }
 const approved=history.present;
 history=timeline(history,{move:"undo"});
 assert.equal(history.present[file][checkbox.id],undefined);
 history=timeline(history,{move:"redo"});
 assert.deepEqual(history.present,approved);
 const saved=readEdits(JSON.parse(JSON.stringify(approved)));
 const patched=editHtml(source,saved[file]);
 const preview=createPreview(patched.html,original,file,undefined,[],{offsets:patched.offsets,selected:first.id,channel:"local-test",scroll:[0,0]});
 assert.match(preview.html,/data-lighter-edit/);
 const zip=exportSite(original,{},saved);
 const restored=await openSite(new File([zip],"restored.zip"));
 const html=readPage(restored,file);
 assert.doesNotMatch(html,/data-lighter|postMessage|outline:/);
 const doc=new JSDOM(html,{runScripts:"dangerously"});
 const document=doc.window.document;
 assert.equal(document.querySelector("#offer").textContent.trim(),"Winter selection");
 assert.ok(document.querySelector("#offer svg path"));
 assert.match(document.querySelector("#offer").getAttribute("style"),/#445566/);
 assert.equal(document.querySelectorAll(".same")[1].getAttribute("style"),null);
 assert.equal(document.querySelectorAll(".same")[1].textContent,"Other selection");
 assert.equal(document.querySelector("#total").textContent,"28000");
 document.querySelector("#gift").click();
 assert.equal(document.querySelector("#total").textContent,"31000");
 doc.window.close();
});

test("original Figma SVG assets keep all pixels outside the edited OFT text box",async t=>{
 const folder=process.env.LIGHTER_FIGMA_TEST_DIR;
 if(!folder)return t.skip("Actual Figma assets are supplied locally when available.");
 const load=name=>readFile(join(folder,"lighter-oft-"+name),"utf8");
 const canvas=prepareFigmaCanvas(JSON.parse(await load("frame.json")),await load("true.svg"),await load("false.svg"));
 const target=canvas.layers.find(layer=>layer.text==="윈터 컬렉션 보러가기"&&layer.editable);
 assert.ok(target);
 const before=await renderFigmaCanvas(canvas,{});
 const edit=mergeEdit({},"frame",target.id,{text:"겨울 컬렉션 보기"});
 const saved=readEdits(JSON.parse(JSON.stringify(edit)));
 const updated=await renderFigmaCanvas(canvas,saved.frame);
 assert.deepEqual((await renderFigmaCanvas(canvas,saved.frame)).png,updated.png);
 const a=await sharp(before.png).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const b=await sharp(updated.png).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 assert.deepEqual(a.info,b.info);
 const {width,height}=a.info;
 const {x,y,w,h}=target.box;
 let changed=0,outside=0;
 for(let i=0;i<a.data.length;i+=4){
  if(a.data.readUInt32LE(i)===b.data.readUInt32LE(i))continue;
  changed++;
  const px=(i/4)%width,py=Math.floor(i/4/width);
  if(px<x*width-6||px>(x+w)*width+6||py<y*height-6||py>(y+h)*height+6)outside++;
 }
 assert.ok(changed>100);
 assert.equal(outside,0);
 assert.notEqual(updated.boxes[target.id].w,target.box.w);
});

test("OpenAI accepts only a scoped text proposal",async()=>{
 const {askStudio}=await import("../server/design-ai.ts");
 const previous=process.env.OPENAI_API_KEY;
 process.env.OPENAI_API_KEY="mock";
 const args={prompt:"Use neutral wording",mode:"edit",frame:"Home",name:"Collection button",text:"Shop now"};
 let calls=0;
 const fake=async(_url,options)=>{
  const body=JSON.parse(options.body);
  assert.equal(body.model,process.env.OPENAI_MODEL?.trim() || "gpt-4.1-mini");
  assert.equal(_url,"https://api.openai.com/v1/chat/completions");
  assert.equal(body.response_format.json_schema.strict,true);
  calls++;
  return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({explanation:"A clearer action",proposal:{text:"View collection",reason:"Describes the destination"}})}}]});
 };
 try{
  const advice=await askStudio(args,fake);
  assert.equal(advice.proposal.text,"View collection");
  assert.equal((await askStudio({...args,mode:"explain"},fake)).proposal,undefined);
  await assert.rejects(askStudio({...args,text:undefined},fake));
  assert.equal(calls,2);
  await assert.rejects(askStudio(args,async()=>new Response("",{status:429})),/호출 한도/);
 }finally{if(previous===undefined) delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=previous;}
});

test("simple rectangles can move and resize while masks and text backgrounds stay protected",async()=>{
 const paint=[{type:"SOLID",color:{r:1,g:0,b:0}}];
 const root={id:"0:1",name:"Frame",type:"FRAME",absoluteBoundingBox:{x:0,y:0,width:100,height:100},children:[
  {id:"1:1",name:"Shape",type:"RECTANGLE",absoluteBoundingBox:{x:2,y:4,width:10,height:10},fills:paint},
  {id:"1:2",name:"Button backing",type:"RECTANGLE",absoluteBoundingBox:{x:20,y:20,width:40,height:30},fills:paint},
  {id:"1:3",name:"Button label",type:"TEXT",characters:"Button",absoluteBoundingBox:{x:25,y:25,width:30,height:10}},
 ]};
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect data-node-id="1:1" x="2" y="4" width="10" height="10" fill="#ff0000"/><rect data-node-id="1:2" x="20" y="20" width="40" height="30" fill="#ff0000"/></svg>';
 const canvas=prepareFigmaCanvas(root,svg,svg);
 assert.ok(canvas.layers.find(item=>item.id==="1:1").geometry);
 assert.equal(canvas.layers.find(item=>item.id==="1:2").geometry,undefined);
 const result=await renderFigmaCanvas(canvas,{"1:1":{x:6,y:75,width:18,height:12,color:"#00ff00"},"1:2":{color:"#0000ff"}});
 assert.deepEqual(result.boxes["1:1"],{x:.06,y:.75,w:.18,h:.12});
 const {data}=await sharp(result.png).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 assert.deepEqual([...data.subarray((77*100+7)*4,(77*100+7)*4+4)],[0,255,0,255]);
 await assert.rejects(renderFigmaCanvas(canvas,{"1:2":{x:1}}));
 await assert.rejects(renderFigmaCanvas(canvas,{"1:1":{x:25,y:25}}));
});
