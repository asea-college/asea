import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.95.0/+esm";
const URL = "https://zbpeyklwpotjyveipzxd.supabase.co";
const sb = createClient(URL, "sb_publishable_DxtNEPtU2KktlcRQnQx9jA_szCPFzMj", {
  auth: { storageKey: "asea-govfund-auth" },
});
const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const link = (u) => {
  try {
    const x = new globalThis.URL(u);
    return ["https:", "http:"].includes(x.protocol) ? esc(x.href) : "#";
  } catch {
    return "#";
  }
};
const date = (x) =>
  x
    ? new Date(x).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })
    : "확인 필요";
const tabs = {
  reports: "일일 보고서",
  notices: "공고·신청 관리",
  profile: "기관 프로필",
  qualifications: "자격·증빙",
  sources: "출처·URL·키워드",
  history: "실행·변경 이력",
};
let tab = "reports",
  role = null,
  user = null,
  store = {},
  editAction = null;
const admin = () => role === "admin",
  reviewer = () => ["admin", "reviewer"].includes(role);
async function api(q) {
  const { data, error } = await q;
  if (error) throw Error(error.message);
  return data;
}
async function all(table) {
  let rows = [];
  for (;;) {
    const next = await api(
      sb
        .from("gf_" + table)
        .select("*")
        .order("id")
        .range(rows.length, rows.length + 499),
    );
    rows.push(...next);
    if (next.length < 500) return rows;
  }
}
function message(t, error = false) {
  $("#message").textContent = t;
  $("#message").className = error ? "error" : "";
}
async function guard(fn) {
  try {
    await fn();
  } catch (e) {
    message(e.message, true);
  }
}
function badge(t) {
  return `<span class="badge ${/확인|실패|미검토|partial|failed/.test(t) ? "warn" : ""}">${esc(t)}</span>`;
}
function empty(t) {
  return `<div class="card empty">${esc(t)}</div>`;
}
function json(v) {
  return `<pre>${esc(JSON.stringify(v, null, 2))}</pre>`;
}
function title(t) {
  $("#heading").textContent = t;
}
function button(label, attrs = "") {
  return `<button class="secondary" ${attrs}>${esc(label)}</button>`;
}
function form(name, fields, values, save) {
  $("#edit-title").textContent = name;
  $("#fields").innerHTML = fields
    .map(
      ([key, label, type = "text", options]) =>
        `<label class="${type === "textarea" ? "wide" : ""}">${esc(label)}${type === "textarea" ? `<textarea name="${key}">${esc(values[key])}</textarea>` : type === "select" ? `<select name="${key}">${options.map((x) => `<option ${x === values[key] ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>` : `<input name="${key}" type="${type}" ${type === "checkbox" ? (values[key] ? "checked" : "") : `value="${esc(values[key])}"`} ${type === "file" ? 'accept="application/pdf,image/png,image/jpeg"' : ""}>`}</label>`,
    )
    .join("");
  editAction = async (f) => {
    let out = {};
    for (const [key, , type] of fields)
      out[key] =
        type === "checkbox"
          ? f.elements[key].checked
          : type === "file"
            ? f.elements[key].files[0]
            : f.elements[key].value;
    await save(out);
    $("#editor").close();
    await load();
  };
  $("#editor").showModal();
}
$("#close-editor").onclick = () => $("#editor").close();
$("#edit-form").onsubmit = (e) => {
  e.preventDefault();
  guard(async () => {
    $("#save-button").disabled = true;
    try {
      await editAction(e.currentTarget);
    } finally {
      $("#save-button").disabled = false;
    }
  });
};
function navigation(){
$("#nav").innerHTML = Object.entries(tabs)

  .map(([k, v]) => `<button data-tab="${k}">${v}</button>`)
  .join("");
}
navigation();
$("#nav").onclick = (e) => {
  if (e.target.dataset.tab) {
    tab = e.target.dataset.tab;
    guard(render);
  }
};
$("#login-form").onsubmit = (e) => {
  e.preventDefault();
  guard(async () => {
    const f = new FormData(e.target);
    await api(
      sb.auth.signInWithPassword({
        email: f.get("email"),
        password: f.get("password"),
      }),
    );
    e.target.reset();
    await init();
  });
};
$("#show-login").onclick = () => { $("#login").hidden = !$("#login").hidden; };
$("#logout").onclick = () =>
  guard(async () => {
    await api(sb.auth.signOut());
    await publicMode();
  });
async function init() {
  const {
    data: { session },
  } = await sb.auth.getSession();
  if (!session) return publicMode();
  user = session.user;
  const rows = await api(sb.from("gf_users").select("*").eq("id", user.id));
  role = rows[0]?.active ? rows[0].role : null;
  $("#login").hidden = true;
  $("#logout").hidden = false;
  $("#connection").textContent = role
    ? `${user.email} · ${role}`
    : "접근 권한 없음";
  if (!role) {
    return publicMode();
  }
  $("#show-login").hidden = true;
  navigation();
  await load();
}
async function publicMode(){
  role="public"; user=null; tab="reports"; store={};
  $("#login").hidden=true; $("#logout").hidden=true; $("#show-login").hidden=false;
  $("#connection").textContent="공개 조회 · 로그인 없이 열람";
  navigation();
  await load();
}
async function load() {
  message("자료를 불러오는 중…");
  const names = [
    "organization_profiles",
    "qualifications",
    "evidence_files",
    "source_sites",
    "source_urls",
    "keyword_rules",
    "notices",
    "notice_versions",
    "notice_attachments",
    "eligibility_reviews",
    "daily_runs",
    "source_run_logs",
    "daily_reports",
    "report_items",
    "action_history",
  ];
  await Promise.all(names.map(async (n) => (store[n] = await all(n))));
  message("");
  await render();
  const run = new URLSearchParams(location.search).get("run");
  const report = store.daily_reports.find((r) => r.run_id === run);
  if (report) reportDetail(report.id);
}
function table(head, body) {
  return `<div class="scroll"><table><thead><tr>${head.map((x) => `<th>${x}</th>`).join("")}</tr></thead><tbody>${body || `<tr><td colspan="${head.length}" class="empty">등록된 자료가 없습니다</td></tr>`}</tbody></table></div>`;
}
async function render() {
  if (!role) return;
  title(tabs[tab]);
  document
    .querySelectorAll("[data-tab]")
    .forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  if (tab === "reports") reports();
  if (tab === "profile") profile();
  if (tab === "qualifications") qualifications();
  if (tab === "sources") sources();
  if (tab === "notices") notices();
  if (tab === "history") history();
}
function profile() {
  const p = store.organization_profiles[0];
  const d = p?.data || {};
  $("#content").innerHTML =
    `<div class="toolbar"><p>기관의 기준 정보 · ${badge("자기기재/확인 필요")}</p>${admin() ? button("기관 프로필 수정", 'id="edit-profile"') : ""}</div><div class="card">${table(["항목", "등록 내용"], profileFields.map(([k, v]) => `<tr><td>${v}</td><td class="details">${esc(d[k] || "미등록 / 확인 필요")}</td></tr>`).join(""))}</div>`;
  if (admin())
    $("#edit-profile").onclick = () =>
      form("기관 프로필", profileFields, d, async (data) => {
        data.verification = "자기기재/확인 필요";
        await api(
          sb
            .from("gf_organization_profiles")
            .upsert({ ...(p ? { id: p.id } : {}), data }),
        );
      });
}
const profileFields = [
  ["institution_name", "기관명"],
  ["legal_name", "법인명"],
  ["business_number", "사업자등록번호"],
  ["location", "소재지"],
  ["institution_type", "기관 유형"],
  ["legal_status", "법적 지위"],
  ["licenses", "인허가·신고·등록", "textarea"],
  ["validity", "유효기간"],
  ["contact", "담당자"],
  ["track_record", "사업 실적", "textarea"],
  ["staff", "전담 인력·자격", "textarea"],
  ["partners", "협력기관", "textarea"],
  [
    "participation",
    "신청 범위",
    "select",
    ["단독만 검토", "단독 및 컨소시엄 검토"],
  ],
];
function qualifications() {
  $("#content").innerHTML =
    `<div class="toolbar"><p>법적 자격은 담당자가 원문 증빙을 확인한 뒤 등록하세요.</p>${admin() ? button("자격 등록", 'id="add-qualification"') : ""}</div>` +
    store.qualifications
      .map(
        (q) =>
          `<section class="card"><div class="toolbar"><h2>${esc(q.data.name)}</h2>${admin() ? button("수정", `data-edit-q="${q.id}"`) : ""}</div>${badge(q.data.verification || "자기기재/확인 필요")}<p>${esc(q.data.role)} · 발급기관 ${esc(q.data.issuer || "확인 필요")} · 만료일 ${esc(q.data.expires || "확인 필요")}</p><p class="details">${esc(q.data.basis)}</p><h3>비공개 증빙</h3>${store.evidence_files
            .filter((f) => f.qualification_id === q.id)
            .map((f) => button(f.name, `data-file="${f.id}"`))
            .join(
              " ",
            )} ${admin() ? button("증빙 업로드", `data-upload="${q.id}"`) : ""}</section>`,
      )
      .join("");
  if (!store.qualifications.length)
    $("#content").innerHTML += empty(
      "등록된 자격이 없습니다. 자격을 추정해 채우지 않습니다.",
    );
  const edit = (q) =>
    form(
      "기관 자격",
      [
        ["name", "자격명"],
        [
          "role",
          "신청 역할",
          "select",
          ["단독", "컨소시엄 주사업자", "컨소시엄 참여기관"],
        ],
        ["issuer", "발급 기관"],
        ["issued", "발급일", "date"],
        ["expires", "만료일", "date"],
        [
          "verification",
          "확인 상태",
          "select",
          ["자기기재/확인 필요", "증빙 확인", "만료", "불충분"],
        ],
        ["basis", "근거·확인자·확인 내용", "textarea"],
      ],
      q?.data || {},
      async (data) => {
        if (!data.name.trim()) throw Error("자격명을 입력하세요");
        await api(
          sb
            .from("gf_qualifications")
            .upsert({ ...(q ? { id: q.id } : {}), data }),
        );
      },
    );
  if (admin()) $("#add-qualification").onclick = () => edit();
  document
    .querySelectorAll("[data-edit-q]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          edit(store.qualifications.find((q) => q.id === b.dataset.editQ))),
    );
  document.querySelectorAll("[data-file]").forEach(
    (b) =>
      (b.onclick = () =>
        guard(async () => {
          const f = store.evidence_files.find((x) => x.id === b.dataset.file);
          const d = await api(
            sb.storage.from("govfund-evidence").createSignedUrl(f.path, 60),
          );
          window.open(d.signedUrl, "_blank", "noopener");
        })),
  );
  document.querySelectorAll("[data-upload]").forEach(
    (b) =>
      (b.onclick = () =>
        form(
          "증빙 업로드 (PDF·PNG·JPEG, 최대 10MB)",
          [["file", "증빙 파일", "file"]],
          {},
          async (d) => {
            if (!d.file || d.file.size > 10485760)
              throw Error("10MB 이하 파일을 선택하세요");
            const id = crypto.randomUUID(),
              path = `qualifications/${b.dataset.upload}/${id}`;
            await api(
              sb.storage
                .from("govfund-evidence")
                .upload(path, d.file, { upsert: false }),
            );
            await api(
              sb
                .from("gf_evidence_files")
                .insert({
                  qualification_id: b.dataset.upload,
                  path,
                  name: d.file.name,
                }),
            );
          },
        )),
  );
}
function sources() {
  $("#content").innerHTML =
    `<div class="toolbar"><p>API/RSS 우선 · HTML·접근 제한 출처는 수동 확인</p><div class="actions">${button("새로고침", 'id="refresh"')}${admin() ? button("출처 추가", 'id="add-source"') : ""}</div></div>` +
    store.source_sites
      .map((s) => {
        const urls = store.source_urls.filter((u) => u.source_id === s.id);
        const logs = store.source_run_logs
          .filter((l) => urls.some((u) => u.id === l.source_url_id))
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        return `<section class="card"><div class="toolbar"><h2>${esc(s.data.name)} ${badge(s.active ? "감시 활성" : "비활성")}</h2><div class="actions">${admin() ? button("수정", `data-source="${s.id}"`) + button("URL 추가", `data-add-url="${s.id}"`) + button("키워드 추가", `data-add-rule="${s.id}"`) + button("지금 시험 조회", `data-test="${s.id}"`) : ""}</div></div><p>지역 ${esc(s.data.region || "전체")} · 분류 ${esc(s.data.category || "전체")} · 주기 ${esc(s.data.interval_hours || 24)}시간 · 우선순위 ${esc(s.data.priority || 100)}</p>${table(["URL / 방법", "상태", "관리"], urls.map((u) => `<tr><td><a target="_blank" rel="noopener" href="${link(u.url)}">${esc(u.url)}</a><p>${esc(u.kind)}</p></td><td>${badge(u.active ? "활성" : "비활성")}</td><td>${admin() ? button("수정", `data-url="${u.id}"`) : ""}</td></tr>`).join(""))}<p>마지막 성공: ${date(logs.find((l) => l.data.status === "success")?.created_at)} · 마지막 확인: ${date(logs[0]?.created_at)} · 가져온 공고 ${logs[0]?.data.count ?? "—"}건</p>${logs[0]?.data.error ? `<p class="error">${esc(logs[0].data.error)}</p>` : ""}${store.keyword_rules
          .filter((r) => r.source_id === s.id)
          .map(
            (r) =>
              `<p>포함: ${esc(r.data.include.join(", ") || "전체")} / 제외: ${esc(r.data.exclude.join(", ") || "없음")} ${admin() ? button("수정", `data-rule="${r.id}"`) : ""}</p>`,
          )
          .join("")}</section>`;
      })
      .join("");
  $("#refresh").onclick = () => guard(load);
  if (!admin()) return;
  $("#add-source").onclick = () => editSource();
  document
    .querySelectorAll("[data-source]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          editSource(
            store.source_sites.find((s) => s.id === b.dataset.source),
          )),
    );
  document
    .querySelectorAll("[data-add-url]")
    .forEach((b) => (b.onclick = () => editURL(b.dataset.addUrl)));
  document.querySelectorAll("[data-url]").forEach(
    (b) =>
      (b.onclick = () => {
        const u = store.source_urls.find((u) => u.id === b.dataset.url);
        editURL(u.source_id, u);
      }),
  );
  document
    .querySelectorAll("[data-add-rule]")
    .forEach((b) => (b.onclick = () => editRule(b.dataset.addRule)));
  document.querySelectorAll("[data-rule]").forEach(
    (b) =>
      (b.onclick = () => {
        const r = store.keyword_rules.find((r) => r.id === b.dataset.rule);
        editRule(r.source_id, r);
      }),
  );
  document.querySelectorAll("[data-test]").forEach(
    (b) =>
      (b.onclick = () =>
        guard(async () => {
          b.disabled = true;
          try {
            const d = await api(
              sb.functions.invoke("govfund-dispatch", {
                body: { source_id: b.dataset.test },
              }),
            );
            await load();
            message(
              `시험 조회 접수 · 실행 ID ${d.run_id}. 원격 작업이 시작되면 실행 이력에 결과가 표시됩니다. 새로고침으로 확인하세요.`,
            );
          } finally {
            b.disabled = false;
          }
        })),
  );
}
function editSource(s) {
  form(
    "수집 출처",
    [
      ["name", "발행기관명"],
      ["base_url", "기본 사이트", "url"],
      ["region", "지역"],
      ["category", "게시판 분류"],
      ["priority", "우선순위", "number"],
      ["interval_hours", "조회 간격(시간)", "number"],
      ["policy_confirmed", "공식 피드/API의 수집 허용 정책 확인", "checkbox"],
      ["active", "감시 활성화", "checkbox"],
    ],
    { priority: 100, interval_hours: 24, ...s?.data, active: s?.active },
    async (d) => {
      if (!d.name.trim()) throw Error("기관명을 입력하세요");
      d.priority = Number(d.priority);
      d.interval_hours = Number(d.interval_hours);
      if (
        !Number.isInteger(d.priority) ||
        !Number.isInteger(d.interval_hours) ||
        d.interval_hours < 1 ||
        d.interval_hours > 8760
      )
        throw Error("우선순위와 1~8760시간의 정수 조회 주기를 입력하세요");
      const u = new globalThis.URL(d.base_url);
      if (u.protocol !== "https:" || u.username || u.password)
        throw Error("공개 HTTPS 기본 사이트가 필요합니다");
      const active = d.active;
      delete d.active;
      await api(
        sb
          .from("gf_source_sites")
          .upsert({ ...(s ? { id: s.id } : {}), data: d, active }),
      );
    },
  );
}
function editURL(source_id, u) {
  form(
    "수집 URL",
    [
      ["url", "수집 URL (HTTPS)", "url"],
      ["kind", "수집 방법", "select", ["RSS", "API", "HTML", "수동"]],
      ["active", "활성", "checkbox"],
    ],
    u || { kind: "RSS", active: true },
    async (d) => {
      const parsed = new globalThis.URL(d.url);
      if (
        parsed.protocol !== "https:" ||
        parsed.username ||
        parsed.password ||
        (parsed.port && parsed.port !== "443")
      )
        throw Error("인증정보 없는 HTTPS 443 URL이 필요합니다");
      if (
        [...parsed.searchParams.keys()].some((k) =>
          /^(servicekey|crtfcKey|api[_-]?key|token|authorization|access_token)$/i.test(
            k,
          ),
        )
      )
        throw Error(
          "비밀 API 키는 URL에 저장할 수 없습니다. 서버 자격정보 연결이 필요합니다",
        );
      d.url = parsed.href;
      if (store.source_urls.some((x) => x.id !== u?.id && x.url === d.url))
        throw Error("이미 등록된 URL입니다");
      await api(
        sb
          .from("gf_source_urls")
          .upsert({ ...d, source_id, ...(u ? { id: u.id } : {}) }),
      );
      message(
        "저장됨. 실제 접근 가능 여부와 서버 허용 도메인은 지금 시험 조회로 확인하세요.",
      );
    },
  );
}
function editRule(source_id, r) {
  form(
    "키워드 묶음",
    [
      ["include", "포함어 (쉼표로 구분)", "textarea"],
      ["exclude", "제외어 (쉼표로 구분)", "textarea"],
    ],
    r
      ? {
          include: r.data.include.join(", "),
          exclude: r.data.exclude.join(", "),
        }
      : {
          include:
            "민간위탁 운영기관, 청년 취업, 직업훈련, 항공정비, 산학협력, KAI, 방산",
        },
    async (d) => {
      const data = {
        include: d.include
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        exclude: d.exclude
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      };
      await api(
        sb
          .from("gf_keyword_rules")
          .upsert({ ...(r ? { id: r.id } : {}), source_id, data }),
      );
    },
  );
}
function noticeStatus(n) {
  if (n.event === "취소") return n.event;
  const end = n.deadline ? Date.parse(n.deadline) : NaN,
    start = n.start ? Date.parse(n.start) : NaN,
    at = Date.now();
  if (!Number.isFinite(end) || !/[T].*([Z]|[+-]\d\d:\d\d)$/.test(n.deadline))
    return n.event === "정정" ? "정정" : "미확인";
  if (end <= at) return "마감";
  if (n.event === "정정") return "정정";
  if (start > at) return "접수예정";
  if (!Number.isFinite(start)) return "발표";
  return end - at <= 7 * 864e5 ? "마감임박" : "접수중";
}
function latestReview(id) {
  return store.eligibility_reviews
    .filter((r) => r.notice_id === id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.data;
}
function notices() {
  $("#content").innerHTML =
    `<div class="toolbar"><input id="search" aria-label="공고 검색" placeholder="제목·기관·키워드·담당자 검색"><select id="status-filter" aria-label="공고 상태"><option value="">모든 상태</option>${["발표", "접수예정", "접수중", "마감임박", "마감", "정정", "취소", "미확인"].map((x) => `<option>${x}</option>`).join("")}</select><select id="decision-filter" aria-label="신청 판정"><option value="">모든 신청 판정</option>${["신청 가능", "조건부 가능", "자격 확인 필요", "부적합", "미검토"].map((x) => `<option>${x}</option>`).join("")}</select><select id="source-filter" aria-label="출처"><option value="">모든 출처</option>${store.source_sites.map((s) => `<option value="${s.id}">${esc(s.data.name)}</option>`).join("")}</select><label>게시일부터<input id="from-date" type="date"></label><label>게시일까지<input id="to-date" type="date"></label></div><div id="notice-list" class="card"></div>`;
  const draw = () => {
    const q = $("#search").value.toLowerCase(),
      st = $("#status-filter").value,
      dec = $("#decision-filter").value,
      src = $("#source-filter").value,
      from = $("#from-date").value,
      to = $("#to-date").value;
    const rows = store.notices.filter((n) => {
      const d = n.data,
        r = latestReview(n.id);
      const pub = d.published ? new Date(d.published) : null;
      const day = pub && !isNaN(pub) ? pub.toISOString().slice(0, 10) : "";
      return (
        `${d.title} ${d.issuer} ${d.requirements} ${n.assignee}`
          .toLowerCase()
          .includes(q) &&
        (!st || noticeStatus(d) === st) &&
        (!dec || (r?.decision || "미검토") === dec) &&
        (!src ||
          store.notice_versions.some(
            (v) =>
              v.notice_id === n.id &&
              store.source_urls.some(
                (u) => u.id === v.source_url_id && u.source_id === src,
              ),
          )) &&
        (!from || day >= from) &&
        (!to || (day && day <= to))
      );
    });
    $("#notice-list").innerHTML = table(
      ["공고 / 발행기관", "일정", "신청 판정", "준비 상태"],
      rows
        .map(
          (n) =>
            `<tr><td><a href="#" data-notice="${n.id}"><strong>${esc(n.data.title)}</strong></a><p>${esc(n.data.issuer)} · ${esc(n.data.number || "공고번호 확인 필요")}</p>${n.data.excluded ? badge("제외: " + n.data.exclusion_reason) : ""}</td><td>${badge(noticeStatus(n.data))}<p>마감 ${date(n.data.deadline)}</p></td><td>${badge(latestReview(n.id)?.decision || "미검토")}</td><td>${esc(n.preparation)}<p>${esc(n.assignee)}</p></td></tr>`,
        )
        .join(""),
    );
    document.querySelectorAll("[data-notice]").forEach(
      (b) =>
        (b.onclick = (e) => {
          e.preventDefault();
          detail(b.dataset.notice);
        }),
    );
  };
  [
    "#search",
    "#status-filter",
    "#decision-filter",
    "#source-filter",
    "#from-date",
    "#to-date",
  ].forEach((s) => ($(s).oninput = draw));
  draw();
}
function detail(id) {
  const n = store.notices.find((n) => n.id === id),
    d = n.data;
  title("공고 상세");
  $("#content").innerHTML =
    `<div class="toolbar">${button("목록으로", 'id="back"')}<div class="actions">${reviewer() ? button("판정 기록", 'id="review"') + button("준비 상태·메모", 'id="work"') + button("원문 일정·정보 확인", 'id="schedule"') : ""}</div></div><section class="card"><h2>${esc(d.title)}</h2><p>${badge(noticeStatus(d))} ${esc(d.issuer)} · 공고번호 ${esc(d.number || "확인 필요")}</p><a href="${link(d.url)}" target="_blank" rel="noopener">공고 원문 열기 ↗</a><p>게시일 ${esc(d.published || "확인 필요")} · 지역 ${esc(d.region || "확인 필요")} · 분야 ${esc(d.field || "확인 필요")}</p><p>신청 시작 ${date(d.start)} / 마감 ${date(d.deadline)} (Asia/Seoul)</p><p>규모 ${esc(d.amount || "확인 필요")} · 제출 방법 ${esc(d.submission || "확인 필요")}</p><h3>핵심 자격 요건</h3><div class="details">${esc(d.requirements || "원문 확인 필요")}</div><h3>신청서식·첨부파일</h3>${
      store.notice_attachments
        .filter((a) => a.notice_id === id)
        .map(
          (a) =>
            `<p><a href="${link(a.url)}" target="_blank" rel="noopener">${esc(a.name || "첨부 다운로드")}</a> ${badge(a.link_status)} · ${date(a.checked_at)}</p>`,
        )
        .join("") || "<p>첨부 링크 미수집 · 원문에서 확인 필요</p>"
    }<h3>준비 상태</h3><p>${esc(n.preparation)} · ${esc(n.assignee)}</p><div class="details">${esc(n.note)}</div></section><section class="card"><h2>판정 이력</h2>${
      store.eligibility_reviews
        .filter((r) => r.notice_id === id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map(
          (r) =>
            `<details><summary>${date(r.created_at)} · ${badge(r.data.decision)} · ${r.data.manual ? "수동 검토" : "자동 확인 필요"}</summary>${json(r.data)}</details>`,
        )
        .join("") || "미검토"
    }</section><section class="card"><h2>출처별 게시·수집 이력</h2>${store.notice_versions
      .filter((v) => v.notice_id === id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map(
        (v) =>
          `<details><summary>${date(v.collected_at)} · ${esc(store.source_urls.find((u) => u.id === v.source_url_id)?.url || "수동")}</summary>${json(v.data)}</details>`,
      )
      .join("")}</section>`;
  $("#back").onclick = notices;
  if (!reviewer()) return;
  $("#work").onclick = () =>
    form(
      "신청 준비",
      [
        [
          "preparation",
          "준비 상태",
          "select",
          ["관심", "검토중", "준비중", "제출", "선정", "미선정", "보류"],
        ],
        ["assignee", "담당자"],
        ["note", "메모", "textarea"],
      ],
      n,
      async (out) => {
        await api(sb.from("gf_notices").update(out).eq("id", id));
      },
    );
  $("#review").onclick = () =>
    form(
      "신청 판정",
      [
        [
          "decision",
          "신청 판정",
          "select",
          ["자격 확인 필요", "신청 가능", "조건부 가능", "부적합", "미검토"],
        ],
        [
          "role",
          "신청 역할",
          "select",
          ["단독", "컨소시엄 주사업자", "컨소시엄 참여기관"],
        ],
        ["requirements", "원문 요건 인용", "textarea"],
        ["reason", "근거: 프로필 항목·증빙·불명확 사항", "textarea"],
        ["next_action", "다음 조치", "textarea"],
      ],
      { requirements: d.requirements },
      async (out) => {
        if (!out.reason.trim()) throw Error("판정 근거를 입력하세요");
        await api(
          sb
            .from("gf_eligibility_reviews")
            .insert({
              notice_id: id,
              data: {
                ...out,
                manual: true,
                reviewer: user.id,
                reviewed_at: new Date().toISOString(),
                profile_snapshot: store.organization_profiles,
                qualification_snapshot: store.qualifications,
                evidence_snapshot: store.evidence_files,
              },
            }),
        );
      },
    );
  $("#schedule").onclick = () =>
    form(
      "원문 정보 확인 (시각이 없으면 비워 두세요)",
      [
        ["start", "신청 시작 (시간대 포함 ISO 8601)"],
        ["deadline", "마감 (시간대 포함 ISO 8601)"],
        ["region", "지역"],
        ["field", "분야"],
        ["amount", "규모"],
        ["submission", "제출 방법"],
        ["event", "공고 변경", "select", ["", "정정", "취소"]],
        ["attachments_text", "첨부: 한 줄에 파일명 | HTTPS URL", "textarea"],
      ],
      {
        ...d,
        attachments_text: (d.attachments || [])
          .map((a) => `${a.name} | ${a.url}`)
          .join("\n"),
      },
      async (out) => {
        for (const f of ["start", "deadline"]) {
          if (
            out[f] &&
            (!/T\d\d:\d\d.*(Z|[+-]\d\d:\d\d)$/.test(out[f]) ||
              isNaN(Date.parse(out[f])))
          )
            throw Error(
              "시간대 포함 시각을 입력하세요. 예: 2026-12-28T18:00:00+09:00",
            );
          out[f] = out[f] || null;
        }
        out.attachments = out.attachments_text
          .split("\n")
          .filter(Boolean)
          .map((s) => {
            const [name, url] = s.split("|").map((x) => x.trim());
            if (!url || !url.startsWith("https://"))
              throw Error("첨부 HTTPS URL을 확인하세요");
            return { name, url };
          });
        delete out.attachments_text;
        await api(
          sb
            .from("gf_notices")
            .update({ data: { ...d, ...out } })
            .eq("id", id),
        );
        for (const a of out.attachments)
          await api(
            sb
              .from("gf_notice_attachments")
              .upsert(
                { notice_id: id, ...a },
                { onConflict: "notice_id,url", ignoreDuplicates: true },
              ),
          );
      },
    );
}
function reports() {
  const rows = [...store.daily_reports].sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  );
  const r = rows[0];
  const c = r?.data.counts || {};
  $("#content").innerHTML =
    `<div class="toolbar"><p>${r ? `최신 보고 ${esc(r.report_date)} · 실행 ${esc(r.run_id)}` : "아직 저장된 보고서가 없습니다"}</p>${button("새로고침", 'id="refresh"')}</div><div class="metrics">${["신규", "변경", "마감임박", "수집실패"].map((k) => `<div class="metric"><small>${k}</small><strong>${c[k] ?? "—"}</strong></div>`).join("")}</div><section class="card"><h2>날짜별 실행 스냅샷</h2>${table(["보고 날짜", "결과", "실행 ID", "조회"], rows.map((r) => `<tr><td>${r.report_date}${r.data.test_source_id ? " · 시험 조회" : ""}</td><td>${esc(r.data.message)} ${r.data.counts["수집실패"] ? badge("일부 출처 누락") : ""}</td><td>${esc(r.run_id)}</td><td>${button("보고서 열기", `data-report="${r.id}"`)}</td></tr>`).join(""))}</section>`;
  $("#refresh").onclick = () => guard(load);
  document
    .querySelectorAll("[data-report]")
    .forEach((b) => (b.onclick = () => reportDetail(b.dataset.report)));
}
function reportDetail(id) {
  const r = store.daily_reports.find((r) => r.id === id);
  window.history.replaceState(null, "", "?run=" + r.run_id);
  const items = store.report_items.filter((i) => i.report_id === id);
  title(`${r.report_date} 일일 보고서`);
  $("#content").innerHTML =
    `<div class="toolbar">${button("보고서 목록", 'id="back"')}<div class="actions">${button("CSV 내보내기", 'id="csv"')}${button("PDF 인쇄", 'id="pdf"')}</div></div><section class="card"><h2>${esc(r.data.message)}</h2><p>보고 날짜 ${r.report_date} · 실행 ID ${r.run_id} · 생성 ${date(r.created_at)}</p><p>${Object.entries(
      r.data.counts,
    )
      .map(([k, v]) => `${esc(k)} ${v}건`)
      .join(
        " / ",
      )}</p><p>실행 당시 스냅샷입니다. 이후 변경은 이 보고서에 반영되지 않습니다.</p></section><section class="card">${table(
      ["공고·원문", "신청 요건·판정 근거", "상태·마감", "다음 조치"],
      items
        .map((i) => {
          const n = i.data,
            d = n.data;
          return `<tr><td><a target="_blank" rel="noopener" href="${link(d.url)}">${esc(d.title)}</a><p>${esc(d.issuer)}</p>${d.excluded ? badge("제외: " + d.exclusion_reason) : ""}</td><td>${esc(d.requirements)}<p>${badge(n.review.decision)}</p><p>${esc(n.review.reason)}</p></td><td>${badge(n.status)}<p>${date(d.deadline)}</p>${n.deadline_alert ? badge("마감 " + n.deadline_alert + "일 전") : ""}</td><td>${esc(n.next_action)}</td></tr>`;
        })
        .join(""),
    )}</section><section class="card"><h2>출처별 수집 범위</h2>${table(["출처", "수집 결과", "상세"], r.data.coverage.map((l) => `<tr><td>${esc(l.source_name || "감시 범위")}</td><td>${badge(l.status)} · ${l.count ?? 0}건</td><td>${esc(l.error || "정상 조회")}<p>${date(l.finished_at || l.at)}</p></td></tr>`).join(""))}</section>`;
  $("#back").onclick = reports;
  $("#pdf").onclick = () => window.print();
  $("#csv").onclick = () => {
    const rows = [
      [
        "보고 날짜",
        "실행 ID",
        "제목",
        "원문 URL",
        "판정",
        "근거",
        "마감",
        "다음 조치",
      ],
      ...items.map((i) => [
        r.report_date,
        r.run_id,
        i.data.data.title,
        i.data.data.url,
        i.data.review.decision,
        i.data.review.reason,
        i.data.data.deadline || "확인 필요",
        i.data.next_action,
      ]),
    ];
    const csv =
      "\uFEFF" +
      rows
        .map((row) =>
          row
            .map(
              (v) =>
                '"' +
                String(v ?? "")
                  .replace(/^[=+@\-\t\r]/, "'$&")
                  .replaceAll('"', '""') +
                '"',
            )
            .join(","),
        )
        .join("\r\n");
    const url = globalThis.URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `govfund-${r.report_date}-${r.run_id}.csv`;
    a.click();
    setTimeout(() => globalThis.URL.revokeObjectURL(url), 1000);
  };
}
function history() {
  $("#content").innerHTML =
    `<div class="toolbar"><p>실행·출처 오류·사용자 변경 기록</p>${button("새로고침", 'id="refresh"')}</div><section class="card"><h2>수집 실행</h2>${table(
      ["보고 날짜 / 실행 ID", "상태", "상세"],
      [...store.daily_runs]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map(
          (r) =>
            `<tr><td>${r.report_date}<p>${r.id}</p></td><td>${badge(r.status)}</td><td>${esc(r.error || "")}<p>${date(r.updated_at)}</p>${store.source_run_logs
              .filter((l) => l.run_id === r.id)
              .map(
                (l) =>
                  `<p>${esc(l.data.source_name)} · ${l.data.count ?? 0}건 · ${esc(l.data.error || l.data.status)}</p>`,
              )
              .join("")}</td></tr>`,
        )
        .join(""),
    )}</section><section class="card"><h2>설정·준비 상태 변경</h2>${[
      ...store.action_history,
    ]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map(
        (a) =>
          `<details><summary>${date(a.created_at)} · ${esc(a.table_name)} · ${esc(a.actor || "서버 작업")}</summary>${json({ before: a.before_data, after: a.after_data })}</details>`,
      )
      .join("")}</section>`;
  $("#refresh").onclick = () => guard(load);
}
await guard(init);
