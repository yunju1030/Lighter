import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { parseFigmaLink,collectFrames,frameContext,verifiedTextAnchor,listFrames,renderFrame,figmaRequest } from "../server/figma-api.ts";
import { oauthUrl,seal,unseal } from "../server/figma-auth.ts";

const link="https://www.figma.com/design/ABCD1234abcd/Catalog?node-id=1-2";
test("only Figma design links are accepted and specific frames take priority",async()=>{
  assert.equal(parseFigmaLink(link).preferred,"1:2");
  assert.equal(parseFigmaLink("https://www.figma.com/design/ABCD1234abcd/branch/xyzABCD123/Catalog").fileKey,"xyzABCD123");
  for(const bad of [link.replace("www.figma.com","www.figma.com.example.com"),link.replace("/design/","/board/"),link.replace("https:","http:"),link.replace("1-2","oops")])assert.throws(()=>parseFigmaLink(bad));
  const frame={id:"1:2",type:"FRAME",name:"Checkout",children:[]};
  const root={type:"DOCUMENT",id:"0:0",name:"document",children:[{id:"0:1",type:"CANVAS",name:"Page",children:[{id:"1:1",type:"FRAME",name:"Other"},frame,{id:"9:9",type:"FRAME",name:"Hidden",visible:false}]}]};
  assert.deepEqual(collectFrames(root).map(f=>f.id),["1:1","1:2"]);
  const previous=globalThis.fetch;
  try {
    globalThis.fetch=async()=>Response.json({name:"Demo",document:root});
    assert.equal((await listFrames("mock",parseFigmaLink(link))).preferred,"1:2");
  } finally {globalThis.fetch=previous;}
});
test("checks PKCE, minimum scopes and account binding on encrypted tokens",()=>{
  const state=randomBytes(32).toString("base64url");
  const verifier=randomBytes(32).toString("base64url");
  const key=randomBytes(32);
  const redirect="https://example.test/api/figma/callback";
  const url=new URL(oauthUrl("client",redirect,state,verifier));
  assert.equal(url.origin,"https://www.figma.com");
  assert.equal(url.searchParams.get("scope"),"file_content:read,file_comments:write");
  assert.equal(url.searchParams.get("redirect_uri"),redirect);
  assert.equal(url.searchParams.get("code_challenge_method"),"S256");
  assert.equal(url.searchParams.get("state"),state);
  assert.notEqual(url.searchParams.get("code_challenge"),verifier);
  const sealed=seal("mock-access-token","account:a",key);
  assert.equal(unseal(sealed,"account:a",key),"mock-access-token");
  assert.throws(()=>unseal(sealed,"account:b",key));
});
test("anchors only unique visible text with verified geometry",()=>{
  const text={id:"2:1",type:"TEXT",name:"Label",characters:"선물 포장 추가 (+3,000원)",size:{x:140,y:20},relativeTransform:[[1,0,20],[0,1,60]]};
  const frame={id:"1:2",type:"FRAME",name:"Form",size:{x:300,y:200},children:[text,{...text,characters:"Hidden prompt",visible:false}]};
  assert.equal(frameContext(frame).includes("Hidden prompt"),false);
  assert.equal(frameContext(frame).includes("2:4"),false);
  const linked = {...frame,children:[{...text,interactions:[{actions:[{type:"NODE",destinationId:"2:4"}]}]}]};
  assert.equal(JSON.parse(frameContext(linked))[1].links[0].to,"2:4");
  assert.deepEqual(verifiedTextAnchor(frame,text.characters),{node_id:"1:2",node_offset:{x:90,y:70}});
  assert.equal(verifiedTextAnchor({...frame,children:[text,text]},text.characters),undefined);
  assert.equal(verifiedTextAnchor({...frame,children:[{...text,relativeTransform:[[0,1,20],[1,0,60]]}]},text.characters),undefined);
  assert.equal(verifiedTextAnchor(frame,"another label"),undefined);
});
test("blocks untrusted render URLs and keeps the bearer header on the Figma API",async()=>{
  const original=globalThis.fetch;
  const calls=[];
  try{
    globalThis.fetch=async(url,options)=>{
      calls.push({url:String(url),token:options.headers?.Authorization});
      return Response.json({images:{"1:2":"https://127.0.0.1/image.png"}});
    };
    await assert.rejects(renderFrame("mock","ABCD1234abcd","1:2"));
    assert.deepEqual(calls.map(call=>call.token),["Bearer mock"]);
    let body;
    globalThis.fetch=async(_url,options)=>{body=JSON.parse(options.body);return Response.json({id:"comment123"});};
    await figmaRequest("mock","files/ABCD1234abcd/comments",{message:"Reviewed"});
    assert.deepEqual(body,{message:"Reviewed"});
  }finally{globalThis.fetch=original;}
});

test("Retry-After accepts seconds, dates and unknown values without inventing a delay",async()=>{
 const {figmaRetryAt}=await import("../server/figma-rate.ts");
 const now=Date.parse("2026-12-02T03:00:00Z");
 assert.equal(figmaRetryAt("120",now),now+120000);
 assert.equal(figmaRetryAt("Wed, 02 Dec 2026 03:02:00 GMT",now),now+120000);
 for(const value of [null,"","1.5","unknown","-2"])assert.equal(figmaRetryAt(value,now),undefined);
});

test("same frame/version coalesces pending requests and reuses success",async()=>{
 const {recentRequests}=await import("../app/figma/recent.ts");
 const cache=recentRequests(4,60_000);
 let calls=0;
 const load=async()=>++calls;
 assert.deepEqual(await Promise.all([cache.get("frame:1",load),cache.get("frame:1",load)]),[1,1]);
 assert.equal(await cache.get("frame:1",load),1);
 assert.equal(await cache.get("frame:2",load),2);
 await assert.rejects(cache.get("broken",async()=>{throw Error("429")}));
 assert.equal(await cache.get("broken",load),3);
 cache.clear("frame:");
 assert.equal(await cache.get("frame:1",load),4);
});

test("a mocked Figma 429 reports the endpoint and passes an absolute retry time",async()=>{
 const {figmaRequest}=await import("../server/figma-api.ts");
 const saved=globalThis.fetch, warn=console.warn;
 const logs=[];
 try{
  console.warn=(...args)=>logs.push(args);
  globalThis.fetch=async()=>new Response(null,{status:429,headers:{"Retry-After":"120"}});
  const start=Date.now();
  await assert.rejects(figmaRequest("mock","files/privateKey/nodes?ids=1"),error=>error.status===429&&error.retryAt>=start+120000);
  assert.equal(logs[0][1].endpoint,"/v1/files/:file/nodes");
  assert.equal(logs[0][1].retryAfter,"120");
  assert.doesNotMatch(JSON.stringify(logs),/privateKey/);
  globalThis.fetch=async()=>new Response(null,{status:429});
  await assert.rejects(figmaRequest("mock","images/privateKey?ids=1"),error=>error.status===429&&error.retryAt===undefined);
  assert.equal(logs[1][1].retryAfter,"missing");
 }finally{globalThis.fetch=saved;console.warn=warn;}
});
