(() => {
  "use strict";
  const $ = (id) => document.getElementById(id),
    editor = $("editor"),
    mm = 96 / 25.4,
    defaults = {
      width: 210,
      height: 297,
      top: 20,
      bottom: 15,
      left: 20,
      right: 20,
      header: 5,
      footer: 15,
      gutter: 0,
      binding: "normal",
      grid: "none",
      gridLines: 40,
      gridChars: 40,
    };
  let setup = { ...defaults },
    mode = "continuous",
    tableMode = "split",
    current = 1,
    pageMap = [],
    busy = false,
    timer = null;
  const node = (tag, text) => {
      const e = document.createElement(tag);
      if (text) e.textContent = text;
      return e;
    },
    getState = () => {
      let s;
      document.dispatchEvent(
        new CustomEvent("editor-document-request", { detail: (v) => (s = v) }),
      );
      return s;
    };
  const group = node("span");
  group.className = "page-view-controls";
  const view = node("select");
  view.setAttribute("aria-label", "문서 보기");
  view.append(
    new Option("연속 보기", "continuous"),
    new Option("A4 페이지 보기", "pages"),
  );
  const tables = node("select");
  tables.setAttribute("aria-label", "표의 페이지 나눔");
  tables.append(
    new Option("표 행 나눔 · 제목 반복", "split"),
    new Option("표를 다음 페이지로", "keep"),
  );
  const settings = node("button", "편집 용지 F7"),
    fullscreen = node("button", "편집 영역 확대"),
    prev = node("button", "‹"),
    next = node("button", "›"),
    count = node("span");
  prev.title = "이전 페이지 (Page Up)";
  next.title = "다음 페이지 (Page Down)";
  count.className = "page-count";
  group.append(view, tables, settings, prev, count, next, fullscreen);
  document.querySelector(".shell-context").append(group);
  function persist() {
    document.dispatchEvent(
      new CustomEvent("editor-options-update", {
        detail: {
          page: { ...setup },
          view: { mode, tableMode, currentPage: current },
        },
      }),
    );
  }
  view.onchange = () => {
    mode = view.value;
    persist();
  };
  tables.onchange = () => {
    tableMode = tables.value;
    persist();
  };
  settings.onclick = showPageSetup;
  fullscreen.onclick = () => {
    document.body.classList.toggle("document-fullscreen");
    fullscreen.textContent = document.body.classList.contains(
      "document-fullscreen",
    )
      ? "패널 다시 표시"
      : "편집 영역 확대";
    schedule();
  };
  function bookmark() {
    if(editor.querySelector(".image-box.active,.cell-picked"))return {nonText:true};
    if (window.EditorDOM?.selection) return { full: EditorDOM.selection() };
    const sel = window.getSelection();
    if (!sel?.rangeCount || !editor.contains(sel.anchorNode)) return null;
    const range = sel.getRangeAt(0),
      host = (
        range.startContainer.nodeType === 1
          ? range.startContainer
          : range.startContainer.parentElement
      ).closest(".doc-text,td");
    if (!host) return null;
    const r = range.cloneRange();
    r.selectNodeContents(host);
    r.setEnd(range.startContainer, range.startOffset);
    const b = host.closest(".doc-block");
    return {
      id: b.dataset.id,
      key:
        host.tagName === "TD"
          ? EditorDOM.row(host) + ":" + EditorDOM.col(host)
          : null,
      offset: r.toString().length,
    };
  }
  function pointAt(host, offset) {
    const walker = document.createTreeWalker(host, 4);
    let n,
      left = offset;
    while ((n = walker.nextNode())) {
      if (n.parentElement.closest("[data-pagination],[data-repeat]")) continue;
      if (left <= n.length) return [n, left];
      left -= n.length;
    }
    return [host, host.childNodes.length];
  }
  function restoreCaret(point) {
    if (!point || point.nonText) return;
    if (point.full) {
      EditorDOM.selectPoint(point.full.a, point.full.f);
      return;
    }
    const b = editor.querySelector('[data-id="' + point.id + '"]');
    if (!b) return;
    const host = point.key
      ? EditorDOM.cell(b, ...point.key.split(":").map(Number))
      : b.querySelector(".doc-text");
    if (!host) return;
    if (host.tagName === "TD") host.closest(".table-content").focus();
    else host.focus();
    const range = document.createRange();
    range.setStart(...pointAt(host, point.offset));
    range.collapse(true);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }
  function strip() {
    for (const area of editor.querySelectorAll(".table-content")) {
      const ts = [...area.querySelectorAll(":scope > table")];
      if (ts.length > 1) {
        const base = ts[0],
          body = base.tBodies[0] || base.createTBody();
        for (const t of ts.slice(1)) {
          for (const r of [...t.rows])
            if (!r.hasAttribute("data-repeat")) body.append(r);
          t.remove();
        }
      }
    }
    for (const n of editor.querySelectorAll("[data-pagination],[data-repeat]"))
      n.remove();
    for (const td of editor.querySelectorAll("td[data-part]")) {
      if (!td.isConnected) continue;
      const b = td.closest(".doc-block"),
        r = EditorDOM.row(td),
        c = EditorDOM.col(td),
        same = EditorDOM.cells(b).filter(
          (x) => EditorDOM.row(x) === r && EditorDOM.col(x) === c,
        );
      if (same[0] !== td) continue;
      for (const part of same.slice(1)) {
        while (part.firstChild) td.append(part.firstChild);
        const row = part.parentElement;
        part.remove();
        if (!row.cells.length) row.remove();
      }
      td.removeAttribute("data-part");
    }
    for (const r of editor.querySelectorAll("tr[data-row-part]")) {
      r.style.height = r.dataset.originalHeight || "";
      r.removeAttribute("data-row-part");
    }
  }
  function offsetTop(el) {
    return el.getBoundingClientRect().top - editor.getBoundingClientRect().top;
  }
  function gap(height) {
    const g = node("div");
    g.dataset.pagination = "gap";
    g.className = "page-flow-gap";
    g.contentEditable = "false";
    g.style.height = Math.max(0, height) + "px";
    return g;
  }
  function geometry(y) {
    const h = setup.height * mm,
      top = setup.top * mm,
      bottom = setup.bottom * mm,
      space = 24,
      index = Math.max(0, Math.floor(y / (h + space)));
    return {
      index,
      top: index * (h + space) + top,
      bottom: index * (h + space) + h - bottom,
      nextTop: (index + 1) * (h + space) + top,
    };
  }
  function newPagePoint(y, point) {
    const g = geometry(y);
    pageMap[g.index] = pageMap[g.index] || point;
  }
  function textLines(host) {
    if (!document.createRange().getBoundingClientRect) return [];
    const chars = [];
    const walker = document.createTreeWalker(host, 4);
    let n,
      offset = 0,
      lastTop = null;
    while ((n = walker.nextNode())) {
      if (n.parentElement.closest("[data-pagination]")) continue;
      for (let i = 0; i < n.length; i++) {
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + 1);
        const rect = r.getBoundingClientRect();
        if (
          rect.height &&
          rect.width &&
          (lastTop === null ||
            Math.abs(rect.top - lastTop) > Math.max(3, rect.height * 0.45))
        ) {
          chars.push({
            offset: offset + i,
            top: rect.top - editor.getBoundingClientRect().top,
            bottom: rect.bottom - editor.getBoundingClientRect().top,
          });
          lastTop = rect.top;
        }
      }
      offset += n.length;
    }
    return chars;
  }
  function splitParagraph(block) {
    const text = block.querySelector(".doc-text");
    if (!text) return;
    const lines = textLines(text),
      plans = [];
    let shift = 0;
    for (const line of lines) {
      let y = line.top + shift,
        g = geometry(y);
      if (y < g.top) {
        const extra = g.top - y;
        plans.push({ offset: line.offset, height: extra });
        shift += extra;
        y += extra;
        g = geometry(y);
      }
      if (line.bottom + shift > g.bottom) {
        const extra = g.nextTop - y;
        plans.push({ offset: line.offset, height: extra });
        shift += extra;
        y += extra;
      }
      newPagePoint(y, { id: block.dataset.id, offset: line.offset });
    }
    for (const p of plans.reverse()) {
      const r = document.createRange();
      r.setStart(...pointAt(text, p.offset));
      r.collapse(true);
      const g = node("span");
      g.dataset.pagination = "paragraph";
      g.className = "paragraph-page-gap";
      g.contentEditable = "false";
      g.style.height = p.height + "px";
      r.insertNode(g);
    }
  }
  function fragmentCell(td, start, end) {
    const copy = td.cloneNode(false),
      r = document.createRange();
    r.setStart(...pointAt(td, start));
    r.setEnd(...pointAt(td, end));
    copy.append(r.cloneContents());
    copy.dataset.part = "1";
    copy.querySelectorAll(".column-grip").forEach((n) => n.remove());
    return copy;
  }
  function splitTables(block, model) {
    const area = block.querySelector(".table-content"),
      table = area?.querySelector("table");
    if (!table) return;
    const rows = [...table.rows].filter((r) => !r.hasAttribute("data-repeat"));
    if (!rows.length) return;
    const headers = [];
    for (let i = 0; i < rows.length; i++) {
      if (
        (i === 0 && model.tableOptions?.header !== false) ||
        model.headerRows?.includes(i)
      )
        headers.push(rows[i]);
      else break;
    }
    const headerHeight = headers.reduce(
        (n, r) => n + r.getBoundingClientRect().height,
        0,
      ),
      usable = (setup.height - setup.top - setup.bottom) * mm;
    const total = table.getBoundingClientRect().height,
      firstY = offsetTop(table),
      g0 = geometry(firstY);
    if (tableMode === "keep" && total <= usable && firstY + total > g0.bottom) {
      table.before(gap(g0.nextTop - firstY));
      newPagePoint(g0.nextTop, { id: model.id, key: "0:0", offset: 0 });
      return;
    }
    let y = firstY,
      fragment = table.cloneNode(false),
      body = node("tbody");
    const cols = table.querySelector("colgroup");
    if (cols) fragment.append(cols.cloneNode(true));
    fragment.append(body);
    const pieces = [];
    function startFragment() {
      pieces.push(fragment);
      fragment = table.cloneNode(false);
      if (cols) fragment.append(cols.cloneNode(true));
      body = node("tbody");
      fragment.append(body);
    }
    function nextPage() {
      const g = geometry(y);
      pieces.push(fragment, gap(g.nextTop - y));
      fragment = table.cloneNode(false);
      if (cols) fragment.append(cols.cloneNode(true));
      body = node("tbody");
      fragment.append(body);
      y = g.nextTop;
      for (const h of headers) {
        const repeat = h.cloneNode(true);
        repeat.dataset.repeat = "1";
        repeat.contentEditable = "false";
        repeat.querySelectorAll(".column-grip").forEach((n) => n.remove());
        body.append(repeat);
      }
      y += headerHeight;
    }
    for (const row of rows) {
      const h = row.getBoundingClientRect().height,
        r = +(row.cells[0]?.dataset.cellRow ?? row.rowIndex);
      let g = geometry(y);
      if (y + h > g.bottom && body.rows.length && h <= usable - headerHeight)
        nextPage();
      g = geometry(y);
      if (h > usable - headerHeight && row.cells.length) {
        const cells = [...row.cells],
          lengths = cells.map((td) => EditorDOM.readText(td).length);
        let starts = cells.map(() => 0),
          remaining = h;
        while (remaining > 0) {
          g = geometry(y);
          let available = g.bottom - y;
          if (available < 18) {
            nextPage();
            g = geometry(y);
            available = g.bottom - y;
          }
          const fraction = Math.min(1, available / remaining),
            part = row.cloneNode(false);
          part.dataset.rowPart = "1";
          part.dataset.originalHeight = row.style.height || "";
          cells.forEach((td, i) => {
            const end =
              fraction === 1
                ? lengths[i]
                : Math.max(
                    starts[i],
                    Math.min(
                      lengths[i],
                      starts[i] +
                        Math.max(
                          1,
                          Math.floor((lengths[i] - starts[i]) * fraction),
                        ),
                    ),
                  );
            part.append(fragmentCell(td, starts[i], end));
            starts[i] = end;
          });
          part.style.height = Math.min(remaining, available) + "px";
          body.append(part);
          newPagePoint(y, { id: model.id, key: r + ":0", offset: 0 });
          y += Math.min(remaining, available);
          remaining -= available;
          if (remaining > 0) nextPage();
        }
        continue;
      }
      body.append(row);
      newPagePoint(y, { id: model.id, key: r + ":0", offset: 0 });
      y += h;
    }
    pieces.push(fragment);
    area.replaceChildren(...pieces);
  }
  function layout() {
    if (busy || !editor.isConnected) return;
    if(window.EditorInput?.composing){schedule();return;}
    const scrollWrap=editor.closest(".paper-wrap"), scrollPos=scrollWrap&&[scrollWrap.scrollLeft,scrollWrap.scrollTop];
    busy = true;
    document.dispatchEvent(new Event("editor-layout-start"));
    const point = bookmark();
    try {
      strip();
      editor.classList.toggle("paged-document", mode === "pages");
      editor.style.width = setup.width * mm + "px";
      editor.style.padding =
        setup.top * mm +
        "px " +
        setup.right * mm +
        "px " +
        setup.bottom * mm +
        "px " +
        setup.left * mm +
        "px";
      window.ui289SetVisible(tables,mode==='pages');prev.hidden=next.hidden=count.hidden=mode!=='pages';
      if (mode !== "pages") {
        editor.style.minHeight = "450px";
        restoreCaret(point);
        document.dispatchEvent(new Event("editor-layout-ready"));
        return;
      }
      const state = getState();
      pageMap = [];
      for (const block of editor.querySelectorAll(":scope > .doc-block")) {
        const model = state.blocks.find((b) => b.id === block.dataset.id);
        if (!model) continue;
        let y = offsetTop(block),
          g = geometry(y);
        if (
          model.pageBreakBefore ||
          y >= g.bottom ||
          (model.style?.keepWithNext &&
            (() => {
              let next = block.nextElementSibling;
              while (next && !next.matches(".doc-block"))
                next = next.nextElementSibling;
              return (
                next &&
                y +
                  block.getBoundingClientRect().height +
                  next.getBoundingClientRect().height >
                  g.bottom
              );
            })())
        ) {
          const target =
            model.pageBreakBefore && y <= g.bottom ? g.nextTop : g.nextTop;
          block.before(gap(target - y));
          y = offsetTop(block);
        }
        newPagePoint(y, { id: model.id, offset: 0 });
        if (model.kind === "table") splitTables(block, model);
        else if (model.kind !== "image") splitParagraph(block);
      }
      const contentBottom = Math.max(
        setup.top * mm,
        ...[...editor.querySelectorAll(":scope > .doc-block")].map(
          (b) => offsetTop(b) + b.getBoundingClientRect().height,
        ),
      );
      const pages = Math.max(1, geometry(contentBottom).index + 1);
      for (let p = 0; p < pages; p++) {
        if (p) {
          const band = node("div");
          band.dataset.pagination = "band";
          band.className = "document-page-band";
          band.contentEditable = "false";
          band.style.top = p * (setup.height * mm + 24) - 24 + "px";
          band.style.height = "24px";
          editor.append(band);
        }
        const label = node("span");
        label.dataset.pagination = "number";
        label.className = "document-page-number";
        label.dataset.label = p + 1 + " / " + pages;
        label.style.top =
          p * (setup.height * mm + 24) +
          (setup.height - setup.bottom / 2) * mm +
          "px";
        editor.append(label);
      }
      editor.style.minHeight =
        pages * setup.height * mm + (pages - 1) * 24 + "px";
      current = Math.max(1, Math.min(pages, current));
      count.textContent = current + " / " + pages + "페이지";
      editor.dataset.pageCount = pages;
      restoreCaret(point);
      document.dispatchEvent(new Event("editor-layout-ready"));
    } finally {
      busy = false;
      document.dispatchEvent(new Event("editor-layout-finished"));
      if(scrollPos){scrollWrap.scrollLeft=scrollPos[0];scrollWrap.scrollTop=scrollPos[1];}
    }
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if(window.EditorInput&&!EditorInput.quiet(900)){schedule();return;}
      if (window.requestAnimationFrame) requestAnimationFrame(layout);
      else layout();
    }, 950);
  }
  function go(delta) {
    if (mode !== "pages") return;
    const total = +editor.dataset.pageCount || 1;
    current = Math.max(1, Math.min(total, current + delta));
    const point = pageMap[current - 1];
    if (point)
      document.dispatchEvent(
        new CustomEvent("editor-focus-position", { detail: point }),
      );
    const wrap = editor.closest(".paper-wrap");
    if (wrap) wrap.scrollTop = (current - 1) * (setup.height * mm + 24);
    count.textContent = current + " / " + total + "페이지";
  }
  prev.onclick = () => go(-1);
  next.onclick = () => go(1);
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "F7") {
        e.preventDefault();
        e.stopImmediatePropagation();
        showPageSetup();
      } else if (
        mode === "pages" &&
        ["PageUp", "PageDown"].includes(e.key) &&
        !e.target.closest("input,textarea,select,dialog")
      ) {
        e.preventDefault();
        go(e.key === "PageUp" ? -1 : 1);
      } else if (
        e.key === "Escape" &&
        document.body.classList.contains("document-fullscreen")
      ) {
        document.body.classList.remove("document-fullscreen");
        fullscreen.textContent = "편집 영역 확대";
        schedule();
      }
    },
    true,
  );
  function showPageSetup() {
    if (document.getElementById("pageSetupDialog")) return;
    const d = node("dialog");
    d.id = "pageSetupDialog";
    d.className = "page-setup-dialog";
    d.innerHTML =
      '<h2>편집 용지</h2><div class="page-settings-tabs"><button type="button" data-tab="basic" aria-selected="true">기본</button><button type="button" data-tab="grid">줄 격자</button></div><div data-setup-pane="basic"><fieldset><legend>용지 종류</legend><label>종류 <select id="paperPreset"><option value="A4">기안문_A4</option><option value="A5">A5</option><option value="B5">B5</option><option value="Letter">Letter</option><option value="custom">사용자 지정</option></select></label><div class="page-settings-row"><label>폭 <input data-page="width" type="number"> mm</label><label>길이 <input data-page="height" type="number"> mm</label></div></fieldset><div class="page-settings-row"><fieldset><legend>용지 방향</legend><button type="button" data-orientation="portrait" class="paper-direction">▯<span>세로</span></button><button type="button" data-orientation="landscape" class="paper-direction">▭<span>가로</span></button></fieldset><fieldset><legend>제본</legend><label><select data-page="binding"><option value="normal">한쪽</option><option value="mirror">맞쪽</option><option value="top">위로</option></select></label></fieldset></div><fieldset><legend>용지 여백</legend><div class="page-margin-diagram"><label class="margin-top">위쪽 <input data-page="top" type="number"> mm</label><label class="margin-header">머리말 <input data-page="header" type="number"> mm</label><label class="margin-left">왼쪽 <input data-page="left" type="number"> mm</label><div class="paper-preview"><div class="paper-preview-content"></div></div><label class="margin-right">오른쪽 <input data-page="right" type="number"> mm</label><label class="margin-gutter">제본 <input data-page="gutter" type="number"> mm</label><label class="margin-footer">꼬리말 <input data-page="footer" type="number"> mm</label><label class="margin-bottom">아래쪽 <input data-page="bottom" type="number"> mm</label></div></fieldset></div><div data-setup-pane="grid" hidden><fieldset><legend>줄 격자</legend><label>종류 <select data-page="grid"><option value="none">격자 사용 안 함</option><option value="lines">줄 격자</option><option value="both">글자·줄 격자</option></select></label><label>쪽당 줄 수 <input data-page="gridLines" type="number" min="1" max="120"></label><label>줄당 글자 수 <input data-page="gridChars" type="number" min="1" max="120"></label></fieldset></div><div class="page-setup-footer"><span>적용 범위: 문서 전체</span><span id="pageSetupError" role="status"></span><button id="pageSetupApply">설정</button><button id="pageSetupCancel">취소</button></div>';
    document.body.append(d);
    const savedRow = node("div");
    savedRow.className = "paper-preset-row";
    const saved = node("select"),
      name = node("input"),
      save = node("button", "용지 양식 저장");
    saved.setAttribute("aria-label", "공유 용지 양식");
    name.placeholder = "용지 양식 이름";
    saved.append(new Option("공유 용지 양식 선택", ""));
    savedRow.append(saved, name, save);
    d.querySelector("h2").after(savedRow);
    let presets = [];
    async function refreshPresets() {
      const r = await fetch("paper-presets"),
        v = await r.json();
      presets = v.presets || [];
      saved.replaceChildren(new Option("공유 용지 양식 선택", ""));
      presets.forEach((p, i) => saved.append(new Option(p.name, String(i))));
    }
    saved.onchange = () => {
      const p = presets[+saved.value];
      if (saved.value === "" || !p) return;
      for (const input of d.querySelectorAll("[data-page]"))
        if (p.page[input.dataset.page] !== undefined)
          input.value = p.page[input.dataset.page];
      preview();
    };
    save.onclick = async () => {
      try {
        const page = {};
        for (const input of d.querySelectorAll("[data-page]"))
          page[input.dataset.page] =
            input.type === "number" ? +input.value : input.value;
        const r = await fetch("paper-presets", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: name.value, page }),
          }),
          v = await r.json();
        if (!r.ok) throw Error(v.error);
        await refreshPresets();
        d.querySelector("#pageSetupError").textContent =
          "공유 용지 양식 저장됨";
      } catch (e) {
        d.querySelector("#pageSetupError").textContent = e.message;
      }
    };
    refreshPresets().catch(() => {});
    for (const input of d.querySelectorAll("[data-page]")) {
      input.value = setup[input.dataset.page];
      if (input.type === "number") {
        input.step = ".1";
        if (!input.min) input.min = "0";
        if (!input.max) input.max = "1000";
      }
    }
    function preview() {
      const w = +d.querySelector("[data-page=width]").value || 210,
        h = +d.querySelector("[data-page=height]").value || 297,
        box = d.querySelector(".paper-preview");
      box.style.aspectRatio = w + "/" + h;
      const inside = d.querySelector(".paper-preview-content");
      for (const side of ["top", "bottom", "left", "right"])
        inside.style[side] =
          (+d.querySelector("[data-page=" + side + "]").value /
            (side === "top" || side === "bottom" ? h : w)) *
            100 +
          "%";
    }
    d.oninput = preview;
    d.querySelector("#paperPreset").onchange = (e) => {
      const sizes = {
          A4: [210, 297],
          A5: [148, 210],
          B5: [182, 257],
          Letter: [215.9, 279.4],
        },
        s = sizes[e.target.value];
      if (s) {
        d.querySelector("[data-page=width]").value = s[0];
        d.querySelector("[data-page=height]").value = s[1];
        preview();
      }
    };
    for (const b of d.querySelectorAll("[data-orientation]"))
      b.onclick = () => {
        const w = d.querySelector("[data-page=width]"),
          h = d.querySelector("[data-page=height]"),
          min = Math.min(+w.value, +h.value),
          max = Math.max(+w.value, +h.value);
        w.value = b.dataset.orientation === "portrait" ? min : max;
        h.value = b.dataset.orientation === "portrait" ? max : min;
        preview();
      };
    for (const b of d.querySelectorAll("[data-tab]"))
      b.onclick = () => {
        d.querySelectorAll("[data-tab]").forEach((x) =>
          x.setAttribute("aria-selected", String(x === b)),
        );
        d.querySelectorAll("[data-setup-pane]").forEach(
          (x) => (x.hidden = x.dataset.setupPane !== b.dataset.tab),
        );
      };
    d.querySelector("#pageSetupCancel").onclick = () => d.remove();
    d.addEventListener("cancel", () => d.remove());
    d.querySelector("#pageSetupApply").onclick = () => {
      const next = {};
      for (const input of d.querySelectorAll("[data-page]"))
        next[input.dataset.page] =
          input.type === "number" ? +input.value : input.value;
      if (
        next.width < 50 ||
        next.height < 50 ||
        next.left + next.right + next.gutter >= next.width - 10 ||
        next.top + next.bottom >= next.height - 10
      ) {
        d.querySelector("#pageSetupError").textContent =
          "용지 안에 본문 영역이 남도록 여백을 줄여 주세요.";
        return;
      }
      setup = next;
      d.remove();
      persist();
    };
    preview();
    d.showModal();
  }
  document.addEventListener("editor-options-restored", (e) => {
    setup = { ...defaults, ...e.detail.page };
    mode = e.detail.view?.mode || "continuous";
    tableMode = e.detail.view?.tableMode || "split";
    current = e.detail.view?.currentPage || current;
    view.value = mode;
    tables.value = tableMode;
    schedule();
  });
  document.addEventListener("editor-content-changed", schedule);
  window.addEventListener("resize", schedule);
  document.fonts?.ready.then(schedule);
  schedule();
  window.EditorPages = {
    layout,
    setMode(value){mode=value==='pages'?'pages':'continuous';view.value=mode;layout();},
    metrics(){return {width:setup.width*mm,height:setup.height*mm,pitch:setup.height*mm+24,count:mode==='pages'?Math.max(1,+editor.dataset.pageCount||1):1};},
    setup: () => ({ ...setup }),
    showPageSetup,
    mode: () => mode,
  };
})();
