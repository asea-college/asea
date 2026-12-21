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

for(const width of [360,390,640])test('responsive source and preview at '+width+'px',async({page})=>{
  await page.setViewportSize({width,height:844});
  await page.goto('/report-transfer/');
  await expect(page.locator('.mobile-editor-nav')).toBeVisible();
  await expect(page.locator('#source')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.locator('#source').fill('모바일 본문\n\n**강조 안내**');await page.locator('#convert').click();
  await expect(page.locator('body')).toHaveAttribute('data-mobile-panel','editor');
  await expect(page.locator('#editor')).toBeVisible();
  const initial=await page.evaluate(()=>EditorWorkspace.mode().zoom);
  await page.getByRole('button',{name:'문서 확대',exact:true}).click();
  expect(await page.evaluate(()=>EditorWorkspace.mode().zoom)).toBeGreaterThan(initial);
  await page.screenshot({path:'test-results/report-transfer-preview-'+width+'.png',fullPage:true});
  await page.locator('.mobile-editor-nav').getByRole('button',{name:'속성',exact:true}).click();
  await expect(page.locator('.shell-properties')).toBeVisible();
  await page.getByRole('tab',{name:'가져오기·변환',exact:true}).click();
  await expect(page.locator('.document-conversionbar')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const targets=await page.locator('.mobile-editor-nav button').evaluateAll(ns=>ns.map(n=>n.getBoundingClientRect().height));
  expect(targets.every(h=>h>=44)).toBe(true);
  await page.screenshot({path:'test-results/report-transfer-mobile-'+width+'.png',fullPage:true});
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
    await page.locator('.mobile-editor-nav').getByRole('button',{name:'편집',exact:true}).tap();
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
  await page.locator('#source').fill('오프라인 보존 문서');await page.locator('#convert').click();
  await page.evaluate(async()=>{let state;document.dispatchEvent(new CustomEvent('editor-document-request',{detail:s=>state=s}));await fetch('draft',{method:'POST',body:JSON.stringify(state)});});
  await context.setOffline(true);await page.reload();
  await expect(page.locator('.mobile-editor-nav')).toBeVisible();
  await expect(page.locator('#source')).toHaveValue('오프라인 보존 문서');
  await page.locator('.mobile-editor-nav').getByRole('button',{name:'편집',exact:true}).click();
  await expect(page.locator('#editor')).toContainText('오프라인 보존 문서');
});

test('touch landscape layout remains in mobile panel mode',async({browser})=>{
  const context=await browser.newContext({viewport:{width:844,height:390},hasTouch:true,isMobile:true});
  try{const page=await context.newPage();await page.goto('http://127.0.0.1:48731/report-transfer/');
    await expect(page.locator('.mobile-editor-nav')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }finally{await context.close();}
});
