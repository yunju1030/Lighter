import { createServer } from "node:http";

const path="/api/figma/callback";
createServer(async (request,response)=>{
  const headers={"Cache-Control":"no-store","Referrer-Policy":"no-referrer"};
  const target=request.url??"";
  if(request.method!=="GET"||!target.startsWith(path+"?")&&target!==path||target.length>4000){
    response.writeHead(404,headers).end();
    return;
  }
  try {
    const upstream=await fetch("http://127.0.0.1:3000"+target,{redirect:"manual",signal:AbortSignal.timeout(20_000)});
    const location=upstream.headers.get("location");
    if(location)headers.Location=location;
    if(upstream.headers.get("x-lighter-figma-callback")==="ready")headers["X-Lighter-Figma-Callback"]="ready";
    response.writeHead(upstream.status,{...headers,"Content-Type":"text/plain; charset=utf-8"}).end(await upstream.text());
  } catch {
    response.writeHead(502,headers).end("Lighter callback unavailable");
  }
}).listen(3443,"127.0.0.1",()=>console.log("Figma callback relay: http://127.0.0.1:3443/api/figma/callback"));
