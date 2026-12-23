const origin='https://asea-college.github.io';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'content-type,x-stamp-session','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store','Vary':'Origin'};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
const url=Deno.env.get('SUPABASE_URL')!;const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
async function db(path:string,method='GET',body?:unknown,prefer='return=representation') {
 const r=await fetch(url+'/rest/v1/'+path,{method,headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',Prefer:prefer},body:body===undefined?undefined:JSON.stringify(body)});
 if(!r.ok){console.error('stamp database error',r.status);throw Error('저장소 처리에 실패했습니다. 잠시 후 다시 시도해 주세요.');}const text=await r.text();return text?JSON.parse(text):null;
}
const hash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,'0')).join('');
const departments=['기획처','교육처','행정관리처','입학처','항공정비계열','스마트안전진단계열','항공관광계열','항공보안계열','국방경찰계열','군사교육단','기종교육원','무인항공교육원','비행교육원','평생교육원','온라인평생교육원','직업능력개발팀','시설관리부'];
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return json({error:'POST 요청만 가능합니다.'},405);
 if(req.headers.get('origin')&&req.headers.get('origin')!==origin)return json({error:'허용되지 않은 접속입니다.'},403);
 try{
 const raw=await req.text();if(raw.length>12000)return json({error:'입력 내용이 너무 깁니다.'},413);const p=JSON.parse(raw);
 if(p.action==='start')return json({accessed_at:new Date().toISOString()});
 const ip=await hash((req.headers.get('x-forwarded-for')||'unknown').split(',')[0].trim());
 if(p.action==='login'){
  if(!await db('rpc/stamp_rate','POST',{p_key:'login:'+ip,p_limit:10}))return json({error:'로그인 시도가 많습니다. 10분 후 다시 시도해 주세요.'},429);
  if(typeof p.password!=='string'||p.password.length>200||!await db('rpc/stamp_password_check','POST',{p_password:p.password}))return json({error:'비밀번호가 올바르지 않습니다.'},401);
  const token=crypto.randomUUID()+crypto.randomUUID();await db('stamp_sessions?expires_at=lt.'+encodeURIComponent(new Date().toISOString()),'DELETE');
  await db('stamp_sessions','POST',{token_hash:await hash(token)});return json({token});
 }
 if(p.action==='register'){
  if(!await db('rpc/stamp_rate','POST',{p_key:'register:'+ip,p_limit:60}))return json({error:'요청이 많습니다. 잠시 후 다시 시도해 주세요.'},429);
  const limits:Record<string,number>={user_name:50,department:50,stamp:20,usage:10,destination:100,document:150,purpose:500};const record:Record<string,unknown>={};
  for(const [k,max]of Object.entries(limits)){if(typeof p[k]!=='string'||!p[k].trim()||p[k].trim().length>max)return json({error:'필수 항목과 입력 길이를 확인해 주세요.'},400);record[k]=p[k].trim();}
  if(!departments.includes(String(record.department))||!['학교 직인','법인 인감'].includes(String(record.stamp))||!['내부','대외'].includes(String(record.usage)))return json({error:'선택 항목을 확인해 주세요.'},400);
  if(!Number.isInteger(p.quantity)||p.quantity<1||p.quantity>999||!/^([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.test(p.request_id))return json({error:'수량 또는 요청 번호가 올바르지 않습니다.'},400);
  for(const [k,max]of Object.entries({document_number:100,memo:500})){if(p[k]!==undefined&&(typeof p[k]!=='string'||p[k].length>max))return json({error:'추가 정보 입력 길이를 확인해 주세요.'},400);record[k]=(p[k]||'').trim();}
  const access=Date.parse(p.accessed_at);if(!Number.isFinite(access)||access>Date.now()+60000||access<Date.now()-86400000)return json({error:'접속 시간이 만료되었습니다. 화면을 새로고침해 주세요.'},400);
  Object.assign(record,{quantity:p.quantity,accessed_at:new Date(access).toISOString(),request_id:p.request_id});
  const saved=await db('stamp_records?on_conflict=request_id&select=id,created_at','POST',record,'resolution=ignore-duplicates,return=representation');
  if(!saved.length){const old=await db('stamp_records?request_id=eq.'+encodeURIComponent(p.request_id)+'&select=id,created_at');return json(old[0]);}return json(saved[0]);
 }
 const token=req.headers.get('x-stamp-session')||'';if(token.length<60||token.length>100)return json({error:'관리자 로그인이 필요합니다.'},401);
 const tokenHash=await hash(token);const sessions=await db('stamp_sessions?token_hash=eq.'+tokenHash+'&expires_at=gt.'+encodeURIComponent(new Date().toISOString())+'&select=token_hash');
 if(!sessions.length)return json({error:'로그인이 만료되었습니다. 다시 로그인해 주세요.'},401);
 if(p.action==='logout'){await db('stamp_sessions?token_hash=eq.'+tokenHash,'DELETE');return json({ok:true});}
 if(p.action==='list'){
  const offset=Math.max(0,Math.floor(Number(p.offset)||0));return json(await db('stamp_records?select=*&order=id.desc&limit=500&offset='+offset));
 }
 if(p.action==='cancel'){
  if(!Number.isSafeInteger(p.id)||p.id<1||typeof p.reason!=='string'||!p.reason.trim()||p.reason.length>300)return json({error:'취소 사유를 입력해 주세요.'},400);
  const ok=await db('rpc/stamp_cancel','POST',{p_id:p.id,p_reason:p.reason});return ok?json({ok:true}):json({error:'이미 취소되었거나 없는 내역입니다.'},409);
 }
 if(p.action==='audit')return json(await db('stamp_audit?select=*&record_id=eq.'+encodeURIComponent(String(Number(p.id)))+'&order=id.desc'));
 return json({error:'알 수 없는 요청입니다.'},400);
 }catch(e){return json({error:e instanceof SyntaxError?'요청 형식이 올바르지 않습니다.':e instanceof Error?e.message:'처리하지 못했습니다.'},400);}
});
