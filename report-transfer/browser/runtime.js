/* Browser transport for the unmodified F2+T editor. Documents stay on this device. */
(() => {
  'use strict';
  const nativeFetch = window.fetch.bind(window);
  const root = new URL('../', document.currentScript.src);
  const reply = (value, status=200) => new Response(JSON.stringify(value), {
    status, headers: {'Content-Type':'application/json; charset=utf-8'}
  });
  const uuid = () => crypto.randomUUID().replaceAll('-', '');
  const db = new Promise((resolve, reject) => {
    const request = indexedDB.open('asea-report-transfer', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('records');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  async function records(mode, run) {
    const database = await db;
    return new Promise((resolve, reject) => {
      const tx = database.transaction('records', mode);
      const request = run(tx.objectStore('records'));
      tx.oncomplete = () => resolve(request?.result);
      tx.onerror = tx.onabort = () => reject(tx.error || Error('브라우저 저장 공간을 확인해 주세요.'));
    });
  }
  const get = key => records('readonly', s => s.get(key));
  const put = (key, value) => records('readwrite', s => s.put(value, key));
  const all = () => records('readonly', s => s.getAll());
  let queue = Promise.resolve();
  function serial(run) {
    const task = queue.then(run, run);
    queue = task.catch(() => {});
    return task;
  }
  function validate(state) {
    if (!state || !Array.isArray(state.blocks) || state.blocks.length > 2000)
      throw Error('문서 형식이 올바르지 않습니다.');
    for (const b of state.blocks) {
      if (!['paragraph','heading','item','table','image'].includes(b.kind)) throw Error('문단 형식 오류');
      if (b.kind === 'table' && (!Array.isArray(b.rows) || !b.rows.length || b.rows.length > 1000 || b.rows.some(r => !Array.isArray(r) || !r.length || r.length > 40 || r.some(c => typeof c !== 'string'))))
        throw Error('표 형식 오류');
      if (!['image','table'].includes(b.kind) && typeof b.text !== 'string') throw Error('본문 형식 오류');
    }
    return state;
  }
  async function storeDocument(data, draft) {
    const state = validate(draft ? data : data.state);
    if (!draft && (!data.explicitSave || !String(data.title || '').trim())) throw Error('문서 제목과 명시적 저장이 필요합니다.');
    const id = draft ? '__draft__' : data.id || uuid();
    if (!draft && !/^[a-f0-9]{32}$/.test(id)) throw Error('문서 ID 오류');
    const old = await get('document:' + id);
    if (draft && old && JSON.stringify(old.state) === JSON.stringify(state)) return {ok:true,...old};
    const version = uuid(), updated = new Date().toISOString();
    const value = {recordType:'document',id,version,updated,title:draft?'':String(data.title).slice(0,100),
      kind:draft?'draft':data.kind==='template'?'template':'document',state,
      versions:old ? [{version:old.version,title:old.title,updated:old.updated},...(old.versions||[])].slice(0,20) : []};
    // One transaction keeps the current document and its historical revision together.
    const database = await db;
    await new Promise((resolve, reject) => {
      const tx = database.transaction('records','readwrite'), store=tx.objectStore('records');
      if (old) store.put(old,'version:'+id+':'+old.version);
      store.put(value,'document:'+id);
      tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error);
    });
    return {ok:true,id,version,updated,path:'이 브라우저의 문서함'};
  }
  async function readDocument(id, version) {
    let latest = await get('document:'+id);
    if (!latest && id==='__draft__') {
      const legacy=localStorage.getItem('asea-report-transfer-v1:draft');
      if(legacy){try{await storeDocument(JSON.parse(legacy),true);latest=await get('document:'+id);}catch{/* Keep the old backup untouched. */}}
    }
    if (!latest) return {state:null};
    return (!version || version===latest.version ? latest : await get('version:'+id+':'+version)) || {state:null};
  }
  const downloads = new Map();
  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob), a=document.createElement('a');
    a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  async function copy(data) {
    if (!data || typeof data.html!=='string' || typeof data.text!=='string') throw Error('복사할 본문이 없습니다.');
    if (navigator.clipboard?.write && window.ClipboardItem) {
      try {
        const formats={'text/html':new Blob([data.html],{type:'text/html'}), 'text/plain':new Blob([data.text],{type:'text/plain'})};
        if (data.image) formats['image/png']=await (await nativeFetch(data.image)).blob();
        await navigator.clipboard.write([new ClipboardItem(formats)]);return;
      } catch (error) { if (data.image) throw error; }
    }
    let done=false;
    const listener=e=>{if(!e.clipboardData)return;e.preventDefault();e.clipboardData.setData('text/html',data.html);e.clipboardData.setData('text/plain',data.text);done=true;};
    document.addEventListener('copy',listener,true);
    try {document.execCommand('copy');} finally {document.removeEventListener('copy',listener,true);}
    if(!done) throw Error('클립보드 권한을 허용한 뒤 다시 복사해 주세요.');
  }
  let worker, requestId=0;
  let mediaReady;
  const pending=new Map();
  function formats(command, data) {
    if (!worker) {
      worker=new Worker(new URL('browser/formats-worker.js',root));
      worker.onmessage=({data:m})=>{
        if(m.progress){document.dispatchEvent(new CustomEvent('editor-runtime-progress',{detail:m.progress}));return;}
        const task=pending.get(m.id);if(!task)return;pending.delete(m.id);
        m.error?task.reject(Error(m.error)):task.resolve(m.value);
      };
      worker.onerror=error=>{for(const task of pending.values())task.reject(Error(error.message||'파일 변환기를 시작하지 못했습니다.'));pending.clear();worker.terminate();worker=null;};
    }
    return new Promise((resolve,reject)=>{const id=++requestId;pending.set(id,{resolve,reject});worker.postMessage({id,command,data});});
  }
  async function exportFile(data) {
    validate(data.state);
    if(data.source?.id){const original=await get('source:'+data.source.id);if(original)await formats('import',original);}
    const value=await formats('export',data);
    const binary=Uint8Array.from(atob(value.data),c=>c.charCodeAt(0));
    downloads.set(value.id,{blob:new Blob([binary],{type:'application/octet-stream'}),name:value.name});
    delete value.data;
    return value;
  }
  async function printPDF(data) {
    // Browser print uses the same HTML and physical page dimensions as F2+T.
    const doc=new DOMParser().parseFromString(data.html,'text/html');
    doc.querySelectorAll('script,iframe,object,embed,base,link,meta').forEach(n=>n.remove());
    for(const el of doc.querySelectorAll('*'))for(const attr of [...el.attributes])
      if(/^on/i.test(attr.name)||/^(?:javascript|file):/i.test(attr.value))el.removeAttribute(attr.name);
    const page={width:210,height:297,top:20,right:20,bottom:15,left:20,...data.page};
    for(const v of Object.values(page))if(typeof v==='number'&&(!Number.isFinite(v)||v<0||v>2000))throw Error('용지 설정 오류');
    const frame=document.createElement('iframe');
    frame.setAttribute('aria-label','PDF 인쇄 미리보기');frame.style.cssText='position:fixed;width:1px;height:1px;left:-10000px';
    document.body.append(frame);
    frame.srcdoc='<!doctype html><meta charset="utf-8"><style>@font-face{font-family:Pretendard;src:url("'+new URL('Pretendard-Regular.ttf',root).href+'");font-weight:400}@page{size:'+page.width+'mm '+page.height+'mm;margin:'+page.top+'mm '+page.right+'mm '+page.bottom+'mm '+page.left+'mm}body{margin:0}table{border-collapse:collapse}tr{break-inside:avoid}</style>'+doc.body.innerHTML;
    await new Promise(resolve=>frame.onload=resolve);
    frame.contentDocument.title=String(data.title||'문서');
    await frame.contentDocument.fonts.ready;
    frame.contentWindow.focus();frame.contentWindow.print();
    setTimeout(()=>frame.remove(),120000);
    return {ok:true,handled:true,message:'인쇄 창에서 PDF로 저장을 선택해 주세요.'};
  }
  const routes=new Set(['ping','fonts','styles','row-styles','paper-presets','draft','library','document','copy','copy-image','import-file','export-file','export-pdf',
    'presentation-state','presentation-files','presentation-media','presentation-import','presentation-native','presentation-ink','presentation-preferences',
    'memo','memo-status','memo-settings','memo-notebook','memo-save']);
  async function route(name,url,data,method) {
    if(name==='ping')return {ok:true};
    if(name==='fonts')return {fonts:['Pretendard','맑은 고딕','굴림','돋움','바탕','휴먼명조']};
    if(name==='draft'||name==='library'||name==='document') {
      if(method==='POST')return serial(()=>storeDocument(data,name==='draft'));
      if(name==='library') {
        const query=(url.searchParams.get('q')||'').toLocaleLowerCase();
        return {items:(await all()).filter(v=>v.recordType==='document'&&v.kind!=='draft'&&(!query||JSON.stringify(v.state).toLocaleLowerCase().includes(query)||v.title.toLocaleLowerCase().includes(query)))
          .sort((a,b)=>b.updated.localeCompare(a.updated)).slice(0,500).map(({id,title,kind,updated,versions})=>({id,title,kind,updated,versions:versions.length})),path:'이 브라우저의 문서함'};
      }
      return readDocument(name==='draft'?'__draft__':url.searchParams.get('id'),url.searchParams.get('version'));
    }
    if(['styles','row-styles','paper-presets'].includes(name)) {
      if(method==='POST') {
        if(name==='paper-presets'){
          const saved=await get(name)||{presets:[]};
          saved.presets=saved.presets.filter(p=>p.name!==data.name);saved.presets.push({...data,updated:new Date().toISOString()});await put(name,saved);return {ok:true,...saved};
        }
        await put(name,data);return {ok:true};
      }
      const value=await get(name);if(value)return value;const legacy=localStorage.getItem('asea-report-transfer-v1:'+name);if(legacy){const old=JSON.parse(legacy);await put(name,old);return old;}return {[name==='styles'?'themes':name==='row-styles'?'templates':'presets']:[]};
    }
    if(name==='copy'||name==='copy-image'){await copy(data);return {ok:true,formats:['text/html','text/plain']};}
    if(name==='import-file'){const imported=await formats('import',data);await put('source:'+imported.source.id,data);return imported;}
    if(name==='export-file')return exportFile(data);
    if(name==='export-pdf')return printPDF(data);
    if(name.startsWith('presentation-'))return presentation(name,url,data,method);
    if(name.startsWith('memo'))return memo(name,url,data,method);
    throw Error('지원하지 않는 요청입니다.');
  }
  // Small, persistent browser equivalents of the native memo/ink stores.
  async function memo(name,url,data,method) {
    return serial(async()=>{
      const value=await get('memo')||{notebooks:[{id:'inbox',name:'기본 메모'}],settings:{active:'inbox',choose_each:false,collection:''},entries:[],edits:{},revision:'0'};
      const book=url.searchParams.get('notebook')||value.settings.active;
      if(method==='POST') {
        if(name==='memo-settings')Object.assign(value.settings,data);
        if(name==='memo-notebook'){const notebook={id:uuid(),name:String(data.name||'새 메모'),count:0};value.notebooks.push(notebook);value.settings.active=notebook.id;value.revision=uuid();await put('memo',value);return notebook;}
        if(name==='memo-save')value.edits[data.notebook||book]={state:data.state,id:uuid(),version:uuid()};
        value.revision=uuid();await put('memo',value);
      }
      if(name==='memo-status')return {revision:value.revision};
      return {...value,ok:true,notebook:value.notebooks.find(n=>n.id===book)||value.notebooks[0],edit:value.edits[book]||null};
    });
  }
  async function presentation(name,url,data,method) {
    if(name==='presentation-native')throw Error('PowerPoint 원본 애니메이션 재생은 설치형 F2+T에서 사용할 수 있습니다. 웹에서는 PDF 발표와 필기를 사용해 주세요.');
    if(name==='presentation-import'||name==='presentation-media'||name==='presentation-files'){await mediaReady;return window.ReportTransferMedia.request(name,url,data,method);}
    return serial(async()=>{
      const doc=url.searchParams.get('doc')||data?.doc||'document:shared-draft';
      const key='ink:'+doc,value=await get(key)||{events:[],position:{}};
      if(name==='presentation-preferences'){
        const prefs={...(await get('presentation-preferences')||{}),...data};await put('presentation-preferences',prefs);return {ok:true,settings:prefs};
      }
      if(name==='presentation-ink') {
        if(data.op==='position')value.position=data;
        else value.events.push({...data,eventId:uuid(),created:new Date().toISOString()});
        await put(key,value);return {ok:true};
      }
      const strokes=new Map();
      for(const event of value.events){
        if(event.op==='clear'){for(const [id,s] of strokes)if(event.page===undefined||s.page===event.page)strokes.delete(id);}
        else if(event.op==='delete')for(const id of event.ids||[event.id])strokes.delete(id);
        else if(event.stroke)strokes.set(event.stroke.id,event.stroke);
      }
      return {ok:true,hasEvents:!!value.events.length,strokes:[...strokes.values()],position:value.position,settings:await get('presentation-preferences')||{},revision:value.events.at(-1)?.eventId||'0'};
    });
  }
  window.fetch=async(input, options={})=>{
    const url=new URL(typeof input==='string'||input instanceof URL?input:input.url,location.href);
    const name=url.pathname.split('/').pop();
    if(url.origin!==root.origin||!url.pathname.startsWith(root.pathname)||!routes.has(name))return nativeFetch(input,options);
    try{
      const method=options.method||input.method||'GET';
      const body=options.body===undefined&&input instanceof Request?await input.clone().text():options.body;
      const data=body?JSON.parse(typeof body==='string'?body:await body.text()):null;
      return reply(await route(name,url,data,method.toUpperCase()));
    }catch(error){return reply({error:error.message},400);}
  };
  const beacon=navigator.sendBeacon?.bind(navigator);
  navigator.sendBeacon=(url,data)=>{
    if(new URL(url,location.href).pathname===new URL('draft',root).pathname){window.fetch(url,{method:'POST',body:data}).catch(()=>{});return true;}
    return beacon?beacon(url,data):false;
  };
  window.EditorRuntime={
    kind:'browser', root:root.href, nativeFetch, get, put, all,
    download(result){const value=downloads.get(result.id);if(!value)throw Error('출력 파일이 만료되었습니다. 다시 변환해 주세요.');downloadBlob(value.blob,value.name);},
    downloadBlob, formats,
  };
  const media=document.createElement('script');media.src=new URL('browser/media.js',root);
  mediaReady=new Promise((resolve,reject)=>{media.onload=resolve;media.onerror=()=>reject(Error('발표 기능을 불러오지 못했습니다.'));});
  document.head.append(media);
  if('serviceWorker' in navigator)navigator.serviceWorker.register(new URL('sw.js',root),{scope:root.pathname,updateViaCache:'none'}).then(registration=>{
    const offer=()=>{
      if(!registration.waiting||!navigator.serviceWorker.controller)return;
      const button=document.createElement('button');button.textContent='새 버전 적용';
      button.onclick=async()=>{
        if(window.EditorInput?.composing)return;
        let state;document.dispatchEvent(new CustomEvent('editor-document-request',{detail:s=>state=s}));
        try {if(state)await serial(()=>storeDocument(state,true));}catch(error){document.getElementById('status').textContent='저장 실패: '+error.message;return;}
        navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});
        registration.waiting.postMessage('activate-release');
      };
      document.querySelector('footer')?.append(button);
    };
    registration.addEventListener('updatefound',()=>registration.installing?.addEventListener('statechange',()=>{if(registration.waiting)offer();}));
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',offer);else offer();
    registration.update().catch(()=>{});
  }).catch(()=>{});
  document.addEventListener('DOMContentLoaded',()=>{
    document.title += ' · 웹';
    document.addEventListener('editor-runtime-progress',e=>{
      const status=document.querySelector('.conversion-status');if(status)status.textContent=e.detail;
    });
    const note=document.createElement('span');note.className='browser-storage-notice';
    note.textContent='문서·초안은 이 브라우저에 저장됩니다.';
    document.querySelector('footer')?.append(note);
    const loadFonts=document.createElement('button');loadFonts.textContent='내 PC 서체 불러오기';
    loadFonts.onclick=async()=>{try{
      if(!window.queryLocalFonts)throw Error('이 브라우저는 PC 서체 조회를 지원하지 않습니다. 서체 이름을 직접 입력해 주세요.');
      const fonts=await window.queryLocalFonts(),select=document.getElementById('fontFamily');for(const family of [...new Set(fonts.map(f=>f.family))])if(![...select.options].some(o=>o.value===family))select.append(new Option(family,family));
    }catch(error){document.getElementById('status').textContent=error.message;}};
    document.querySelector('.shell-context')?.append(loadFonts);
    const state=()=>{let value;document.dispatchEvent(new CustomEvent('editor-document-request',{detail:s=>value=s}));return validate(value);};
    const action=(label,run)=>{
      const button=document.createElement('button');button.textContent=label;
      button.onclick=async()=>{try{if(window.EditorInput?.composing)return;await run();}catch(error){document.getElementById('status').textContent=error.message;}};
      document.querySelector('.document-filebar')?.append(button);
    };
    action('백업 다운로드',()=>downloadBlob(new Blob([JSON.stringify(state(),null,2)],{type:'application/json'}),'Report-Transfer-backup.json'));
    const backup=document.createElement('input');backup.type='file';backup.accept='.json,application/json';backup.hidden=true;document.body.append(backup);
    action('백업 불러오기',()=>backup.click());
    backup.onchange=async()=>{try{
      const file=backup.files[0];backup.value='';if(!file)return;if(file.size>20000000)throw Error('백업 파일은 20MB까지 불러올 수 있습니다.');
      const value=validate(JSON.parse(await file.text()));
      if(state().blocks.length&&!confirm('현재 내용을 임시저장한 뒤 백업으로 바꾸시겠습니까?'))return;
      await serial(()=>storeDocument(state(),true));
      document.dispatchEvent(new CustomEvent('editor-document-load',{detail:{...value,documentId:null,documentKind:'document'}}));
    }catch(error){document.getElementById('status').textContent=error.message;}};
    action('RTF 다운로드',()=>{const value=state(),payload=DocumentCodec.convert(value.blocks,{...value.settings,...value.baseStyle});downloadBlob(new Blob([payload.rtf],{type:'application/rtf'}),(value.title||'문서')+'.rtf');});
  });
})();
