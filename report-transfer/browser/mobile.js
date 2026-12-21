/* One live editor, with source/editor/properties panels on small screens. */
(() => {
  'use strict';
  const query=matchMedia('(max-width: 760px), (max-width: 1024px) and (pointer: coarse)'), body=document.body;
  const bar=document.createElement('nav');bar.className='mobile-editor-nav';bar.setAttribute('aria-label','모바일 편집 화면');
  const tabs=[];let panel='source',initialized=false;
  function show(value,fit=false) {
    panel=value;body.dataset.mobilePanel=value;
    for(const [name,button] of tabs)button.setAttribute('aria-pressed',String(name===value));
    if(query.matches)requestAnimationFrame(()=>{
      window.dispatchEvent(new Event('resize'));
      if(value==='editor'&&fit)window.EditorWorkspace?.setZoom('fit');
    });
  }
  for(const [name,label] of [['source','원본'],['editor','편집'],['properties','속성']]) {
    const button=document.createElement('button');button.type='button';button.textContent=label;
    button.onmousedown=e=>e.preventDefault();
    button.onclick=()=>show(name,name==='editor');bar.append(button);tabs.push([name,button]);
  }
  for(const [label,step] of [['축소',-.15],['확대',.15]]) {
    const button=document.createElement('button');button.type='button';button.textContent=label;
    button.setAttribute('aria-label','문서 '+label);button.onmousedown=e=>e.preventDefault();
    button.onclick=()=>{show('editor');const state=window.EditorWorkspace?.mode();if(state)window.EditorWorkspace.setZoom(state.zoom+step);};
    bar.append(button);
  }
  document.querySelector('.shell-main').before(bar);
  function update() {
    body.classList.toggle('browser-mobile',query.matches);
    if(query.matches&&!initialized){
      initialized=true;
      const collapse=document.querySelector('.chrome-collapse');
      if(collapse?.getAttribute('aria-expanded')==='true')collapse.click();
    }
    show(panel,panel==='editor');
    requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));
  }
  query.addEventListener('change',update);update();
  function preview() {
    if(!query.matches||window.EditorInput?.composing)return;
    requestAnimationFrame(()=>{if(document.querySelector('#editor .doc-block'))show('editor',true);});
  }
  document.getElementById('convert').addEventListener('click',preview);
  document.getElementById('source').addEventListener('paste',preview);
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
