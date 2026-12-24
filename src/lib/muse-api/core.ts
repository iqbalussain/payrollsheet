// Framework-agnostic core for Muse payroll API. Server-only: never import in client code.
export type Json = Record<string, unknown>;
export interface Db {
  searchEmployees(q: string, limit: number): Promise<Json[]>;
  payrollLines(month: string, site?: string): Promise<Json[]>;
  batches(month?: string, status?: string): Promise<Json[]>;
  attendance(month: string, site?: string): Promise<Json[]>;
  updateEmployee(id: number, patch: Json): Promise<Json>;
  setAdvance(lineId: string, newAdvance: number): Promise<Json>;
  markLinePaid(lineId: string, employeeId: number, amount: number, expectedPaid: number, idem: string): Promise<Json>;
  markBatchPaid(batchId: string): Promise<Json>;
  audit(entry: Json): Promise<void>;
  idempotencyGet(key: string): Promise<Json | null>;
  idempotencyPut(key: string, result: Json): Promise<void>;
}
export interface Deps { db: Db; env: Record<string,string|undefined>; fetchFn?: typeof fetch; now?: () => number; }

const buckets = new Map<string, {n:number; reset:number}>();
export function rateLimit(key: string, limit=120, windowMs=60000, now=Date.now()): boolean {
  const b = buckets.get(key);
  if (!b || now > b.reset) { buckets.set(key,{n:1,reset:now+windowMs}); return true; }
  if (b.n >= limit) return false; b.n++; return true;
}
export function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder(); const x=enc.encode(a), y=enc.encode(b);
  let diff = x.length ^ y.length; const len = Math.max(x.length,y.length);
  for (let i=0;i<len;i++) diff |= (x[i]??0) ^ (y[i]??0);
  return diff===0;
}
function json(status:number, body:unknown): Response {
  return new Response(JSON.stringify(body), {status, headers:{'content-type':'application/json','cache-control':'no-store'}});
}
const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:Number(v??0)||0;
const monthOk=(m:string)=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m);

async function gemini(deps:Deps, prompt:string): Promise<string> {
  const key=deps.env.GEMINI_API_KEY; if(!key) throw Object.assign(new Error('GEMINI_API_KEY not configured'),{status:503});
  const model=deps.env.GEMINI_MODEL||'gemini-2.5-flash';
  const f=deps.fetchFn??fetch;
  const r=await f(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{
    method:'POST', headers:{'content-type':'application/json','x-goog-api-key':key},
    body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.2,maxOutputTokens:1024}})});
  if(!r.ok) throw Object.assign(new Error(`Gemini error ${r.status}`),{status:502});
  const d:any=await r.json();
  return d?.candidates?.[0]?.content?.parts?.map((p:any)=>p.text??'').join('')??'';
}
// Google Sheets via service account JWT (RS256) using WebCrypto — no extra deps.
function b64url(data:Uint8Array|string):string{
  const bytes=typeof data==='string'?new TextEncoder().encode(data):data;
  let s=''; bytes.forEach(b=>s+=String.fromCharCode(b));
  return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
async function sheetsToken(deps:Deps):Promise<string>{
  const email=deps.env.GOOGLE_SERVICE_ACCOUNT_EMAIL, pem=deps.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
  if(!email||!pem) throw Object.assign(new Error('Google Sheets service account not configured'),{status:503});
  const now=Math.floor((deps.now?.()??Date.now())/1000);
  const head=b64url(JSON.stringify({alg:'RS256',typ:'JWT'}));
  const claim=b64url(JSON.stringify({iss:email,scope:'https://www.googleapis.com/auth/spreadsheets',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600}));
  const der=Uint8Array.from(atob(pem.replace(/\\n/g,'\n').replace(/-----[^-]+-----/g,'').replace(/\s/g,'')),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey('pkcs8',der,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const sig=new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,new TextEncoder().encode(`${head}.${claim}`)));
  const f=deps.fetchFn??fetch;
  const r=await f('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:`${head}.${claim}.${b64url(sig)}`})});
  if(!r.ok) throw Object.assign(new Error('Google auth failed'),{status:502});
  return ((await r.json()) as any).access_token;
}
async function sheets(deps:Deps, method:string, path:string, body?:unknown):Promise<any>{
  const token=await sheetsToken(deps); const f=deps.fetchFn??fetch;
  const r=await f(`https://sheets.googleapis.com/v4/spreadsheets/${path}`,{method,
    headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
  if(!r.ok) throw Object.assign(new Error(`Sheets error ${r.status}`),{status:502});
  return r.json();
}

export async function handleMuseApi(request:Request, deps:Deps):Promise<Response>{
  const url=new URL(request.url); const path=url.pathname.replace(/^\/api\/muse\/?/,'');
  const started=Date.now();
  const finish=async(status:number,body:unknown,action=path)=>{
    try{ await deps.db.audit({actor:'muse-api',action,method:request.method,path:url.pathname,status,ms:Date.now()-started,at:new Date().toISOString()}); }catch{}
    return json(status,body);
  };
  // Auth: Bearer or X-Api-Key, constant-time
  const expected=deps.env.MUSE_API_KEY;
  if(!expected) return finish(503,{error:'MUSE_API_KEY not configured'});
  const provided=request.headers.get('x-api-key')||(request.headers.get('authorization')||'').replace(/^Bearer\s+/i,'');
  if(!provided||!constantTimeEqual(provided,expected)) return finish(401,{error:'unauthorized'});
  const ip=request.headers.get('cf-connecting-ip')||request.headers.get('x-forwarded-for')||'unknown';
  if(!rateLimit(ip, Number(deps.env.MUSE_API_RATE_LIMIT||120))) return finish(429,{error:'rate_limited'});

  const body:Json = request.method==='GET'?{}:await request.json().catch(()=>({}));
  const q=url.searchParams;
  try{
    // ---- READ ----
    if(request.method==='GET'&&path==='health') return finish(200,{ok:true,service:'muse-payroll-api',version:1});
    if(request.method==='GET'&&path==='employees'){
      const limit=Math.min(100,Math.max(1,Number(q.get('limit')||25)));
      return finish(200,{data:await deps.db.searchEmployees(q.get('q')||'',limit)});
    }
    if(request.method==='GET'&&path==='payroll/summary'){
      const month=q.get('month')||''; if(!monthOk(month)) return finish(400,{error:'month must be YYYY-MM'});
      const lines=await deps.db.payrollLines(month,q.get('site')||undefined);
      const sum=(k:string)=>lines.reduce((a,l)=>a+num(l[k]),0);
      return finish(200,{month,site:q.get('site'),lines:lines.length,gross:sum('gross_pay'),net:sum('net_pay')||sum('net_salary'),
        paid:sum('paid'),outstanding:Math.max(0,(sum('net_pay')||sum('net_salary'))-sum('paid')),
        advances:{prev:sum('prev_advance'),new:sum('new_advance'),recovered:sum('advance_recovery')}});
    }
    if(request.method==='GET'&&path==='batches')
      return finish(200,{data:await deps.db.batches(q.get('month')||undefined,q.get('status')||undefined)});
    if(request.method==='GET'&&path==='advances/outstanding'){
      const month=q.get('month')||''; if(!monthOk(month)) return finish(400,{error:'month must be YYYY-MM'});
      const lines=await deps.db.payrollLines(month,q.get('site')||undefined);
      const data=lines.map(l=>({line_id:l.id,employee_id:l.employee_id,
        outstanding:num(l.prev_advance)+num(l.new_advance)-num(l.advance_recovery)}))
        .filter(x=>x.outstanding>0).sort((a,b)=>b.outstanding-a.outstanding);
      return finish(200,{month,data,total:data.reduce((a,x)=>a+x.outstanding,0)});
    }
    if(request.method==='GET'&&path==='attendance/summary'){
      const month=q.get('month')||''; if(!monthOk(month)) return finish(400,{error:'month must be YYYY-MM'});
      const rows=await deps.db.attendance(month,q.get('site')||undefined);
      const byEmp=new Map<string,Json>();
      for(const r of rows){const k=String(r.employee_id);const e=byEmp.get(k)??{employee_id:r.employee_id,days:0,hours:0,overtime:0};
        e.days=num(e.days)+1;e.hours=num(e.hours)+num(r.verified_hours??r.total_hours);e.overtime=num(e.overtime)+num(r.overtime_hours);byEmp.set(k,e);}
      return finish(200,{month,data:[...byEmp.values()]});
    }
    // ---- WRITE (confirm + idempotency required) ----
    if(request.method!=='GET'){
      const idem=request.headers.get('idempotency-key')||String(body.idempotency_key||'');
      if(body.confirm!==true) return finish(400,{error:'confirm:true required for writes'});
      if(idem.length<8) return finish(400,{error:'Idempotency-Key header (>=8 chars) required'});
      const prior=await deps.db.idempotencyGet(idem);
      if(prior) return finish(200,{duplicate:true,result:prior});
      let result:Json;
      if(path==='advances'&&request.method==='POST'){
        if(typeof body.line_id!=='string'||typeof body.new_advance!=='number'||body.new_advance<0||body.new_advance>1000000)
          return finish(400,{error:'line_id and new_advance>=0 required'});
        result=await deps.db.setAdvance(body.line_id,body.new_advance);
      } else if(path==='payments/mark-paid'&&request.method==='POST'){
        if(typeof body.line_id!=='string'||typeof body.employee_id!=='number'||typeof body.amount!=='number'||body.amount<=0)
          return finish(400,{error:'line_id, employee_id, amount>0 required'});
        result=await deps.db.markLinePaid(body.line_id,body.employee_id,body.amount,num(body.expected_paid),idem);
      } else if(path==='batches/mark-paid'&&request.method==='POST'){
        if(typeof body.batch_id!=='string') return finish(400,{error:'batch_id required'});
        result=await deps.db.markBatchPaid(body.batch_id);
      } else if(path.startsWith('employees/')&&request.method==='PATCH'){
        const id=Number(path.split('/')[1]); if(!Number.isInteger(id)||id<=0) return finish(400,{error:'employee id required'});
        const allowed=['name','trade','status','hourly_rate','default_food_deduction'];
        const patch=Object.fromEntries(Object.entries(body).filter(([k])=>allowed.includes(k)));
        if(!Object.keys(patch).length) return finish(400,{error:`no allowed fields; allowed: ${allowed.join(',')}`});
        result=await deps.db.updateEmployee(id,patch);
      }
      // ---- GEMINI (aggregates/minimised only) ----
      else if(path==='ai/summarise'&&request.method==='POST'){
        const month=String(body.month||''); if(!monthOk(month)) return finish(400,{error:'month YYYY-MM required'});
        const lines=await deps.db.payrollLines(month,body.site?String(body.site):undefined);
        const agg={month,lines:lines.length,gross:lines.reduce((a,l)=>a+num(l.gross_pay),0),
          net:lines.reduce((a,l)=>a+num(l.net_pay),0),paid:lines.reduce((a,l)=>a+num(l.paid),0),
          overtime_hours:lines.reduce((a,l)=>a+num(l.overtime_hours),0)};
        const text=await gemini(deps,`Summarise this payroll aggregate for a manager in Oman. Currency OMR. Be brief, flag risks. Data: ${JSON.stringify(agg)}`);
        result={summary:text,aggregate:agg};
      } else if(path==='ai/draft-message'&&request.method==='POST'){
        const topic=String(body.topic||'').slice(0,500); if(!topic) return finish(400,{error:'topic required'});
        const lang=String(body.language||'English').slice(0,30);
        result={message:await gemini(deps,`Draft a short polite ${lang} message to payroll staff about: ${topic}. No placeholders for amounts unless needed.`)};
      }
      // ---- SHEETS ----
      else if(path==='sheets/export-summary'&&request.method==='POST'){
        const month=String(body.month||''); const sheetId=String(body.spreadsheet_id||deps.env.GOOGLE_SHEET_ID||'');
        if(!monthOk(month)||!sheetId) return finish(400,{error:'month and spreadsheet_id (or GOOGLE_SHEET_ID) required'});
        const lines=await deps.db.payrollLines(month,body.site?String(body.site):undefined);
        const values=[['month','employee_id','gross_pay','net_pay','paid','new_advance'],
          ...lines.map(l=>[month,l.employee_id,num(l.gross_pay),num(l.net_pay),num(l.paid),num(l.new_advance)])];
        const range=String(body.range||'Payroll!A1');
        result=await sheets(deps,'PUT',`${sheetId}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,{range,values});
      } else if(path==='sheets/import-attendance'&&request.method==='POST'){
        const sheetId=String(body.spreadsheet_id||deps.env.GOOGLE_SHEET_ID||'');
        const range=String(body.range||'Attendance!A1:E1000');
        if(!sheetId) return finish(400,{error:'spreadsheet_id required'});
        const d=await sheets(deps,'GET',`${sheetId}/values/${encodeURIComponent(range)}`);
        const rows=(d.values??[]).slice(1).map((r:any[])=>({employee_id:r[0],work_date:r[1],site:r[2],hours:Number(r[3]||0),overtime:Number(r[4]||0)}))
          .filter((r:any)=>r.employee_id&&/^\d{4}-\d{2}-\d{2}$/.test(r.work_date));
        // Preview only by default; caller reviews then uses app import. No silent bulk write.
        result={preview:rows,count:rows.length,note:'preview only — confirm in app attendance import to save'};
      } else return finish(404,{error:'not_found',path});
      await deps.db.idempotencyPut(idem,result);
      return finish(200,{ok:true,result});
    }
    return finish(404,{error:'not_found',path});
  }catch(e:any){
    return finish(e?.status||500,{error:e?.message||'internal_error'});
  }
}
