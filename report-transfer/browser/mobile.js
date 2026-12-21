/* Compact mobile authoring: small source, large readable live result. */
(() => {
  'use strict';
  const query=matchMedia('(max-width: 760px), (max-width: 1024px) and (pointer: coarse)'),body=document.body,source=document.getElementById('source');
  const paths={menu:'M3 6h18M3 12h18M3 18h18',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',expand:'M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5',edit:'m4 20 4-1L20 7l-3-3L5 16zM13 8l3 3',copy:'M9 8h11v13H9zM5 16H3V3h12v2',zoom:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14M15 15l6 6M7 10h6M10 7v6',format:'M5 4h14M12 4v16M8 20h8',table:'M3 3h18v18H3zM3 9h18M9 3v18',save:'M4 3h14l3 3v18H3V3zM7 3v6h10V3M7 21v-8h10v8',convert:'M4 7h15l-4-4M20 17H5l4 4',view:'M3 4h18v16H3zM9 4v16',settings:'M4 6h16M4 12h16M4 18h16M8 3v6M16 9v6M10 15v6',close:'m6 6 12 12M18 6 6 18',install:'M12 3v12M7 10l5 5 5-5M4 17v4h16v-4'};
  function icon(name){const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.classList.add('mobile-tool-icon');const p=document.createElementNS(s.namespaceURI,'path');p.setAttribute('d',paths[name]||paths.menu);s.append(p);return s;}
  window.ReportTransferMobileIcon=icon;
  const bar=document.createElement('nav');bar.className='mobile-editor-nav';bar.setAttribute('aria-label','모바일 편집 도구');
  const toast=document.createElement('div');toast.className='mobile-preview-status';toast.setAttribute('role','status');toast.setAttribute('aria-live','polite');let toastTimer;
  function message(text){toast.textContent=text;clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.textContent='',3500);}
  let hidden=false,expanded=false,editing=false,scale=1,timer,composing=false,dirty=false,ids=null,html='';
  const buttons={};
  function action(name,label,fn){const b=document.createElement('button');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.append(icon(name));b.onmousedown=e=>e.preventDefault();b.onclick=fn;bar.append(b);buttons[name]=b;return b;}
  function layout(){body.dataset.mobilePanel='split';body.dataset.mobilePreviewHidden=String(hidden);body.dataset.mobileExpanded=String(expanded);body.dataset.mobileEditing=String(editing);buttons.eye?.setAttribute('aria-pressed',String(!hidden));buttons.expand?.setAttribute('aria-pressed',String(expanded));buttons.edit?.setAttribute('aria-pressed',String(editing));requestAnimationFrame(()=>{window.dispatchEvent(new Event('resize'));if(editing&&!hidden)window.EditorWorkspace?.setZoom('fit');});}
  function openTools(){const open=!body.classList.contains('mobile-tools-open');body.classList.toggle('mobile-tools-open',open);buttons.menu.setAttribute('aria-expanded',String(open));if(open){const collapse=document.querySelector('.chrome-collapse');if(collapse?.getAttribute('aria-expanded')==='false')collapse.click();}}
  action('menu','편집 메뉴',openTools).setAttribute('aria-expanded','false');
  action('eye','결과 표시 또는 숨기기',()=>{hidden=!hidden;layout();});
  action('expand','결과 화면 크게 보기',()=>{expanded=!expanded;hidden=false;layout();});
  action('edit','결과 직접 편집',()=>{flush();editing=!editing;hidden=false;layout();if(!editing)renderResult();});
  action('copy','결과 클립보드 복사',async()=>{if(composing)return message('한글 입력을 마친 뒤 복사해 주세요.');flush();if(dirty)return message('원본 내용을 확인한 뒤 복사해 주세요.');const target=document.querySelector('select[aria-label="출력 형태"]'),delivery=document.querySelector('select[aria-label="출력 방법"]');if(target.value==='pdf')target.value='hancom-web';delivery.value='clipboard';delivery.dispatchEvent(new Event('change'));await window.EditorDocumentIO.execute();const status=document.querySelector('.conversion-status')?.textContent||'';message(status||'복사 완료');});
  action('zoom','결과 글자 확대',()=>{if(editing){const z=window.EditorWorkspace.mode().zoom;window.EditorWorkspace.setZoom(z<.9?1:'fit');}else{scale=scale>=1.5?1:scale+.25;result.style.setProperty('--mobile-text-scale',scale);buttons.zoom.setAttribute('aria-pressed',String(scale>1));}});
  document.querySelector('.shell-main').before(bar);bar.after(toast);
  const section=document.querySelector('.shell-main > section'),wrap=section.querySelector('.paper-wrap');
  const result=document.createElement('div');result.id='mobile-result-view';result.className='mobile-result-view';result.tabIndex=0;result.setAttribute('role','region');result.setAttribute('aria-label','변환 결과');section.prepend(result);
  function state(){let value;document.dispatchEvent(new CustomEvent('editor-document-request',{detail:s=>value=s}));return value;}
  let renderTimer;
  function renderResult(){if(!query.matches||composing)return;const s=state();if(!s)return;const scroll=result.scrollTop;result.replaceChildren();if(!s.blocks.length){const hint=document.createElement('p');hint.className='mobile-result-hint';hint.textContent='위에 원본을 붙여넣으면 결과가 바로 표시됩니다.';result.append(hint);return;}try{const payload=DocumentCodec.convert(s.blocks,{...s.settings,...s.baseStyle});const doc=new DOMParser().parseFromString(payload.html,'text/html');for(const el of doc.querySelectorAll('*')){if(el.style.fontSize)el.style.setProperty('--mobile-font-size',el.style.fontSize);el.removeAttribute('contenteditable');}for(const table of [...doc.querySelectorAll('table')]){const box=doc.createElement('div');box.className='mobile-table-scroll';table.before(box);box.append(table);}for(const a of doc.querySelectorAll('a')){a.target='_blank';a.rel='noopener noreferrer';}result.append(...doc.body.childNodes);result.scrollTop=scroll;}catch(e){message(e.message);}}
  document.addEventListener('editor-content-changed',()=>{cancelAnimationFrame(renderTimer);renderTimer=requestAnimationFrame(renderResult);});
  document.addEventListener('editor-document-load',()=>{ids=null;dirty=false;html='';});
  function flush(){clearTimeout(timer);if(!query.matches||composing||!dirty)return;const request={text:source.value,ids,html};document.dispatchEvent(new CustomEvent('editor-source-preview',{detail:request}));if(request.ok){ids=request.ids;dirty=false;renderResult();}else if(request.error)message(request.error);}
  function schedule(){if(!query.matches)return;dirty=true;clearTimeout(timer);if(!composing)timer=setTimeout(flush,300);}
  source.addEventListener('compositionstart',()=>{composing=true;clearTimeout(timer);});
  source.addEventListener('compositionend',()=>{composing=false;schedule();});
  source.addEventListener('input',()=>{html='';schedule();});
  source.addEventListener('paste',event=>{if(!query.matches)return;const clip=event.clipboardData;if(!clip)return;event.preventDefault();event.stopImmediatePropagation();const data=window.OfficeClipboard?.read(clip)||{text:clip.getData('text/plain'),html:clip.getData('text/html')};const whole=source.selectionStart===0&&source.selectionEnd===source.value.length;source.setRangeText(data.text||'',source.selectionStart,source.selectionEnd,'end');source.dispatchEvent(new Event('input',{bubbles:true}));html=whole?data.html:'';schedule();},true);
  document.getElementById('convert').addEventListener('click',()=>{clearTimeout(timer);dirty=false;ids=null;renderResult();});
  const names={format:['서식','format'],insert:['표·삽입','table'],file:['파일·저장','save'],convert:['가져오기·변환','convert'],view:['보기·발표','view']};
  for(const button of document.querySelectorAll('.compact-tool-tabs [aria-controls]')){const id=button.getAttribute('aria-controls').replace('chrome-',''),data=names[id];if(!data)continue;const label=document.createElement('span');label.className='mobile-tool-label';label.textContent=data[0];button.title=data[0];button.setAttribute('aria-label',data[0]);button.replaceChildren(icon(data[1]),label);}
  const settings=document.createElement('button');settings.type='button';settings.className='mobile-properties-button';settings.title='본문 속성';settings.setAttribute('aria-label','본문 속성');settings.append(icon('settings'));settings.onclick=()=>{body.dataset.mobileProperties='true';body.classList.remove('mobile-tools-open');buttons.menu.setAttribute('aria-expanded','false');};document.querySelector('.compact-tool-tabs').append(settings);
  const close=document.createElement('button');close.type='button';close.setAttribute('aria-label','본문 속성 닫기');close.append(icon('close'));close.className='mobile-properties-close';close.onclick=()=>body.dataset.mobileProperties='false';document.querySelector('.shell-properties').prepend(close);
  const placeholder=source.placeholder;
  function update(){body.classList.toggle('browser-mobile',query.matches);source.placeholder=query.matches?'원본을 붙여넣거나 입력하세요.':placeholder;layout();renderResult();}
  query.addEventListener('change',update);update();
  // Feed touch drags into the same resize handlers used by the desktop editor.
  let drag=null;
  const mouse=(type,event)=>new MouseEvent(type,{bubbles:true,cancelable:true,clientX:event.clientX,clientY:event.clientY,button:0,buttons:type==='mouseup'?0:1});
  document.addEventListener('pointerdown',event=>{
    if(!query.matches||event.pointerType!=='touch')return;
    const handle=event.target.closest('.column-grip,.image-grip');if(!handle)return;
    event.preventDefault();event.stopPropagation();drag={id:event.pointerId,handle};
    handle.setPointerCapture?.(event.pointerId);handle.dispatchEvent(mouse('mousedown',event));
  },true);
  document.addEventListener('pointermove',event=>{
    if(!drag||drag.id!==event.pointerId)return;
    event.preventDefault();event.stopPropagation();document.dispatchEvent(mouse('mousemove',event));
  },{capture:true,passive:false});
  for(const type of ['pointerup','pointercancel'])document.addEventListener(type,event=>{
    if(!drag||drag.id!==event.pointerId)return;
    event.preventDefault();event.stopPropagation();drag=null;document.dispatchEvent(mouse('mouseup',event));
  },true);
})();
