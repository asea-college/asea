const {test,expect}=require('@playwright/test');
async function setup(page,zoom=1){
  await page.goto('/report-transfer/');await expect(page.locator('#editorOutputScope')).toBeAttached();
  await page.evaluate(z=>{
    document.dispatchEvent(new CustomEvent('editor-insert-blocks',{detail:{blocks:[
      {id:'align-a',kind:'table',rows:[['A','B','C'],['1','2','3']],tableOptions:{width:620,widths:[200,200,220]}},
      {id:'align-gap',kind:'paragraph',text:'다른 표에 맞추기'},
      {id:'align-b',kind:'table',rows:[['D','E','F'],['4','5','6']],tableOptions:{width:560,widths:[160,180,220]}}
    ]}}));document.querySelector('#editor').style.zoom=String(z);
  },zoom);
}
const widths=table=>table.locator('col').evaluateAll(cols=>cols.map(c=>parseFloat(c.style.width)));
async function dragStart(page,grip){const r=await grip.boundingBox();const x=r.x+r.width/2,y=r.y+r.height/2;await page.mouse.move(x,y);await page.mouse.down();return{x,y};}
test('outer edge snaps to another table and guides never enter export',async({page})=>{
  await setup(page);const a=page.locator('#editor .table-block table').nth(0),b=page.locator('#editor .table-block table').nth(1);
  const aa=await a.boundingBox(),bb=await b.boundingBox();const start=await dragStart(page,b.locator('.table-width-grip').first());
  await page.mouse.move(start.x+(aa.x+aa.width-bb.x-bb.width)-3,start.y);
  console.log(await page.locator('#editor .table-block table').evaluateAll(ts=>ts.map(t=>({w:t.getBoundingClientRect().width,x:t.getBoundingClientRect().x}))),await page.locator('.table-alignment-guide').evaluateAll(gs=>gs.map(g=>g.outerHTML)));await expect(page.locator('.table-alignment-guide.is-snapped')).toBeVisible();
  expect(await page.locator('#editor .table-alignment-guide').count()).toBe(0);
  await page.mouse.up();await expect(page.locator('.table-alignment-guide')).toHaveCount(0);
  const after=await b.boundingBox();expect(Math.abs(after.x+after.width-aa.x-aa.width)).toBeLessThan(1.6);
  await page.locator('#undo').click();expect(Math.abs(await b.evaluate(t=>parseFloat(t.style.width))-560)).toBeLessThan(1);
});
test('Ctrl outer drag adjusts only the final column',async({page})=>{
  await setup(page);const b=page.locator('#editor .table-block table').nth(1),before=await widths(b);
  await page.keyboard.down('Control');const start=await dragStart(page,b.locator('.table-width-grip').first());await page.mouse.move(start.x-42,start.y);await page.mouse.up();await page.keyboard.up('Control');
  const after=await widths(b);expect(Math.abs(after[0]-before[0])).toBeLessThan(1);expect(Math.abs(after[1]-before[1])).toBeLessThan(1);expect(after[2]).toBeLessThan(before[2]-35);
});
test('internal boundaries snap correctly at reduced zoom',async({page})=>{
  await setup(page,.75);const b=page.locator('#editor .table-block table').nth(1);const start=await dragStart(page,b.locator('.column-grip:not(.table-width-grip)').first());
  await page.mouse.move(start.x+28,start.y);console.log(await page.locator('#editor .table-block table').evaluateAll(ts=>ts.map(t=>({w:t.getBoundingClientRect().width,x:t.getBoundingClientRect().x}))),await page.locator('.table-alignment-guide').evaluateAll(gs=>gs.map(g=>g.outerHTML)));await expect(page.locator('.table-alignment-guide.is-snapped')).toBeVisible();await page.mouse.up();
  const after=await widths(b);expect(Math.abs(after[0]-200)).toBeLessThan(2);expect(Math.abs(after[0]+after[1]+after[2]-560)).toBeLessThan(2);
});
test('free movement shows a guide and losing focus clears it',async({page})=>{
  await setup(page);const b=page.locator('#editor .table-block table').nth(1);const start=await dragStart(page,b.locator('.table-width-grip').first());await page.mouse.move(start.x-25,start.y);
  await expect(page.locator('.table-alignment-guide')).toBeVisible();await expect(page.locator('.table-alignment-guide')).not.toHaveClass(/is-snapped/);
  await page.evaluate(()=>dispatchEvent(new Event('blur')));await expect(page.locator('.table-alignment-guide')).toHaveCount(0);await page.mouse.up();
});
