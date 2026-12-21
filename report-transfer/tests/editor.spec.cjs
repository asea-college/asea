const {test,expect}=require('@playwright/test');

test('all current F2+T output targets and shared editing are available',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/report-transfer/');
  await expect(page.locator('#editorOutputScope')).toBeAttached();
  const choices=await page.locator('select[aria-label="출력 형태"] option').allTextContents();
  expect(choices).toEqual(['기안문 형식','학사정보 형식','DOCX','HWP','HWPX','한컴독스','PDF']);
  await page.locator('#source').fill('안녕하세요.\n\n**중요한 안내**\n\n**1. 개요**\n- 항목 A\n- 항목 B\n\n**2. 요청**');
  await page.locator('#convert').click();
  expect(await page.locator('#editor .doc-text').evaluateAll(nodes=>nodes.filter(n=>!n.textContent).length)).toBe(3);
  expect(await page.locator('#editor').textContent()).not.toContain('**');
  await page.locator('#convert').click();
  expect(await page.locator('#editor .doc-text').evaluateAll(nodes=>nodes.filter(n=>!n.textContent).length)).toBe(3);
  await page.screenshot({path:'test-results/report-transfer-desktop.png',fullPage:true});
  expect(errors).toEqual([]);
});

test('table edge resize, proportions and undo',async({page})=>{
  await page.goto('/report-transfer/');await expect(page.locator('#editorOutputScope')).toBeAttached();
  await page.evaluate(()=>document.dispatchEvent(new CustomEvent('editor-insert-blocks',{detail:{blocks:[{id:'fixture',kind:'table',rows:[['항목','내용'],['자료','본문']],tableOptions:{width:620,widths:[240,380]}}]}})));
  const initial=await page.locator('#editor table').first().evaluate(t=>parseFloat(t.style.width));
  const grip=page.locator('#editor .table-width-grip').first(),box=await grip.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x-80,box.y+box.height/2);await page.mouse.up();
  expect(await page.locator('#editor table').first().evaluate(t=>parseFloat(t.style.width))).toBeLessThan(initial);
  expect(await page.locator('#editor table').first().evaluate(t=>getComputedStyle(t).marginLeft)).toBe('0px');
  await page.locator('#undo').click();
  expect(await page.locator('#editor table').first().evaluate(t=>parseFloat(t.style.width))).toBe(initial);
});

test('browser document library and immutable version recovery',async({page})=>{
  await page.goto('/report-transfer/');await expect(page.locator('#editorOutputScope')).toBeAttached();
  const result=await page.evaluate(async()=>{
    const post=async(url,v)=>{const r=await fetch(url,{method:'POST',body:JSON.stringify(v)});const data=await r.json();if(!r.ok)throw Error(data.error);return data;};
    const state={blocks:[{id:'p',kind:'paragraph',text:'저장 원본'}]};
    const first=await post('library',{title:'검증 문서',state,explicitSave:true});
    const second=await post('library',{id:first.id,title:'수정 문서',state:{blocks:[{id:'p',kind:'paragraph',text:'수정본'}]},explicitSave:true});
    const old=await(await fetch('document?id='+first.id+'&version='+first.version)).json();
    const current=await(await fetch('document?id='+second.id)).json();
    return {old:old.state.blocks[0].text,current:current.state.blocks[0].text,versions:current.versions.length};
  });
  expect(result).toEqual({old:'저장 원본',current:'수정본',versions:1});
});

for(const fixture of ['academic-copy','bold-markers','hanging-indent'])test('existing '+fixture+' regression',async({page})=>{
  await page.goto('/report-transfer/tests/'+fixture+'.html');
  await expect(page.locator('#results li').first()).toBeVisible();
  await page.waitForTimeout(250);
  const failed=await page.locator('#results li').allTextContents();
  expect(failed.filter(t=>t.startsWith('FAIL'))).toEqual([]);
});

test('same Python engine round-trips DOCX, HWPX and HWP inside the browser',async({page})=>{
  test.setTimeout(300000);
  await page.goto('/report-transfer/');await expect(page.locator('#editorOutputScope')).toBeAttached();
  const results=await page.evaluate(async()=>{
    const state={blocks:[{id:'p',kind:'paragraph',literal:true,level:null,text:'한글 변환 검증',style:{fontFamily:'Pretendard',fontSize:10},marks:[],links:[]},
      {id:'t',kind:'table',rows:[['항목','금액'],['잔금','600만원']],tableOptions:{width:500,widths:[200,300]}}],settings:{width:620},baseStyle:{fontSize:10,lineHeight:1.5,paragraphGap:0},documentOptions:{}};
    const out=[];
    for(const target of ['docx','hwpx','hwp']){
      const exported=await EditorRuntime.formats('export',{state,target,title:'검증 문서',includeModel:true});
      const imported=await EditorRuntime.formats('import',{name:exported.name,data:exported.data});
      out.push({target,verified:exported.verified,text:imported.blocks.map(b=>b.kind==='table'?b.rows.flat().join(''):b.text).join('')});
    }
    return out;
  });
  expect(results).toHaveLength(3);
  for(const result of results){expect(result.verified).toBe(true);expect(result.text).toContain('한글 변환 검증');expect(result.text).toContain('600만원');}
});

test('visible conversion workflow downloads an HWPX and copies for Hancom Docs',async({page,context})=>{
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  await page.goto('/report-transfer/');await expect(page.locator('#editorOutputScope')).toBeAttached();
  await page.locator('#source').fill('한컴독스 안내\n\n**잔금 600만원**');await page.locator('#convert').click();
  await page.getByRole('tab',{name:'가져오기·변환',exact:true}).click();
  await page.locator('select[aria-label="출력 형태"]').selectOption('hwpx',{force:true});
  await page.locator('select[aria-label="출력 방법"]').selectOption('file',{force:true});
  const downloadPromise=page.waitForEvent('download',{timeout:120000});
  await page.getByRole('button',{name:'변환 · 저장',exact:true}).click();
  const download=await downloadPromise;expect(download.suggestedFilename()).toMatch(/\.hwpx$/);
  const bytes=require('node:fs').readFileSync(await download.path());expect(bytes.subarray(0,2).toString()).toBe('PK');
  await page.locator('select[aria-label="출력 형태"]').selectOption('hancom-web',{force:true});
  await page.getByRole('button',{name:'변환 · 복사',exact:true}).click();
  await expect(page.locator('.conversion-status')).toContainText('복사 완료');
  const clipboard=await page.evaluate(async()=>{
    const items=await navigator.clipboard.read();return {types:items[0].types,text:await(await items[0].getType('text/plain')).text()};
  });
  expect(clipboard.types).toContain('text/html');expect(clipboard.text).toContain('잔금 600만원');expect(clipboard.text).not.toContain('**');
  await page.screenshot({path:'test-results/report-transfer-conversion.png',fullPage:true});
});

test('two-page preview keeps one live document and presentation ink persists',async({page})=>{
  await page.goto('/report-transfer/');await expect(page.locator('#editorOutputScope')).toBeAttached();
  await page.locator('#source').fill('발표와 필기 검증\n\n본문 안내');await page.locator('#convert').click();
  const before=await page.evaluate(()=>{let s;document.dispatchEvent(new CustomEvent('editor-document-request',{detail:v=>s=v}));return JSON.stringify(s.blocks);});
  await page.evaluate(()=>EditorWorkspace.setSpread('spread-fit'));
  await expect(page.locator('.workspace-grid')).toBeVisible();
  expect(await page.locator('#editor').count()).toBe(1);
  expect(await page.evaluate(()=>{let s;document.dispatchEvent(new CustomEvent('editor-document-request',{detail:v=>s=v}));return JSON.stringify(s.blocks);})).toBe(before);
  await page.evaluate(()=>EditorWorkspace.setSpread('single'));
  await page.getByRole('tab',{name:'보기·발표',exact:true}).click();
  await page.getByRole('button',{name:'전체화면 F5',exact:true}).click();
  await expect(page.locator('.presentation-overlay')).toBeVisible();
  await page.locator('.presentation-tools').getByRole('button',{name:'펜',exact:true}).click();
  const viewport=await page.locator('.presentation-viewport').boundingBox();
  await page.mouse.move(viewport.x+viewport.width*.4,viewport.y+viewport.height*.4);await page.mouse.down();
  await page.mouse.move(viewport.x+viewport.width*.6,viewport.y+viewport.height*.55,{steps:8});await page.mouse.up();
  await page.evaluate(()=>EditorWorkspace.flush());
  expect(await page.evaluate(()=>EditorWorkspace.ink().strokes.length)).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'저장하지 않고 종료',exact:true}).click();
  await expect(page.locator('.presentation-overlay')).toHaveCount(0);
  const saved=await page.evaluate(async()=>await(await fetch('presentation-state?doc=document:shared-draft')).json());
  expect(saved.strokes.length).toBeGreaterThan(0);
});
