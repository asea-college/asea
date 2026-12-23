const $=id=>document.getElementById(id);
const API='https://zbpeyklwpotjyveipzxd.supabase.co/functions/v1/stamp-register';
const format=d=>new Date(d).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
let accessed=null,requestId=crypto.randomUUID(),busy=false;
async function api(payload){const r=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const data=await r.json();if(!r.ok)throw Error(data.error||'요청에 실패했습니다.');return data;}
async function start(){try{$('accessTime').textContent='접속 시간 확인 중…';accessed=(await api({action:'start'})).accessed_at;$('accessTime').textContent=format(accessed);$('status').textContent='';}catch(e){$('accessTime').textContent='연결 확인 필요';$('status').textContent='서버 연결을 확인하지 못했습니다. 인터넷 연결을 확인하고 새로고침해 주세요.';}}
start();
document.querySelectorAll('[name=usage]').forEach(el=>el.addEventListener('change',()=>{const internal=el.value==='내부';$('destLabel').textContent=internal?'사용 부서':'제출처';$('destination').placeholder=internal?'예: 교육처, 행정관리처':'예: ○○구청, ○○대학교';}));
$('minus').onclick=()=>{$('quantity').value=Math.max(1,(Number($('quantity').value)||1)-1)};
$('plus').onclick=()=>{$('quantity').value=Math.min(999,(Number($('quantity').value)||0)+1)};
$('form').addEventListener('submit',async event=>{
 event.preventDefault();if(busy)return;
 for(const el of [$('userName'),$('destination'),$('document'),$('purpose')]){if(!el.value.trim()){el.setCustomValidity('내용을 입력해 주세요.');el.reportValidity();el.addEventListener('input',()=>el.setCustomValidity(''),{once:true});return;}}
 busy=true;const button=event.target.querySelector('[type=submit]');button.disabled=true;button.textContent='등록 중…';$('status').textContent='';
 try{
 if(!accessed)await start();if(!accessed)throw Error('서버에 연결할 수 없습니다. 새로고침 후 다시 시도해 주세요.');
 const data=new FormData(event.target);const payload={action:'register',request_id:requestId,accessed_at:accessed,user_name:data.get('userName').trim(),department:data.get('department'),stamp:data.get('stamp'),usage:data.get('usage'),destination:data.get('destination').trim(),document:data.get('document').trim(),purpose:data.get('purpose').trim(),quantity:Number(data.get('quantity')),document_number:$('docNumber').value.trim(),memo:$('memo').value.trim()};
 const saved=await api(payload);const rows=[['대장번호',String(saved.id).padStart(6,'0')],['사용자명',payload.user_name],['소속',payload.department],['QR 접속일시',format(accessed)],['등록일시',format(saved.created_at)],['사용 인장',payload.stamp],['사용용도',payload.usage],[$('destLabel').textContent,payload.destination],['문서명',payload.document],['사용목적',payload.purpose],['날인 수량',payload.quantity+'회']];
 if(payload.document_number)rows.push(['관련 문서번호',payload.document_number]);if(payload.memo)rows.push(['비고',payload.memo]);
 $('receipt').replaceChildren(...rows.map(([label,value])=>{const row=document.createElement('div'),key=document.createElement('span'),val=document.createElement('strong');key.textContent=label;val.textContent=value;row.append(key,val);return row}));
 $('form').classList.add('hidden');$('success').classList.remove('hidden');$('successTitle').focus();window.scrollTo({top:0,behavior:'smooth'});
 }catch(e){$('status').textContent=e.message+' 입력 내용은 유지됩니다. 다시 등록 버튼을 눌러 주세요.';}finally{busy=false;button.disabled=false;button.textContent='사용 내역 등록 →';}
});
$('again').onclick=()=>{$('form').reset();requestId=crypto.randomUUID();$('destLabel').textContent='제출처';$('destination').placeholder='예: ○○구청, ○○대학교';$('success').classList.add('hidden');$('form').classList.remove('hidden');start();$('userName').focus();window.scrollTo({top:0,behavior:'smooth'});};
