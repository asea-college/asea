const {test,expect}=require('@playwright/test');

test('color pair save is inside both color menus and preserves the selected text',async({page})=>{
  await page.goto('/report-transfer/');await expect(page.locator('#editorOutputScope')).toBeAttached();
  await expect(page.locator('.shell-ribbon .pair-save')).toHaveCount(0);
  await page.locator('#source').fill('선택 색상 저장');await page.locator('#convert').click();
  for(const name of ['글자색','배경색']) {
    await page.locator('#editor .doc-text').first().evaluate(n=>{
      const r=document.createRange();r.selectNodeContents(n);const s=getSelection();s.removeAllRanges();s.addRange(r);
    });
    await page.getByRole('button',{name,exact:true}).click();
    await expect(page.locator('.inline-color-popover')).toBeVisible();
    await page.getByRole('button',{name:'색상 조합 저장',exact:true}).click();
    await expect(page.locator('.inline-color-popover')).toHaveCount(0);
  }
  const state=await page.evaluate(()=>{let value;document.dispatchEvent(new CustomEvent('editor-document-request',{detail:s=>value=s}));return value;});
  expect(state.colorPairs).toHaveLength(1);expect(state.blocks[0].text).toBe('선택 색상 저장');
});

for(const width of [360,390,640])test('compact live source and result at '+width+'px',async({page})=>{
  await page.setViewportSize({width,height:844});await page.goto('/report-transfer/');
  await expect(page.locator('.mobile-editor-nav')).toBeVisible();
  await page.locator('#source').fill('모바일 본문\n\n**강조 안내**');
  await expect(page.locator('#mobile-result-view')).toContainText('강조 안내');
  await expect(page.locator('#source')).toBeVisible();await expect(page.locator('#mobile-result-view')).toBeVisible();
  const source=await page.locator('.shell-source').boundingBox(),result=await page.locator('#mobile-result-view').boundingBox();
  expect(source.height).toBeLessThanOrEqual(120);expect(result.height).toBeGreaterThan(source.height*2);
  expect(result.y).toBeGreaterThan(source.y);expect(result.y+result.height).toBeLessThanOrEqual(844);
  expect(await page.locator('.mobile-editor-nav button').evaluateAll(ns=>ns.every(n=>!n.textContent.trim()&&n.getBoundingClientRect().height>=44))).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.locator('#source').fill('두 번째 원본');await expect(page.locator('#mobile-result-view')).toContainText('두 번째 원본');
  await expect(page.locator('#mobile-result-view')).not.toContainText('강조 안내');
  await page.screenshot({path:'test-results/report-transfer-live-'+width+'.png',fullPage:true});
  await page.getByRole('button',{name:'결과 표시 또는 숨기기',exact:true}).click();await expect(page.locator('#mobile-result-view')).toBeHidden();
  await page.getByRole('button',{name:'결과 표시 또는 숨기기',exact:true}).click();await expect(page.locator('#mobile-result-view')).toBeVisible();
  await page.getByRole('button',{name:'결과 화면 크게 보기',exact:true}).click();await expect(page.locator('#source')).toBeHidden();
  expect((await page.locator('#mobile-result-view').boundingBox()).height).toBeGreaterThan(result.height);
  await page.getByRole('button',{name:'결과 화면 크게 보기',exact:true}).click();await expect(page.locator('#source')).toBeVisible();
  await page.getByRole('button',{name:'편집 메뉴',exact:true}).click();await page.getByRole('button',{name:'본문 속성',exact:true}).click();
  await expect(page.locator('.shell-properties')).toBeVisible();await page.getByRole('button',{name:'본문 속성 닫기',exact:true}).click();
});

test('tablet layout keeps the full editor inside the viewport',async({page})=>{
  await page.setViewportSize({width:820,height:1180});await page.goto('/report-transfer/');
  await expect(page.locator('#editorOutputScope')).toBeAttached();
  await expect(page.locator('.mobile-editor-nav')).toBeHidden();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('install manifest and fallback installation guide are available',async({page,request})=>{
  const manifest=await(await request.get('/report-transfer/manifest.webmanifest')).json();
  expect(manifest.display).toBe('standalone');expect(manifest.scope).toBe('./');
  for(const size of [192,512]){
    const icon=manifest.icons.find(i=>i.sizes===size+'x'+size);expect(icon).toBeTruthy();
    expect((await request.get('/report-transfer/'+icon.src)).ok()).toBe(true);
  }
  await page.goto('/report-transfer/');
  await page.evaluate(()=>Object.defineProperty(navigator,'install',{value:undefined,configurable:true}));
  await page.getByRole('button',{name:'Report Transfer 앱 설치',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('홈 화면에');
  await page.getByRole('dialog').getByRole('button',{name:'닫기',exact:true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('iPhone installation uses the share-menu instructions',async({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:844},userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'});
  const page=await context.newPage();try{
    await page.goto('http://127.0.0.1:48731/report-transfer/');
    await page.evaluate(()=>Object.defineProperty(navigator,'install',{value:undefined,configurable:true}));
    await page.getByRole('button',{name:'Report Transfer 앱 설치',exact:true}).click();
    await expect(page.getByRole('dialog')).toContainText('Safari');await expect(page.getByRole('dialog')).toContainText('공유 버튼');
  }finally{await context.close();}
});

test('Chromium install button invokes the provided installation prompt',async({page})=>{
  await page.goto('/report-transfer/');
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'install',{value:undefined,configurable:true});
    window.installPromptCalls=0;
    const event=new Event('beforeinstallprompt',{cancelable:true});
    event.prompt=async()=>{window.installPromptCalls++;};event.userChoice=Promise.resolve({outcome:'dismissed'});
    dispatchEvent(event);
  });
  await page.getByRole('button',{name:'Report Transfer 앱 설치',exact:true}).click();
  expect(await page.evaluate(()=>window.installPromptCalls)).toBe(1);
  await page.evaluate(()=>dispatchEvent(new Event('appinstalled')));
  await expect(page.getByRole('button',{name:'Report Transfer 앱 설치',exact:true})).toBeHidden();
});

test('touch dragging the table edge changes its width in mobile preview',async({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const page=await context.newPage();try{
    await page.goto('http://127.0.0.1:48731/report-transfer/');await expect(page.locator('.mobile-editor-nav')).toBeVisible();
    await page.evaluate(()=>document.dispatchEvent(new CustomEvent('editor-insert-blocks',{detail:{blocks:[{id:'touch-table',kind:'table',rows:[['항목','내용'],['값','자료']],tableOptions:{width:620}}]}})));
    await page.getByRole('button',{name:'결과 직접 편집',exact:true}).tap();
    const table=page.locator('#editor table').first();const before=await table.evaluate(t=>parseFloat(t.style.width));
    const scale=await table.evaluate(t=>t.getBoundingClientRect().width/t.offsetWidth);
    const box=await page.locator('#editor .table-width-grip').first().boundingBox();
    const cdp=await context.newCDPSession(page),x=box.x+box.width/2,y=box.y+box.height/2;
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-50,y}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const after=await table.evaluate(t=>parseFloat(t.style.width));
    expect(after).toBeLessThan(before);expect(Math.abs((before-after)-50/scale)).toBeLessThan(3);
  }finally{await context.close();}
});

test('cached mobile app reopens offline with the saved draft',async({page,context})=>{
  await page.setViewportSize({width:390,height:844});await page.goto('/report-transfer/');
  await expect(page.locator('#editorOutputScope')).toBeAttached();
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await page.locator('#source').fill('오프라인 보존 문서');await expect(page.locator('#mobile-result-view')).toContainText('오프라인 보존 문서');
  await page.evaluate(async()=>{let state;document.dispatchEvent(new CustomEvent('editor-document-request',{detail:s=>state=s}));await fetch('draft',{method:'POST',body:JSON.stringify(state)});});
  await context.setOffline(true);await page.reload();
  await expect(page.locator('.mobile-editor-nav')).toBeVisible();
  await expect(page.locator('#source')).toHaveValue('오프라인 보존 문서');
  await expect(page.locator('#mobile-result-view')).toContainText('오프라인 보존 문서');
});

test('touch landscape layout remains in mobile panel mode',async({browser})=>{
  const context=await browser.newContext({viewport:{width:844,height:390},hasTouch:true,isMobile:true});
  try{const page=await context.newPage();await page.goto('http://127.0.0.1:48731/report-transfer/');
    await expect(page.locator('.mobile-editor-nav')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }finally{await context.close();}
});

test('mobile live preview waits for IME and preserves the source caret',async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.goto('/report-transfer/');
  await page.locator('#source').fill('이전 본문');await expect(page.locator('#mobile-result-view')).toContainText('이전 본문');
  await page.locator('#source').evaluate(n=>{n.focus();n.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));n.value='한글 조합 중';n.setSelectionRange(3,3);n.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));});
  await page.waitForTimeout(450);await expect(page.locator('#mobile-result-view')).toContainText('이전 본문');
  await page.locator('#source').evaluate(n=>n.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true})));
  await expect(page.locator('#mobile-result-view')).toContainText('한글 조합 중');
  expect(await page.locator('#source').evaluate(n=>({focused:document.activeElement===n,start:n.selectionStart,end:n.selectionEnd}))).toEqual({focused:true,start:3,end:3});
});

test('mobile copy flushes the current source and writes rich and plain clipboard data',async({page,context})=>{
  await context.grantPermissions(['clipboard-read','clipboard-write']);await page.setViewportSize({width:390,height:844});await page.goto('/report-transfer/');
  await page.locator('#source').fill('클립보드 안내\n\n**복사할 본문**');
  await page.getByRole('button',{name:'결과 클립보드 복사',exact:true}).click();
  await expect(page.locator('.mobile-preview-status')).toContainText('복사 완료');
  const value=await page.evaluate(async()=>{const [item]=await navigator.clipboard.read();return {types:item.types,text:await(await item.getType('text/plain')).text()};});
  expect(value.types).toContain('text/html');expect(value.text).toContain('복사할 본문');expect(value.text).not.toContain('**');
  await page.locator('#mobile-result-view').focus();
  await page.locator('#mobile-result-view p').first().evaluate(n=>{const r=document.createRange();r.selectNodeContents(n);const s=getSelection();s.removeAllRanges();s.addRange(r);});
  await page.keyboard.press('Control+C');expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe('클립보드 안내');
});
