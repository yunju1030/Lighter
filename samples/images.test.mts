import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { analyzeImage, cropImage, defaultImageModel, imageRules, prepareImage, reviewStoredFindings, validateImageResponse } from "../server/image-analysis.ts";

test("maps markers from the selected area back to the full image", async () => {
  const original = await sharp({ create: { width: 400, height: 200, channels: 3, background: "white" } }).jpeg().toBuffer();
  const cropped = await cropImage(original, { x:.25, y:.2, width:.5, height:.4 });
  const { width, height } = await sharp(cropped.image).metadata();
  assert.equal(width, 200);
  assert.equal(height, 80);
  assert.deepEqual(cropped.toOriginal({ x:.5, y:.5 }), { x:.5, y:.4 });
  await assert.rejects(cropImage(original, { x:.8, y:0, width:.4, height:.4 }));
});

test("uses the versioned scan rules and validates actual PNG/JPEG bytes", async () => {
  const rules = await imageRules();
  assert.deepEqual(rules.ids, Array.from({length:13}, (_, i) => String(i + 1)));
  assert.ok(rules.prompt.includes("특정옵션의 사전선택"));
  const image = sharp({ create: { width: 350, height: 510, channels: 3, background: "white" } });
  const png = await image.clone().png().toBuffer();
  const jpeg = await image.clone().jpeg().toBuffer();
  const webp = await image.clone().webp().toBuffer();
  assert.equal((await prepareImage(new File([webp],"screen.webp",{type:"image/webp"}))).mime,"image/webp");
  assert.equal((await prepareImage(new File([png],"screen.png",{ type:"image/png" }))).mime,"image/png");
  assert.equal((await prepareImage(new File([jpeg],"screen.jpg",{ type:"image/jpeg" }))).mime,"image/jpeg");
  await assert.rejects(prepareImage(new File([png],"screen.jpg",{ type:"image/jpeg" })));
  await assert.rejects(prepareImage(new File(["<svg/>"],"screen.png",{ type:"image/png" })));
  await assert.rejects(prepareImage(new File([],"screen.png",{ type:"image/png" })));
});

test("keeps relative marker coordinates and distinguishes a checked option from a default", () => {
  const fixture = { typeId:"3", evidence:"선물 포장 추가 (+3,000원)", observation:"미리 선택됐어요.", reason:"금액이 올라요.",
    verification:"선택이 필요해요.", improvement:"체크를 해제하세요.", x:.12, y:.59,
    paidOptionEvidence:"선물 포장 추가 (+3,000원)", selectionEvidence:"체크박스에 체크 표시가 있어요." };
  const [result] = validateImageResponse({ findings:[fixture] },["3"]);
  assert.equal(result.evidence,fixture.evidence);
  assert.equal(result.severity,"yellow");
  assert.equal(result.x,.12);
  assert.equal(result.y,.59);
  assert.match(result.observation,/선택된 상태/);
  assert.match(result.verification,/직접 선택하기 전에도/);
  assert.match(result.improvement,/처음부터 선택되어 있었다면/);
  assert.throws(() => validateImageResponse({ findings:[{ ...fixture,typeId:"99" }] },["3"]));
  assert.throws(() => validateImageResponse({ findings:[{ ...fixture,x:1.001 }] },["3"]));
  assert.throws(() => validateImageResponse({ findings:[{ ...fixture,y:"0.5" }] },["3"]));
  assert.throws(() => validateImageResponse({ findings:[{ ...fixture,evidence:" " }] },["3"]));
  assert.deepEqual(validateImageResponse({ findings:[{ ...fixture,selectionEvidence:"체크박스가 해제된 상태예요." }] },["3"]),[]);
  const badge = { ...fixture,evidence:"무료",paidOptionEvidence:"무료시청 배지",selectionEvidence:"쿠팡플레이 아이콘",x:.14,y:.47 };
  assert.deepEqual(validateImageResponse({ findings:[badge] },["3"]),[]);
  assert.deepEqual(validateImageResponse({ findings:[{ ...fixture,evidence:"무료시청 배지" }] },["3"]),[]);
  assert.deepEqual(validateImageResponse({ findings:[{ ...fixture,paidOptionEvidence:"파손 보험 (+5,000원)" }] },["3"]),[]);
  assert.deepEqual(reviewStoredFindings([{...badge,paidOptionEvidence:undefined,selectionEvidence:undefined}]),[]);
  assert.equal(reviewStoredFindings([result])?.length,1);
  const figmaNodes = new Map([["1:2",new Set(["2:4"])]]);
  const [figma] = validateImageResponse({ findings:[{ ...fixture,nodeId:"1:2",prototypeDestination:"2:4" }] },["3"],figmaNodes);
  assert.equal(figma.severity,"yellow");
  assert.equal(figma.prototypeDestination,"2:4");
  assert.equal(validateImageResponse({ findings:[{ ...fixture,nodeId:"1:2",prototypeDestination:"99:99" }] },["3"],figmaNodes)[0].prototypeDestination,undefined);
});

test("accepts a real empty result while separating billing and incomplete model errors", async () => {
  const rules=await imageRules();
  const previousKey=process.env.OPENROUTER_API_KEY;
  const originalFetch=globalThis.fetch;
  process.env.OPENROUTER_API_KEY="test-only";
  const run=()=>analyzeImage(Buffer.from([1]),defaultImageModel,rules);
  try {
    globalThis.fetch=async (_url,request)=>{
      const parsed=JSON.parse(request.body);
      assert.equal(parsed.model,defaultImageModel);
      assert.equal(parsed.messages[1].content[1].type,"image_url");
      assert.equal(_url,"https://openrouter.ai/api/v1/chat/completions");
      assert.equal(parsed.response_format.json_schema.strict,true);
      assert.equal(parsed.provider.require_parameters,true);
      assert.equal(parsed.provider.max_price.image,0);
      assert.equal(parsed.models,undefined);
      return Response.json({ model:"gpt-4.1-mini",choices:[{ finish_reason:"stop",message:{ content:'{"findings":[]}' } }] });
    };
    assert.deepEqual(await run(),{findings:[],responseModel:"gpt-4.1-mini"});
    globalThis.fetch=async ()=>Response.json({ error:{} },{ status:404 });
    await assert.rejects(run(),{ message:/모델 이름/,retryAllowed:true });
    globalThis.fetch=async ()=>Response.json({ error:{} },{ status:429 });
    await assert.rejects(run(),{ message:/호출 한도/,retryAllowed:true });
    globalThis.fetch=async ()=>Response.json({ choices:[{ finish_reason:"length",message:{ content:'{"findings":[]}' } }] });
    await assert.rejects(run(),{ retryAllowed:true });
    globalThis.fetch=async ()=>{throw new Error("dropped");};
    await assert.rejects(run(),{ retryAllowed:true });
  } finally {
    globalThis.fetch=originalFetch;
    if(previousKey===undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY=previousKey;
  }
});
