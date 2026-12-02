export function figmaRetryAt(header:string|null, now=Date.now()): number|undefined {
  const value=header?.trim();
  if(!value)return;
  if(!/^\d+$/.test(value)&&!/^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*(?:,| )/i.test(value))return;
  const time=/^\d+$/.test(value)?now+Number(value)*1000:Date.parse(value);
  if(!Number.isFinite(time)||time>8.64e15||time<0)return;
  return time;
}

