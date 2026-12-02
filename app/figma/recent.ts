export function recentRequests<T>(limit:number, ttl:number){
  const ready=new Map<string,{expires:number;value:T}>();
  const pending=new Map<string,Promise<T>>();
  function put(key:string,value:T){
    ready.delete(key);
    ready.set(key,{value,expires:Date.now()+ttl});
    while(ready.size>limit)ready.delete(ready.keys().next().value!);
  }
  function get(key:string,load:()=>Promise<T>,alias?:(value:T)=>string|undefined){
    const hit=ready.get(key);
    if(hit&&hit.expires>Date.now())return Promise.resolve(hit.value);
    if(hit)ready.delete(key);
    const current=pending.get(key);
    if(current)return current;
    const request=Promise.resolve().then(load).then(value=>{
      if(pending.get(key)===request){
        put(key,value);
        const additional=alias?.(value);
        if(additional&&additional!==key)put(additional,value);
      }
      return value;
    }).finally(()=>{if(pending.get(key)===request)pending.delete(key);});
    pending.set(key,request);
    return request;
  }
  function clear(prefix:string){
    for(const key of ready.keys())if(key.startsWith(prefix))ready.delete(key);
    for(const key of pending.keys())if(key.startsWith(prefix))pending.delete(key);
  }
  return {get,clear};
}
