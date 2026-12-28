/* Memo mode shares the production document editor; immutable shared records
   remain independent from this editable document and its saved revisions. */
(() => {
  "use strict";
  if (!new URLSearchParams(location.search).has("memo")) return;
  const $ = (id) => document.getElementById(id),
    editor = $("editor");
  let book = null,
    baseIds = [],
    dirty = false,
    loading = false,
    revision = "",
    lastSaved = "", editRevision=0,
    composing = false,
    pendingRemoteRefresh = false;
  const make = (tag, text) => {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    return n;
  };
  const state = () => {
    let s;
    document.dispatchEvent(
      new CustomEvent("editor-document-request", { detail: (v) => (s = v) }),
    );
    return s;
  };
  const request = async (route, data) => {
    const r = await fetch(
        route,
        data
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(data),
            }
          : undefined,
      ),
      v = await r.json();
    if (!r.ok) throw Error(v.error || "메모 요청 실패");
    return v;
  };
  document.title = "mymemo · 공통 메모 문서 · 입력안정판 v292.1";
  document.querySelector(".shell-header h1").textContent =
    "공통 메모 · 문서 편집";
  $("draftStatus").textContent="메모 문서 편집: Ctrl+S로 저장";
  const side = document.querySelector(".shell-source");
  [...side.children].forEach((n) => (n.hidden = true));
  const panel = make("div");
  panel.className = "memo-notebooks";
  const title = make("h2", "메모 저장소"),
    active = make("div"),
    list = make("div"),
    name = make("input");
  name.placeholder = "새 저장소 이름";
  name.setAttribute("aria-label", "새 메모 저장소");
  const add = make("button", "저장소 만들기"),
    refresh = make("button", "다른 PC 기록 새로고침"),
    save = make("button", "메모 문서 저장"),
    badge = make("p"),
    path = make("small");
  path.style.overflowWrap = "anywhere";
  badge.setAttribute("role", "status");
  const choice = make("label"),
    check = make("input");
  check.type = "checkbox";
  choice.append(check, " 수집할 때마다 저장소 선택");
  const history = make("select");
  history.setAttribute("aria-label", "메모 편집 이력");
  history.append(new Option("편집 이력", ""));
  panel.append(
    title,
    active,
    list,
    name,
    add,
    choice,
    save,
    refresh,
    history,
    badge,
    path,
  );
  side.append(panel);
  const collection=make('input');collection.placeholder='연속 수집 묶음 이름 · 비우면 해제';collection.maxLength=100;
  collection.setAttribute('aria-label','연속 수집 묶음');
  const begin=make('button','이 저장소에 연속 수집'),end=make('button','연속 수집 종료'),compare=make('button','다른 PC 편집 비교');
  panel.append(collection,begin,end,compare);
  begin.onclick=async()=>{if(!collection.value.trim()){badge.textContent='수집 묶음 이름을 입력하세요.';return;}try{await request('memo-settings',{collection:collection.value.trim(),choose_each:false});badge.textContent='연속 수집: '+collection.value+' · '+(book?.name||'');}catch(e){badge.textContent=e.message;}};
  end.onclick=async()=>{try{await request('memo-settings',{collection:''});collection.value='';badge.textContent='연속 수집 묶음 해제';}catch(e){badge.textContent=e.message;}};
  compare.onclick=async()=>{
    try{
      const remote=await request('memo?notebook='+encodeURIComponent(book.id));
      const d=make('dialog'),row=make('div');row.style.cssText='display:flex;gap:12px';
      const plainState=s=>(s?.blocks||[]).map(b=>b.text||(b.rows||[]).map(r=>r.join(' | ')).join('\n')).join('\n');
      for(const [title,s] of [['현재 입력',state()],['공유 저장소 최신 편집',remote.edit?.state]]){
        const pane=make('div');pane.append(make('h3',title));const t=make('textarea');t.readOnly=true;t.value=plainState(s);t.style.cssText='width:36vw;height:45vh';pane.append(t);row.append(pane);
      }
      const keep=make('button','현재 입력을 별도 이력으로 저장'),use=make('button','현재 입력 보존 후 공유 편집 열기'),close=make('button','닫기');
      keep.onclick=async()=>{try{await saveCurrent();d.close();d.remove();}catch(e){badge.textContent=e.message;}};
      use.disabled=!remote.edit;
      use.onclick=async()=>{try{await load(book.id,remote.edit.id);d.close();d.remove();}catch(e){badge.textContent=e.message;}};
      close.onclick=()=>{d.close();d.remove();};d.append(make('h2','편집본 비교 · 원본 이력은 유지됩니다'),row,keep,use,close);document.body.append(d);d.showModal();
    }catch(e){badge.textContent=e.message;}
  };
  function marker() {
    badge.textContent = dirty
      ? "편집 중 · 메모 문서 저장 필요"
      : "공통 메모 불러옴";
  }
  document.addEventListener("editor-content-changed", () => {
    if (loading) return;
    dirty = true;
    editRevision++;
    marker();
  });
  document.addEventListener("editor-composition-state", (e) => {
    composing = !!e.detail?.active;
    if (composing || !pendingRemoteRefresh) return;
    pendingRemoteRefresh = false;
    setTimeout(() => {
      if (!book || composing) return;
      if (dirty) {
        badge.textContent =
          "다른 PC에서 새 메모가 있습니다. 현재 입력을 저장한 뒤 새로고침하세요.";
        return;
      }
      load(book.id);
    }, 0);
  });
  function plain(id, text, style = {}) {
    return {
      id,
      kind: "paragraph",
      level: null,
      literal: true,
      text,
      style: {
        fontFamily: "맑은 고딕",
        fontSize: 10,
        lineHeight: 1.5,
        paragraphGap: 0,
        ...style,
      },
    };
  }
  function entryBlocks(v) {
    const prefix = "memo-" + v.id,
      when = new Date(v.created).toLocaleString("ko-KR");
    const out = [
      plain(
        prefix + "-meta",
        when + " · " + v.machine + (v.source ? " · " + v.source : "") + (v.source_url ? " · " + v.source_url : "") + (v.collection ? " · 수집: " + v.collection : ""),
        { fontSize: 9, color: "#667777", spaceBefore: 8 },
      ),
    ];
    if (v.image && !v.imageData)
      out.push(plain(prefix + "-pending", "[이미지 동기화 대기 중]"));
    else if (v.image)
      out.push({
        id: prefix + "-image",
        kind: "image",
        level: null,
        image: {
          src: v.imageData,
          width: Math.min(v.width, 620),
          height: (v.height * Math.min(v.width, 620)) / v.width,
          align: "left",
        },
      });
    else if (v.html) {
      const bs = DocumentCodec.parse(v.html, v.text);
      bs.forEach((b, i) => (b.id = prefix + "-" + i));
      out.push(...bs);
    } else out.push(plain(prefix + "-text", v.text || ""));
    return out;
  }
  async function saveCurrent() {
    if (!book) return;
    const s = state(), saveRevision=editRevision, saveBook=book.id;
    if (
      !dirty &&
      JSON.stringify({ blocks: s.blocks, options: s.documentOptions }) ===
        lastSaved
    ) {
      badge.textContent = "이미 저장된 메모 문서입니다.";
      return;
    }
    await request("memo-save", { notebook: book.id, baseIds, state: s });
    lastSaved = JSON.stringify({
      blocks: s.blocks,
      options: s.documentOptions,
    });
    if(book.id===saveBook)dirty=editRevision!==saveRevision;
    badge.textContent=dirty?"새 변경 사항이 있습니다. Ctrl+S로 저장하세요.":"공통 저장소에 메모 문서 저장됨";
  }
  async function load(id, version = null) {
    if (loading) return;
    if (composing) {
      pendingRemoteRefresh = true;
      badge.textContent = "한글 입력을 마친 뒤 새로고침하세요.";
      return;
    }
    loading = true;
    editor.inert=true;
    try {
      if (dirty && book) await saveCurrent();
      const v = await request(
        "memo?notebook=" +
          encodeURIComponent(id || "") +
          (version ? "&version=" + encodeURIComponent(version) : ""),
      );
      book = v.notebook;
      window.MemoNotebookId=book.id;
      baseIds = v.entries.map((e) => e.id);
      revision = v.revision;
      let blocks = [],
        s = state();
      const edit = v.edit;
      if (edit) {
        blocks = edit.state.blocks;
        const included = new Set(edit.baseIds || []);
        for (const e of v.entries)
          if (!included.has(e.id)) blocks.push(...entryBlocks(e));
        s = { ...s, ...edit.state };
      } else for (const e of v.entries) blocks.push(...entryBlocks(e));
      if (!blocks.length) blocks = [plain("memo-empty-" + book.id, "")];
      s.blocks = blocks;
      s.documentOptions = {
        ...s.documentOptions,
        view: { ...s.documentOptions?.view, mode: "pages" },
      };
      document.dispatchEvent(
        new CustomEvent("editor-document-load", { detail: s }),
      );
      $("documentTitle").value = book.name;
      document.title = "mymemo · " + book.name + " · 입력안정판 v292.1";
      active.textContent = "F2+C / F2+X 저장 대상: " + book.name;
      path.textContent = v.path;
      check.checked = v.settings.choose_each;
      collection.value=v.settings.collection||"";
      list.replaceChildren();
      for (const n of v.notebooks) {
        const b = make(
          "button",
          n.name + " · 수집 " + n.count + "건" + (n.edited ? " · 편집본" : ""),
        );
        b.setAttribute("aria-current", String(n.id === book.id));
        b.onclick = async () => {
          await request("memo-settings", { active: n.id });
          await load(n.id);
        };
        list.append(b);
      }
      history.replaceChildren(new Option("최신 편집본", ""));
      for (const h of v.versions.slice().reverse())
        history.append(
          new Option(
            new Date(h.created).toLocaleString("ko-KR") + " · " + h.machine,
            h.id,
          ),
        );
      lastSaved = JSON.stringify({
        blocks: s.blocks,
        options: s.documentOptions,
      });
      dirty = false;
      marker();
    } catch (e) {
      badge.textContent = e.message;
    } finally {
      loading = false;
      editor.inert=false;
    }
  }
  save.onclick = () =>
    saveCurrent().catch((e) => (badge.textContent = e.message));
  const standardButtons = [
    ...document.querySelectorAll(".document-filebar button"),
  ];
  for (const b of standardButtons) b.hidden = true;
  if (standardButtons[0]) {
    standardButtons[0].hidden = false;
    standardButtons[0].textContent = "메모 문서 저장";
    standardButtons[0].onclick = save.onclick;
  }
  refresh.onclick = () => load(book?.id);
  add.onclick = async () => {
    try {
      if (dirty) await saveCurrent();
      const n = await request("memo-notebook", { name: name.value });
      name.value = "";
      await load(n.id);
    } catch (e) {
      badge.textContent = e.message;
    }
  };
  check.onchange = () =>
    request("memo-settings", { choose_each: check.checked }).catch(
      (e) => (badge.textContent = e.message),
    );
  history.onchange = () => load(book?.id, history.value || null);
  window.addEventListener(
    "keydown",
    (e) => {
      if (composing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        e.stopImmediatePropagation();
        save.click();
      }
    },
    true,
  );
  window.addEventListener("pagehide", () => {
    if (dirty && book)
      navigator.sendBeacon(
        "memo-save",
        new Blob(
          [JSON.stringify({ notebook: book.id, baseIds, state: state() })],
          { type: "application/json" },
        ),
      );
  });
  setInterval(async () => {
    if (document.hidden || loading || !book || composing || !window.EditorInput?.quiet(2000)) return;
    try {
      const v = await request(
        "memo-status?notebook=" + encodeURIComponent(book.id),
      );
      if (v.revision !== revision) {
        if (dirty)
          badge.textContent =
            "다른 PC의 새 메모가 있습니다. 저장 후 새로고침하세요.";
        else await load(book.id);
      }
    } catch {}
  }, 8000);
  document
    .querySelector(".shell-properties")
    .insertAdjacentHTML(
      "beforeend",
      '<p class="property-help">F2+C 글·표 저장 · F2+X 캡처 · F2+V 메모창<br>현재 문서와 선택 영역은 위쪽 출력 범위에서 선택합니다.</p>',
    );
  load();
})();
