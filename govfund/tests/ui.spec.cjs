const { test, expect } = require("@playwright/test");
const mock = `
let session=null;
const member={id:'admin',role:'admin',active:true};
const db={users:[member],organization_profiles:[{id:'profile',data:{institution_name:'아세아항공직업전문학교'}}],qualifications:[],evidence_files:[],source_sites:[],source_urls:[],keyword_rules:[],notices:[],notice_versions:[],notice_attachments:[],eligibility_reviews:[],daily_runs:[],source_run_logs:[],daily_reports:[],report_items:[],action_history:[]};
class Q{constructor(t){this.t=t;this.filters=[];}select(){return this;}order(){return this;}range(){return this;}eq(k,v){this.filters.push([k,v]);return this;}upsert(v){this.write=v;return this;}insert(v){this.write=v;return this;}update(v){this.write=v;return this;}then(ok){let rows=db[this.t];if(this.write){let i=rows.findIndex(x=>x.id===this.write.id);const row={id:crypto.randomUUID(),created_at:new Date().toISOString(),...this.write};if(i<0)rows.push(row);else rows[i]=row;}return Promise.resolve({data:rows.filter(r=>this.filters.every(([k,v])=>r[k]===v)),error:null}).then(ok);}}
export function createClient(){return {from:t=>new Q(t.replace('gf_','')),auth:{getSession:async()=>({data:{session}}),signInWithPassword:async()=>{session={user:{id:'admin',email:'admin@example.test'}};return {data:{session}}},signOut:async()=>{session=null;return {data:{}}}},functions:{invoke:async()=>({data:{run_id:'remote-test-run',status:'queued'}})}};}
`;
test.beforeEach(async ({ page }) => {
  await page.route("https://cdn.jsdelivr.net/npm/@supabase/**", (r) =>
    r.fulfill({ contentType: "application/javascript", body: mock }),
  );
  await page.goto("/govfund/");
  await page.getByRole("button", {name:"관리자 로그인",exact:true}).click();
  await page.getByLabel("이메일").fill("admin@example.test");
  await page.getByLabel("비밀번호").fill("example-password");
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "날짜별 실행 스냅샷" }),
  ).toBeVisible();
});
test("profile and qualification forms persist through reload of data", async ({
  page,
}) => {
  await page.getByRole("button", { name: "기관 프로필", exact: true }).click();
  await page.getByRole("button", { name: "기관 프로필 수정" }).click();
  await page.getByLabel("법인명", { exact: true }).fill("확인 대기 법인");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(
    page.getByRole("cell", { name: "확인 대기 법인", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "자격·증빙" }).click();
  await page.getByRole("button", { name: "자격 등록" }).click();
  await page
    .getByLabel("자격명", { exact: true })
    .fill("항공 분야 자격 확인 필요");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "항공 분야 자격 확인 필요" }),
  ).toBeVisible();
  await expect(
    page.locator("#content").getByText("자기기재/확인 필요", { exact: true }),
  ).toBeVisible();
});
test("source URL and keywords can be configured and trial queued", async ({
  page,
}) => {
  await page.getByRole("button", { name: "출처·URL·키워드" }).click();
  await page.getByRole("button", { name: "출처 추가" }).click();
  await page.getByLabel("발행기관명").fill("공식 출처");
  await page.getByLabel("기본 사이트").fill("https://www.mss.go.kr");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await page.getByRole("button", { name: "URL 추가" }).click();
  await page
    .getByLabel("수집 URL (HTTPS)")
    .fill("https://mss.go.kr/rss/smba/board/310.do");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "https://mss.go.kr/rss/smba/board/310.do" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "키워드 추가" }).click();
  await page.getByLabel("제외어 (쉼표로 구분)").fill("구매, 물품");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.getByText(/제외: 구매, 물품/)).toBeVisible();
  await page.getByRole("button", { name: "지금 시험 조회" }).click();
  await expect(page.getByRole("status")).toContainText("remote-test-run");
});
test("mobile navigation fits and empty notices remain explicit", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "공고·신청 관리" }).click();
  await expect(
    page.getByText("등록된 자료가 없습니다", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
});

test("public landing and logout never require credentials",async({page})=>{
  await page.getByRole('button',{name:'로그아웃',exact:true}).click();
  await expect(page.getByRole('heading',{name:'날짜별 실행 스냅샷'})).toBeVisible();
  await expect(page.locator('#login')).toBeHidden();
  await expect(page.getByRole('button',{name:'기관 프로필',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'기관 프로필',exact:true}).click();
  await expect(page.getByRole('cell',{name:'아세아항공직업전문학교',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'기관 프로필 수정',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'자격·증빙',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'출처·URL·키워드',exact:true}).click();
  await expect(page.getByRole('button',{name:'출처 추가',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'공고·신청 관리',exact:true}).click();
  await expect(page.getByText('등록된 자료가 없습니다',{exact:true})).toBeVisible();
});
