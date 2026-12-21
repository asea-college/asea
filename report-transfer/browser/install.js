/* Progressive install prompt: Chromium prompt, iOS/Safari instructions otherwise. */
(() => {
  'use strict';
  let pending=null;
  const button=document.createElement('button');button.type='button';button.className='pwa-install-button';button.textContent='앱 설치';
  button.setAttribute('aria-label','Report Transfer 앱 설치');
  if(window.ReportTransferMobileIcon){const label=document.createElement('span');label.textContent='앱 설치';button.replaceChildren(window.ReportTransferMobileIcon('install'),label);button.title='앱 설치';}
  const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  function paint(){button.hidden=standalone();}
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();pending=event;paint();});
  window.addEventListener('appinstalled',()=>{pending=null;button.hidden=true;});
  matchMedia('(display-mode: standalone)').addEventListener('change',paint);
  function instructions() {
    document.querySelector('.pwa-install-dialog')?.remove();
    const dialog=document.createElement('dialog');dialog.className='pwa-install-dialog';dialog.setAttribute('aria-labelledby','pwa-install-heading');
    const heading=document.createElement('h2');heading.id='pwa-install-heading';heading.textContent='홈 화면에 앱 추가';
    const text=document.createElement('p');
    const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
    text.textContent=apple?'Safari에서 이 페이지를 연 뒤 공유 버튼 → 홈 화면에 추가 → 추가를 선택하세요.':
      '브라우저 메뉴에서 앱 설치 또는 홈 화면에 추가를 선택하세요. 설치 항목이 없다면 Chrome·Edge·Safari에서 이 주소를 열어 주세요.';
    const offline=document.createElement('p');offline.textContent='설치 후에는 홈 화면에서 독립된 앱으로 열립니다. 편집 화면은 첫 접속 후 오프라인에서도 열 수 있으며, 파일 변환기는 처음 사용할 때 인터넷 연결이 필요합니다. 문서는 이 브라우저에 저장됩니다.';
    const close=document.createElement('button');close.type='button';close.textContent='닫기';close.onclick=()=>dialog.close();
    dialog.append(heading,text,offline,close);dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();
  }
  button.onclick=async()=>{
    if(typeof navigator.install==='function'){try{await navigator.install();}catch{instructions();}return;}
    if(!pending){instructions();return;}
    const event=pending;pending=null;
    try{await event.prompt();await event.userChoice;}catch{instructions();}
  };
  (document.querySelector('.shell-actions')||document.querySelector('header')).append(button);paint();
})();
