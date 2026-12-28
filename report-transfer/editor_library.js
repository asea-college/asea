(() => {
  "use strict";
  const $ = (id) => document.getElementById(id),
    make = (tag, text) => {
      const e = document.createElement(tag);
      if (text) e.textContent = text;
      return e;
    };
  let ready = false,
    timer = null,
    composing = false,
    currentId = null,
    kind = "document",
    revision = 0,
    saving = Promise.resolve(),
    items = [],
    selecting = false,
    deleting = false,
    refreshSerial = 0;
  const selectedIds = new Set();
  window.EditorDocumentIdentity=()=>({id:currentId,title:document.getElementById("documentTitle")?.value||""});
  const title = make("input");
  title.id = "documentTitle";
  title.placeholder = "문서 제목";
  title.setAttribute("aria-label", "문서 제목");
  title.maxLength = 100;
  const saveButton = make("button", "저장"),
    saveAs = make("button", "다른 이름"),
    template = make("button", "양식 저장"),
    libraryButton = make("button", "문서함"),
    fresh = make("button", "새 문서"),
    badge = make("span", "자동 저장 준비");
  badge.id = "draftStatus";
  const bar = make("div");
  bar.className = "document-filebar";
  bar.append(title, saveButton, saveAs, template, libraryButton, fresh, badge);
  document.querySelector(".shell-context").after(bar);
  const source = document.querySelector(".shell-source"),
    panel = make("div");
  document.addEventListener("editor-composition-state", (e) => {
    composing = !!e.detail?.active;
    if (composing) clearTimeout(timer);
  });
  panel.className = "document-library";
  panel.hidden = true;
  const heading = make("h2", "문서 · 양식"),
    search = make("input");
  search.placeholder = "제목·본문 검색";
  search.setAttribute("aria-label", "저장 문서 검색");
  const filter = make("select");
  filter.setAttribute("aria-label", "저장 종류");
  for (const [v, t] of [
    ["", "전체"],
    ["document", "문서"],
    ["template", "양식"],
  ])
    filter.append(new Option(t, v));
  const list = make("div");
  list.className = "document-list";
  const selectionBar = make("div"),
    selectButton = make("button", "삭제할 문서 선택"),
    deleteButton = make("button", "삭제");
  selectionBar.className = "library-selection-bar";
  deleteButton.className = "library-delete danger";
  deleteButton.hidden = true;
  deleteButton.disabled = true;
  selectionBar.append(selectButton, deleteButton);
  const path = make("p");
  path.className = "library-path";
  const presets = make("div");
  presets.className = "template-presets";
  panel.append(heading, search, filter, selectionBar, list, presets, path);
  source.append(panel);
  const original = [...source.children].filter((e) => e !== panel);
  setInterval(() => {
    if (!panel.hidden && !document.hidden) refresh();
  }, 10000);
  function showLibrary(show = true) {
    panel.hidden = !show;
    for (const e of original) e.hidden = show;
    if (show) {
      draw();
      refresh();
    }
    else {
      selecting = false;
      selectedIds.clear();
      updateSelection();
    }
  }
  libraryButton.onclick = () => showLibrary(panel.hidden);
  const back = make("button", "원본 입력");
  back.onclick = () => showLibrary(false);
  heading.after(back);
  function state() {
    let value;
    document.dispatchEvent(
      new CustomEvent("editor-document-request", {
        detail: (s) => (value = s),
      }),
    );
    return {
      ...value,
      title: title.value,
      documentId: currentId,
      documentKind: kind,
    };
  }
  async function request(url, data) {
    const r = await fetch(
        url,
        data
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(data),
            }
          : undefined,
      ),
      v = await r.json();
    if (!r.ok) throw Error(v.error || "저장 오류");
    return v;
  }
  function load(s) {
    document.dispatchEvent(
      new CustomEvent("editor-document-load", { detail: s }),
    );
    title.value = s.title || "";
    currentId = s.documentId || null;
    kind = s.documentKind || "document";
    (window.requestAnimationFrame || ((fn) => setTimeout(fn, 0)))(() =>
      document.dispatchEvent(new Event("editor-focus-start")),
    );
  }
  async function persist() {
    if (!ready || composing || window.EditorInput?.composing) return;
    clearTimeout(timer);
    const savedRevision = revision,
      s = state(),
      id = s.documentId,
      savedKind = s.documentKind;
    saving = saving
      .catch(() => {})
      .then(async () => {
        badge.textContent = "저장 중";
        await request("draft", s);
        if (revision === savedRevision) badge.textContent = "입력 휴식 후 임시 저장됨";
      })
      .catch((e) => {
        badge.textContent = "저장 실패 · " + e.message;
      });
    return saving;
  }
  function changed() {
    if (new URLSearchParams(location.search).has("memo")) return;
    revision++;
    if (!ready) return;
    if (composing) return;
    badge.textContent = "편집 중";
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (composing || !window.EditorInput?.quiet(5000)) {changed();return;}
      const run = () => { if (!composing && window.EditorInput?.quiet(5000)) persist(); };
      if ("requestIdleCallback" in window) window.requestIdleCallback(run, { timeout: 900 });
      else setTimeout(run, 0);
    }, 6000);
  }
  document.addEventListener("editor-content-changed", changed);
  $("source").addEventListener("input", changed);
  title.addEventListener("input", changed);
  window.addEventListener("pagehide", () => {
    if (!ready) return;
    const s = state();
    if (navigator.sendBeacon) {
      navigator.sendBeacon(
        "draft",
        new Blob([JSON.stringify(s)], { type: "application/json" }),
      );
    }
  });
  async function save(named = false, asTemplate = false) {
    try {
      if (!title.value.trim()) {
        title.focus();
        badge.textContent = "제목을 입력해 주세요";
        return;
      }
      const savedRevision = revision,
      s = state(),
        result = await request("library", {
          id: named || asTemplate ? null : currentId,
          title: title.value,
          kind: asTemplate ? "template" : "document",
          state: s,
          explicitSave: true,
        });
      const verified = await request(
        "document?id=" +
          encodeURIComponent(result.id) +
          (result.version
            ? "&version=" + encodeURIComponent(result.version)
            : ""),
      );
      if (JSON.stringify(verified.state) !== JSON.stringify(s))
        throw Error(
          "저장 후 본문 검증에 실패했습니다. 현재 내용을 보존해 주세요.",
        );
      if (!asTemplate) {
        currentId = result.id;
        kind = "document";
      }
      badge.textContent = asTemplate ? "양식 저장됨" : "문서 저장됨";
      await persist();
      badge.textContent = asTemplate
        ? "양식 저장·본문 검증 완료"
        : "문서 저장·본문 검증 완료";
      if (!panel.hidden) await refresh();
    } catch (e) {
      badge.textContent = e.message;
    }
  }
  const draftHistory = make("button", "임시저장 이력");
  draftHistory.title = "모든 PC의 공통 임시저장 이력";
  bar.insertBefore(draftHistory, badge);
  draftHistory.onclick = async () => {
    try {
      const data = await request("draft"),
        dlg = make("dialog");
      dlg.append(make("h2", "공통 임시저장 이력"));
      const versions = [data, ...(data.versions || [])];
      for (const v of versions) {
        if (!v.version) continue;
        const b = make("button", new Date(v.updated).toLocaleString("ko-KR"));
        b.onclick = async () => {
          const saved = await request(
            "draft?version=" + encodeURIComponent(v.version),
          );
          if (!saved.state) throw Error("임시저장을 찾지 못했습니다.");
          await persist();
          load(saved.state);
          changed();
          dlg.remove();
        };
        dlg.append(b);
      }
      const close = make("button", "닫기");
      close.onclick = () => dlg.remove();
      dlg.append(close);
      document.body.append(dlg);
      dlg.showModal?.();
    } catch (e) {
      badge.textContent = e.message;
    }
  };
  saveButton.onclick = () => save();
  saveAs.onclick = () => save(true);
  template.onclick = () => save(true, true);
  fresh.onclick = async () => {
    await persist();
    currentId = null;
    kind = "document";
    load({
      blocks: [],
      settings: state().settings,
      mode: "report",
      activeSteps: null,
      title: "",
      source: "",
    });
    changed();
    $("editor").querySelector(".insert-slot")?.focus();
  };
  function updateSelection() {
    selectButton.textContent = selecting ? "선택 취소" : "삭제할 문서 선택";
    selectButton.disabled = deleting;
    deleteButton.hidden = !selecting;
    deleteButton.disabled = deleting || selectedIds.size === 0;
    deleteButton.textContent = deleting ? "삭제 중" : `삭제 (${selectedIds.size})`;
  }
  selectButton.onclick = () => {
    selecting = !selecting;
    selectedIds.clear();
    draw();
  };
  deleteButton.onclick = async () => {
    if (deleting || !selectedIds.size) return;
    const selected = items.filter((item) => selectedIds.has(item.id));
    const ids = selected.map((item) => item.id);
    if (!ids.length) return;
    const names = selected.slice(0, 3).map((item) => `“${item.title}”`).join(", ");
    const extra = ids.length > 3 ? ` 외 ${ids.length - 3}건` : "";
    const message = `선택한 ${ids.length}건(${names}${extra})을 모든 PC의 문서함에서 삭제하시겠습니까? 이전 저장 버전도 함께 삭제됩니다.`;
    deleting = true;
    updateSelection();
    try {
      if (!(window.ui289Confirm ? await window.ui289Confirm(message) : window.confirm(message))) return;
      refreshSerial++;
      const result = await request("library-delete", { ids });
      const removed = new Set(result.deleted || []);
      items = items.filter((item) => !removed.has(item.id));
      if (removed.has(currentId)) {
        currentId = null;
        kind = "document";
        changed();
      }
      selectedIds.clear();
      selecting = false;
      badge.textContent = `문서함 ${removed.size}건 삭제됨`;
    } catch (e) {
      badge.textContent = e.message;
    } finally {
      deleting = false;
      draw();
      refresh();
    }
  };
  function draw() {
    const scroll = list.scrollTop;
    const visible = items.filter((i) => !filter.value || i.kind === filter.value);
    const visibleIds = new Set(visible.map((item) => item.id));
    for (const id of selectedIds) if (!visibleIds.has(id)) selectedIds.delete(id);
    list.replaceChildren();
    for (const item of visible) {
      const entry = make("div");
      entry.className = "library-entry";
      const row = make("button");
      row.className = "library-item";
      const name = make("strong", item.title),
        meta = make(
          "small",
          (item.kind === "template" ? "양식" : "문서") +
            " · " +
            new Date(item.updated).toLocaleString("ko-KR"),
        );
      row.append(name, meta);
      if (selecting) {
        entry.classList.add("library-entry-selecting");
        const check = make("input");
        check.type = "checkbox";
        check.className = "library-select-check";
        check.setAttribute("aria-label", item.title + " 선택");
        check.checked = selectedIds.has(item.id);
        row.setAttribute("aria-pressed", String(check.checked));
        check.disabled = deleting;
        row.disabled = deleting;
        const setSelected = (value) => {
          if (deleting) return;
          if (value) selectedIds.add(item.id);
          else selectedIds.delete(item.id);
          check.checked = value;
          row.setAttribute("aria-pressed", String(value));
          updateSelection();
        };
        check.onchange = () => setSelected(check.checked);
        row.onclick = () => setSelected(!check.checked);
        entry.append(check, row);
        list.append(entry);
        continue;
      }
      row.onclick = async () => {
        try {
          await persist();
          const data = await request(
            "document?id=" + encodeURIComponent(item.id),
          );
          const s = data.state;
          if (!s) return;
          if (item.kind === "template")
            load({
              ...s,
              title: item.title + " 사본",
              documentId: null,
              documentKind: "document",
            });
          else
            load({
              ...s,
              title: item.title,
              documentId: item.id,
              documentKind: item.kind,
            });
          changed();
          showLibrary(false);
        } catch (e) {
          badge.textContent = e.message;
        }
      };
      entry.append(row);
      if (item.versions) {
        const history = make("button", "이전 버전 (" + item.versions + ")");
        history.className = "library-history";
        history.onclick = async () => {
          const data = await request(
              "document?id=" + encodeURIComponent(item.id),
            ),
            dialog = make("dialog");
          dialog.append(make("h2", "이전 저장 버전"));
          for (const version of data.versions || []) {
            const button = make(
              "button",
              new Date(version.updated).toLocaleString("ko-KR") +
                " · " +
                version.title,
            );
            button.onclick = async () => {
              await persist();
              const saved = await request(
                "document?id=" +
                  encodeURIComponent(item.id) +
                  "&version=" +
                  encodeURIComponent(version.version),
              );
              load({
                ...saved.state,
                title: version.title + " 복구본",
                documentId: null,
              });
              changed();
              showLibrary(false);
              dialog.remove();
            };
            dialog.append(button);
          }
          const close = make("button", "닫기");
          close.onclick = () => dialog.remove();
          dialog.append(close);
          document.body.append(dialog);
          dialog.showModal?.();
        };
        entry.append(history);
      }
      list.append(entry);
    }
    if (!list.children.length)
      list.append(make("p", "저장된 문서가 없습니다."));
    list.scrollTop = scroll;
    updateSelection();
  }
  async function refresh() {
    if (deleting) return;
    const serial = ++refreshSerial;
    try {
      const data = await request(
        "library?q=" + encodeURIComponent(search.value),
      );
      if (serial !== refreshSerial || deleting) return;
      items = data.items || [];
      path.textContent = data.path ? "저장 위치: " + data.path : "";
      draw();
    } catch (e) {
      path.textContent = e.message;
    }
  }
  let queryTimer;
  search.oninput = () => {
    clearTimeout(queryTimer);
    selectedIds.clear();
    updateSelection();
    list.scrollTop = 0;
    queryTimer = setTimeout(refresh, 200);
  };
  filter.onchange = () => {
    selectedIds.clear();
    list.scrollTop = 0;
    draw();
  };
  for (const [name, mode, text] of [
    [
      "업무 보고",
      "report",
      "## 업무 보고\n\n### 추진 현황\n\n내용을 작성하세요.\n\n| 항목 | 진행 내용 | 일정 |\n| - | - | - |\n| 업무 | 내용 | 일정 |\n\n### 향후 계획\n\n계획을 작성하세요.",
    ],
    [
      "공문서",
      "official",
      "## 제목\n\n가. 추진 목적\n\n목적을 작성하세요.\n\n나. 주요 내용\n\n내용을 작성하세요.\n\n다. 협조 사항\n\n협조 사항을 작성하세요.",
    ],
    [
      "회의록",
      "report",
      "## 회의록\n\n회의 일시:\n\n참석자:\n\n### 안건\n\n안건을 작성하세요.\n\n| 결정 사항 | 담당자 | 기한 |\n| - | - | - |\n| 내용 | 담당 | 기한 |",
    ],
  ]) {
    const b = make("button", name);
    b.onclick = async () => {
      await persist();
      load({
        blocks: DocumentCodec.parse("", text, mode),
        mode,
        settings: state().settings,
        title: name,
        source: text,
        documentId: null,
      });
      changed();
      showLibrary(false);
    };
    presets.append(b);
  }
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      save();
    }
  });
  if (!new URLSearchParams(location.search).has("memo"))
    request("draft")
      .then((data) => {
        if (revision === 0 && data.state) load(data.state);
        ready = true;
        badge.textContent = data.state ? "이전 편집 복원됨" : "자동 저장 준비";
        if (revision) persist();
      })
      .catch((e) => {
        ready = true;
        badge.textContent = "자동 저장 연결 실패 · " + e.message;
      });
})();
