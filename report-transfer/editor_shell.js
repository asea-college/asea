(() => {
  "use strict";
  const $ = (id) => document.getElementById(id),
    control = (id) => $(id).closest(".ui289-select") || $(id),
    ns = "http://www.w3.org/2000/svg";
  const paths = {
    search: "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M15 15l7 7",
    undo: "M9 5 4 10l5 5 M4 10h10a6 6 0 0 1 0 12",
    redo: "m15 5 5 5-5 5 M20 10H10a6 6 0 0 0 0 12",
    bold: "M7 4h7a4 4 0 0 1 0 8H7z M7 12h8a4 4 0 0 1 0 8H7z",
    italic: "M10 4h9 M5 20h9 M15 4 9 20",
    underline: "M6 4v8a6 6 0 0 0 12 0V4 M4 22h16",
    strike: "M18 7c-2-5-12-4-12 1 0 3 12 4 12 8 0 5-11 6-13 1 M3 12h18",
    left: "M4 5h17 M4 10h11 M4 15h17 M4 20h11",
    center: "M3 5h18 M7 10h10 M3 15h18 M7 20h10",
    right: "M3 5h17 M9 10h11 M3 15h17 M9 20h11",
    justify: "M3 5h18 M3 10h18 M3 15h18 M3 20h18",
    table: "M3 4h18v17H3z M3 10h18 M3 15h18 M9 4v17 M15 4v17",
    image: "M3 4h18v16H3z M3 16l5-5 5 5 4-4 4 4 M16 8h.01",
    link: "m10 14 4-4 M8 16l-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0 M16 8l2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0",
    indent: "M10 5h11 M10 10h11 M10 15h11 M10 20h11 M2 8l4 4-4 4",
    outdent: "M10 5h11 M10 10h11 M10 15h11 M10 20h11 M6 8l-4 4 4 4",
    width:
      "M3 12h18 M6 9l-3 3 3 3 M18 9l3 3-3 3 M3 4v3 M21 4v3 M3 17v3 M21 17v3",
    height:
      "M12 3v18 M9 6l3-3 3 3 M9 18l3 3 3-3 M4 3h3 M17 3h3 M4 21h3 M17 21h3",
    middle: "M4 4h16v16H4z M7 11h10 M7 14h10",
    top: "M4 4h16v16H4z M7 7h10 M7 10h10",
    bottom: "M4 4h16v16H4z M7 14h10 M7 17h10",
    rows: "M3 4h18v17H3z M3 10h18 M3 15h18 M6 2v4 M18 2v4 M6 19v4 M18 19v4",
    columns: "M3 4h18v17H3z M9 4v17 M15 4v17 M1 8h4 M19 8h4 M1 17h4 M19 17h4",
    addrow: "M3 4h18v14H3z M3 10h18 M9 4v14 M15 4v14 M15 22h8 M19 18v8",
    delrow: "M3 4h18v14H3z M3 10h18 M9 4v14 M15 4v14 M15 22h8",
    addcol: "M3 4h14v17H3z M3 10h14 M3 15h14 M9 4v17 M21 8v8 M17 12h8",
    delcol: "M3 4h14v17H3z M3 10h14 M3 15h14 M9 4v17 M18 12h7",
    none: "M3 4h18v17H3z M1 24 24 1",
    dotted: "M3 4h18v17H3z",
    solid: "M3 4h18v17H3z",
    double: "M2 3h20v19H2z M5 6h14v13H5z",
    header: "M3 4h18v17H3z M3 10h18 M3 7h18",
    total: "M18 4H5l7 8-7 8h13",
    lock: "M7 10V7a5 5 0 0 1 10 0v3 M5 10h14v11H5z M12 14v3",
    doc: "M5 2h10l5 5v15H5z M14 2v6h6 M8 12h9 M8 16h9",
    copy: "M9 7h12v15H9z M5 17H2V2h13v3",
    code: "m8 6-6 6 6 6 M16 6l6 6-6 6 M14 3l-4 18",
    color: "m5 17 7-14 7 14 M8 12h8 M3 22h18",
    fill: "m9 3 10 10-8 8L1 11 9 3 M3 22h19 M20 13s-5 6-2 7 5-2 2-7",
    list: "M9 5h12 M9 12h12 M9 19h12 M3 4v3 M2 11h3l-3 3h3 M2 18h3v3H2",
    bullet: "M9 5h12 M9 12h12 M9 19h12 M3 5h.01 M3 12h.01 M3 19h.01",
    refresh:
      "M20 8a8 8 0 0 0-14-3L3 8 M3 3v5h5 M4 16a8 8 0 0 0 14 3l3-3 M21 21v-5h-5",
    minus: "M5 12h14",
    plus: "M5 12h14 M12 5v14",
  };
  function icon(name) {
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 26 26");
    svg.setAttribute("class", "shell-icon");
    svg.setAttribute("aria-hidden", "true");
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", paths[name] || paths.table);
    if (name === "dotted") p.setAttribute("stroke-dasharray", "2 2");
    svg.append(p);
    return svg;
  }
  function node(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  }
  function decorate(button, key, label) {
    button.replaceChildren(icon(key), node("span", "", label));
    button.classList.add("ribbon-button");
    button.title = label;
    button.setAttribute("aria-label", label);
    return button;
  }
  function action(key, label, command) {
    const button = decorate(node("button"), key, label);
    button.type = "button";
    button.onmousedown = (e) => e.preventDefault();
    button.onclick = () =>
      document.dispatchEvent(
        new CustomEvent("editor-shell-command", { detail: command }),
      );
    return button;
  }
  function existing(id, key, label) {
    return decorate($(id), key, label);
  }
  function group(row, ...els) {
    const g = node("div", "ribbon-group");
    g.append(...els);
    row.append(g);
  }
  const header = document.querySelector("header");
  header.className = "shell-header";
  header
    .querySelector("h1")
    .replaceChildren(icon("doc"), document.createTextNode("문서·표 편집기"));
  const actions = node("div", "shell-actions");
  for (const [id, key, label] of [
    ["copy", "copy", "기안문 형식 복사"],
    ["copyCK", "code", "학사정보 형식 복사"],
  ]) {
    const b = $(id);
    b.replaceChildren(icon(key), node("span", "", label));
    actions.append(b);
  }
  header.append(actions);
  const ribbon = node("div", "shell-ribbon"),
    row1 = node("div", "ribbon-row"),
    row2 = node("div", "ribbon-row");
  ribbon.append(row1, row2);
  header.after(ribbon);
  group(
    row1,
    existing("undo", "undo", "실행 취소"),
    existing("redo", "redo", "다시 실행"),
    action("search", "찾기·바꾸기", { type: "findReplace" }),
  );
  group(
    row1,
    ...[
      ["bold", "굵게"],
      ["italic", "기울임"],
      ["underline", "밑줄"],
      ["strike", "취소선"],
    ].map(([key, label]) => action(key, label, { type: "format", key })),
  );
  const face = node("label", "ribbon-field"),
    font = node("select");
  font.id = "fontFamily";
  font.setAttribute("aria-label", "글꼴");
  for (const f of ["휴먼명조", "Pretendard", "맑은 고딕", "바탕", "굴림"])
    font.append(new Option(f, f));
  fetch("fonts")
    .then((r) => r.json())
    .then((data) => {
      const current = font.value;
      for (const name of data.fonts || [])
        if (![...font.options].some((o) => o.value === name))
          font.append(new Option(name, name));
      font.value = current;
      font.title = "이 PC에 설치된 글꼴 · 검색하여 선택";
    })
    .catch(() => {});
  font.onchange = () =>
    document.dispatchEvent(
      new CustomEvent("editor-shell-command", {
        detail: { type: "inlineStyle", style: { fontFamily: font.value } },
      }),
    );
  face.append(font, node("span", "", "글꼴"));
  const size = node("label", "ribbon-field");
  size.append($("fontSize"), node("span", "", "크기"));
  group(row1, face, size);
  group(
    row1,
    action("color", "글자색", { type: "textColor" }),
    action("fill", "배경색", { type: "textBackground" }),
  );
  const colorHistory = node("span", "recent-color-strip");
  row1.lastChild.append(colorHistory);
  const pairHistory = node("span", "color-pair-strip"),
    pairSave = node("button");
  pairSave.className = "pair-save";
  pairSave.append(icon("plus"));
  pairSave.title = "선택 글자의 글자색·배경색 조합 저장";
  pairSave.setAttribute("aria-label", pairSave.title);
  pairSave.onmousedown = (e) => e.preventDefault();
  pairSave.onclick = () =>
    document.dispatchEvent(
      new CustomEvent("editor-shell-command", {
        detail: { type: "saveColorPair" },
      }),
    );
  row1.lastChild.append(pairHistory, pairSave);
  document.addEventListener("editor-color-pairs", (e) => {
    pairHistory.replaceChildren();
    for (const pair of e.detail.slice(0, 6)) {
      const b = node("button", "color-pair", "Aa");
      b.style.setProperty("color", pair.color, "important");
      b.style.setProperty(
        "background",
        pair.background === "transparent" ? "#ffffff" : pair.background,
        "important",
      );
      b.title = "글자 " + pair.color + " / 배경 " + pair.background;
      b.onmousedown = (e) => e.preventDefault();
      b.onclick = () =>
        document.dispatchEvent(
          new CustomEvent("editor-shell-command", {
            detail: { type: "applyColorPair", pair },
          }),
        );
      pairHistory.append(b);
    }
  });
  document.addEventListener("editor-recent-colors", (e) => {
    colorHistory.replaceChildren();
    for (const entry of e.detail.slice(0, 6)) {
      const b = node("button");
      b.className = "recent-color";
      b.style.background = entry.color;
      b.title = (entry.key === "color" ? "글자색 " : "강조색 ") + entry.color;
      b.setAttribute("aria-label", b.title);
      b.onmousedown = (e) => e.preventDefault();
      b.onclick = () =>
        document.dispatchEvent(
          new CustomEvent("editor-shell-command", {
            detail: { type: "applyColor", key: entry.key, value: entry.color },
          }),
        );
      colorHistory.append(b);
    }
  });
  const hiddenActions = node("div");
  hiddenActions.hidden = true;
  hiddenActions.append($("down"), $("up"));
  document.body.append(hiddenActions);
  group(
    row1,
    existing("cellLeft", "left", "왼쪽 정렬"),
    existing("cellCenter", "center", "가운데 정렬"),
    existing("cellRight", "right", "오른쪽 정렬"),
    action("justify", "양쪽 정렬", { type: "align", value: "justify" }),
  );
  group(
    row2,
    action("table", "표 삽입", { type: "insertTable" }),
    action("image", "이미지 삽입", { type: "insertImage" }),
    action("link", "링크 삽입", { type: "insertLink" }),
  );
  group(
    row2,
    existing("selectRows", "rows", "행 선택"),
    existing("selectColumns", "columns", "열 선택"),
    action("addrow", "행 추가", { type: "addRow" }),
    action("delrow", "행 삭제", { type: "deleteRow" }),
    action("addcol", "열 추가", { type: "addColumn" }),
    action("delcol", "열 삭제", { type: "deleteColumn" }),
  );
  group(
    row2,
    existing("equalWidth", "width", "열 너비 균등"),
    existing("equalHeight", "height", "행 높이 균등"),
  );
  group(
    row2,
    action("top", "위쪽 맞춤", { type: "valign", value: "top" }),
    existing("cellMiddle", "middle", "가운데 맞춤"),
    action("bottom", "아래쪽 맞춤", { type: "valign", value: "bottom" }),
  );
  function border(style) {
    $("cellBorder").value = style;
    $("cellBorder").dispatchEvent(new Event("change"));
  }
  function borderButton(style, label) {
    const b = decorate(node("button"), style, label);
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => border(style);
    return b;
  }
  group(
    row2,
    borderButton("dotted", "점선 테두리"),
    borderButton("solid", "실선 테두리"),
    borderButton("double", "두줄 테두리"),
    borderButton("none", "선 없음"),
  );
  group(
    row2,
    existing("rowHeader", "header", "제목행 스타일"),
    existing("lastRowHeader", "total", "합계행 스타일"),
    action("lock", "가로세로 고정", { type: "aspectLock" }),
  );
  const context = node("div", "shell-context"),
    tabs = node("div", "shell-tabs");
  for (const [label, focus] of [
    ["본문", "body"],
    ["표", "table"],
    ["이미지", "image"],
    ["위계", "hierarchy"],
  ]) {
    const b = node("button", "", label);
    b.setAttribute("aria-selected", String(focus === "body"));
    b.onclick = () => {
      tabs
        .querySelectorAll("button")
        .forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      document
        .querySelectorAll("[data-pane]")
        .forEach((x) => (x.hidden = x.dataset.pane !== focus));
      $("propertiesHeading").textContent = label + " 속성";
    };
    tabs.append(b);
  }
  context.append(
    tabs,
    node("span", "", "위계 유형"),
    control("hierarchyTheme"),
    $("selection"),
  );
  const zoom = node("div", "shell-zoom"),
    minus = node("button"),
    plus = node("button"),
    scale = node("select");
  minus.append(icon("minus"));
  plus.append(icon("plus"));
  minus.title = "축소";
  plus.title = "확대";
  scale.id = "documentZoom";
  scale.setAttribute("aria-label", "문서 확대 비율");
  for (const v of [60, 75, 90, 100, 110, 125, 150])
    scale.append(new Option(v + "%", v, v === 100, v === 100));
  function setZoom(v) {
    scale.value = String(Math.max(60, Math.min(150, v)));
    $("editor").style.zoom = Number(scale.value) / 100;
  }
  scale.onchange = () => setZoom(+scale.value);
  minus.onclick = () => {
    const values = [...scale.options].map((o) => +o.value);
    setZoom(values.filter((v) => v < +scale.value).pop() || 60);
  };
  plus.onclick = () => {
    setZoom(
      [...scale.options].map((o) => +o.value).find((v) => v > +scale.value) ||
        150,
    );
  };
  zoom.append(minus, scale, plus);
  context.append(zoom);
  ribbon.after(context);
  const main = document.querySelector("main");
  main.className = "shell-main";
  const source = main.querySelector("aside");
  source.className = "shell-source";
  const sourceControls = source.querySelector("div");
  sourceControls.className = "source-primary";
  const extras = node("div", "source-extras");
  for (const id of ["documentExample", "example", "clear"])
    extras.append($(id));
  source.append(extras);
  $("convert").replaceChildren(icon("refresh"), node("span", "", "변환"));
  const properties = node("aside", "shell-properties");
  const heading = node("h2", "", "본문 속성");
  heading.id = "propertiesHeading";
  properties.append(heading);
  main.append(properties);
  function section(parent, title) {
    const s = node("div", "property-section");
    s.append(node("h3", "", title));
    parent.append(s);
    return s;
  }
  const panes = {};
  for (const name of ["body", "table", "image", "hierarchy"]) {
    panes[name] = node("div");
    panes[name].dataset.pane = name;
    panes[name].hidden = name !== "body";
    properties.append(panes[name]);
  }
  function moveField(parent, id, label) {
    const el = $(id),
      old = el.closest("label");
    if (old) {
      parent.append(old);
      return;
    }
    const l = node("label", "", label || id);
    l.append(control(id));
    parent.append(l);
  }
  const bodySec = section(panes.body, "본문 간격");
  moveField(bodySec, "lineHeight");
  moveField(bodySec, "paragraphGap");
  const bodyExtra = section(panes.body, "문단 편집");
  for (const id of [
    "addParagraph",
    "plain",
    "selectAll",
    "selectNone",
    "deleteBlocks",
  ])
    bodyExtra.append($(id));
  const quickRowStyles = section(panes.table, "저장 서식 적용");
  quickRowStyles.classList.add("row-style-save-actions");
  for (const [kind, label] of [
    ["header", "제목행 서식 적용"],
    ["footer", "마지막 행 서식 적용"],
  ]) {
    const b = node("button", "", label);
    b.type = "button";
    b.id = kind === "header" ? "saveHeaderStyle" : "saveFooterStyle";
    b.title = label + " · 저장된 양식을 골라 선택한 셀에 적용";
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () =>
      document.dispatchEvent(
        new CustomEvent("editor-row-style", { detail: { kind, cells: true } }),
      );
    quickRowStyles.append(b);
  }
  $("editor").addEventListener("mouseup", (e) => {
    if (e.target.closest("table,.table-block"))
      [...tabs.children].find((b) => b.textContent === "표")?.click();
  });
  const dims = section(panes.table, "크기 · 셀 여백");
  moveField(dims, "width");
  moveField(dims, "padY");
  moveField(dims, "tight");
  const colors = section(panes.table, "제목행 색상");
  moveField(colors, "headerBg");
  moveField(colors, "headerFg");
  moveField(colors, "header");
  const borders = section(panes.table, "테두리");
  const mini = node("div", "property-mini");
  mini.append(
    borderButton("dotted", "점선"),
    borderButton("solid", "실선"),
    borderButton("double", "두줄선"),
    borderButton("none", "없음"),
  );
  const target = node("select");
  target.id = "borderTarget";
  target.setAttribute("aria-label", "테두리 적용 위치");
  for (const [v, t] of [
    ["all", "전체 선"],
    ["outer", "바깥쪽"],
    ["inner", "안쪽"],
    ["horizontal", "안쪽 가로선"],
    ["vertical", "안쪽 세로선"],
    ["top", "위쪽"],
    ["bottom", "아래쪽"],
    ["left", "왼쪽"],
    ["right", "오른쪽"],
  ])
    target.append(new Option(t, v));
  const targetLabel = node("label", "", "적용 위치");
  targetLabel.append(target);
  borders.append(targetLabel, mini);
  moveField(borders, "cellBorder", "세부 테두리");
  const band = section(panes.table, "행 스타일");
  moveField(band, "banded");
  moveField(band, "bandColor");
  band.append($("selectTable"));
  const preview = node("table", "property-preview");
  preview.setAttribute("aria-hidden", "true");
  for (let r = 0; r < 4; r++) {
    const tr = preview.insertRow();
    for (let c = 0; c < 4; c++) tr.insertCell();
  }
  panes.table.append(preview);
  const imageSec = section(panes.image, "이미지 편집");
  imageSec.append(
    node(
      "p",
      "property-help",
      "이미지 모서리 드래그: 비율 유지. Ctrl+드래그: 자유 크기. 표 안의 이미지는 셀 폭에 맞춥니다.",
    ),
  );
  imageSec.append(action("image", "이미지 삽입", { type: "insertImage" }));
  const spacesSection = section(panes.hierarchy, "위계 공백 이동");
  const spaceInput = node("input");
  spaceInput.type = "number";
  spaceInput.min = 1;
  spaceInput.max = 16;
  spaceInput.value = 2;
  spaceInput.setAttribute("aria-label", "위계 공백 이동 칸수");
  const spaceLabel = node("label", "", "공백 단위");
  spaceLabel.append(spaceInput, document.createTextNode("칸"));
  const linked = node("input");
  linked.type = "checkbox";
  linked.checked = true;
  const linkedLabel = node("label", "", "같은 위계·하위 내용 함께");
  linkedLabel.append(linked);
  function saveIndentOptions() {
    document.dispatchEvent(
      new CustomEvent("editor-options-update", {
        detail: {
          hierarchyIndent: {
            spaces: +spaceInput.value || 2,
            group: linked.checked,
          },
        },
      }),
    );
  }
  spaceInput.onchange = linked.onchange = saveIndentOptions;
  spacesSection.append(
    spaceLabel,
    linkedLabel,
    action("outdent", "공백 왼쪽", { type: "spaceIndent", direction: -1 }),
    action("indent", "공백 오른쪽", { type: "spaceIndent", direction: 1 }),
  );
  document.addEventListener("editor-options-restored", (e) => {
    if (e.detail.hierarchyIndent) {
      spaceInput.value = e.detail.hierarchyIndent.spaces;
      linked.checked = e.detail.hierarchyIndent.group !== false;
    }
  });
  const hierarchy = section(panes.hierarchy, "위계 설정");
  for (const id of ["report", "official", "setLevel", "designHierarchy"])
    hierarchy.append(control(id));
  const help = node(
    "p",
    "property-help",
    "Ctrl+드래그로 셀 선택 · 열 경계 드래그로 너비 조절 · 표 사이 빈 줄을 클릭한 뒤 Ctrl+V로 이미지 삽입",
  );
  properties.append(help);
  for (const bar of document.querySelectorAll(".toolbar,.document-tools"))
    bar.remove();
  document.querySelector("footer").className = "shell-footer";
  let lastTarget = $("editor");
  $("editor").addEventListener("focusin", (e) => (lastTarget = e.target));
  document.addEventListener("editor-shell-pick-image", () => {
    const input = node("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      if (!input.files.length) return;
      const dt = new DataTransfer();
      dt.items.add(input.files[0]);
      lastTarget.dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData: dt,
          bubbles: true,
          cancelable: true,
        }),
      );
    };
    input.click();
  });
  $("editor").addEventListener(
    "mousedown",
    (e) => {
      const kind = e.target.closest(".image-box")
        ? "image"
        : e.target.closest("table")
          ? "table"
          : "body";
      const target = [...tabs.children].find(
        (b) =>
          b.textContent ===
          { image: "이미지", table: "표", body: "본문" }[kind],
      );
      target?.click();
    },
    true,
  );
  let menu = null;
  function closeMenu() {
    menu?.remove();
    menu = null;
  }
  $("editor").addEventListener("contextmenu", (e) => {
    e.preventDefault();
    closeMenu();
    const isTable = !!e.target.closest("table"),
      isImage = !!e.target.closest(".image-box,.image-block");
    menu = node("div", "editor-context-menu");
    menu.setAttribute("role", "menu");
    function item(label, key, fn) {
      const b = node("button");
      b.setAttribute("role", "menuitem");
      b.append(icon(key), node("span", "", label));
      b.onmousedown = (e) => e.preventDefault();
      b.onclick = () => {
        closeMenu();
        fn();
      };
      menu.append(b);
    }
    item("속성 편집", "doc", () => {
      [...tabs.children]
        .find(
          (b) =>
            b.textContent === (isImage ? "이미지" : isTable ? "표" : "본문"),
        )
        ?.click();
      properties.scrollTop = 0;
    });
    item("기안문 형식 복사", "copy", () => $("copy").click());
    item("하이퍼링크", "link", () =>
      document.dispatchEvent(
        new CustomEvent("editor-shell-command", {
          detail: { type: "insertLink" },
        }),
      ),
    );
    if (isTable) {
      item("행 선택", "rows", () => $("selectRows").click());
      item("열 선택", "columns", () => $("selectColumns").click());
      item("너비 균등", "width", () => $("equalWidth").click());
      item("높이 균등", "height", () => $("equalHeight").click());
      item("제목행 서식으로 저장", "table", () =>
        document.dispatchEvent(
          new CustomEvent("editor-row-style", {
            detail: { kind: "header", save: true },
          }),
        ),
      );
      item("마지막 행 서식으로 저장", "total", () =>
        document.dispatchEvent(
          new CustomEvent("editor-row-style", {
            detail: { kind: "footer", save: true },
          }),
        ),
      );
      item("저장한 행 양식 적용", "table", () =>
        document.dispatchEvent(
          new CustomEvent("editor-row-style", { detail: { kind: "header" } }),
        ),
      );
      item("합계행 강조 / 해제", "total", () => $("lastRowHeader").click());
      item("바깥 실선", "solid", () => {
        $("borderTarget").value = "outer";
        border("solid");
      });
      item("안쪽 점선", "dotted", () => {
        $("borderTarget").value = "inner";
        border("dotted");
      });
      item("테두리 없음", "none", () => {
        $("borderTarget").value = "all";
        border("none");
      });
    }
    item("왼쪽 정렬", "left", () => $("cellLeft").click());
    item("가운데 정렬", "center", () => $("cellCenter").click());
    item("오른쪽 정렬", "right", () => $("cellRight").click());
    document.body.append(menu);
    const rect = menu.getBoundingClientRect();
    menu.style.left =
      Math.max(4, Math.min(e.clientX, innerWidth - rect.width - 4)) + "px";
    menu.style.top =
      Math.max(4, Math.min(e.clientY, innerHeight - rect.height - 4)) + "px";
  });
  document.addEventListener("mousedown", (e) => {
    if (menu && !menu.contains(e.target)) closeMenu();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMenu();
  });

  const rowSection = section(panes.table, "행 양식");
  for (const [kind, label] of [
    ["header", "제목행 양식"],
    ["footer", "마지막 행 양식"],
  ]) {
    const b = node("button", "", label);
    b.title = label + " · 저장된 양식을 선택한 셀에 적용";
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () =>
      document.dispatchEvent(
        new CustomEvent("editor-row-style", { detail: { kind } }),
      );
    rowSection.append(b);
  }
  const shortcuts = [
    ["굵게", "Ctrl+B / Alt+Shift+B"],
    ["기울임", "Ctrl+I / Alt+Shift+I"],
    ["밑줄", "Ctrl+U / Alt+Shift+U"],
    ["글자 크게", "Ctrl+] / Alt+Shift+E"],
    ["글자 작게", "Ctrl+[ / Alt+Shift+R"],
    ["자간 좁게·넓게", "Alt+Shift+N / W"],
    ["장평 좁게·넓게", "Alt+Shift+K / J (L도 가능)"],
    ["보통 모양", "Alt+Shift+C"],
    ["모양 복사 / 적용", "Alt+C"],
    ["표 만들기", "Ctrl+N, T"],
    ["그림 삽입", "Ctrl+N, I"],
    ["조판 부호", "Ctrl+G, C"],
    ["한 페이지 맞춤", "Ctrl+Alt+1"],
    ["인쇄", "Ctrl+P"],
    ["PDF 저장", "Ctrl+Alt+P"],
    ["메뉴 번호 실행", "Ctrl+; 이후 세 자리 번호"],
    ["찾기·바꾸기", "Ctrl+H / Ctrl+F2"],
    ["찾기", "Ctrl+F"],
    ["편집 용지", "F7"],
    ["셀 → 가로행 → 세로열 → 표 전체", "Alt+F5 1~4회"],
    ["셀 영역 확장", "Alt+F5 후 Ctrl+방향키"],
    ["표 전체 선택", "Ctrl+표 테두리 클릭"],
    ["표 복수 선택", "Ctrl+Shift+셀 클릭"],
    ["셀 범위·다른 표의 행 추가 선택", "Ctrl+드래그"],
    ["왼쪽 정렬", "Ctrl+Shift+L"],
    ["가운데 정렬", "Ctrl+Shift+C"],
    ["오른쪽 정렬", "Ctrl+Shift+R"],
    ["양쪽 정렬", "Ctrl+Shift+M"],
    ["본문 전체 선택", "Ctrl+A"],
    ["실행 취소", "Ctrl+Z"],
    ["다시 실행", "Ctrl+Y"],
    ["선택 삭제", "Delete"],
    ["페이지 이동 (페이지 보기)", "PageUp / PageDown"],
  ];
  const keys = node("button", "", "단축키");
  keys.title = "F2+T 편집기에서만 사용하는 단축키 목록";
  keys.onclick = () => {
    const dlg = node("dialog");
    const title = node("h2", "", "편집기 단축키");
    dlg.append(title);
    for (const [label, key] of shortcuts) {
      const p = node("p");
      p.textContent = label + " — " + key;
      dlg.append(p);
    }
    const close = node("button", "", "닫기");
    close.onclick = () => dlg.remove();
    dlg.append(close);
    document.body.append(dlg);
    dlg.showModal?.();
  };
  context.append(keys);
  for (const b of ribbon.querySelectorAll("button")) {
    const label = b.getAttribute("aria-label") || b.textContent.trim(),
      key = shortcuts.find(([name]) => name === label)?.[1];
    b.title = label + (key ? " · " + key : "");
  }
  $("editor").addEventListener("mousedown", (e) => {
    if (e.target.closest("table")) tabs.children[1].click();
    else if (e.target.closest(".image-box,.image-block"))
      tabs.children[2].click();
    else tabs.children[0].click();
  });

  const typography = section(properties, "글자 간격 · 장평");
  const spacing = node("input"),
    stretch = node("input");
  spacing.type = stretch.type = "number";
  spacing.min = -10;
  spacing.max = 30;
  spacing.step = 0.05;
  spacing.value = 0;
  stretch.min = 50;
  stretch.max = 200;
  stretch.step = 1;
  stretch.value = 100;
  spacing.title = "선택 글자 자간(px) · Alt+Shift+N/W";
  stretch.title = "선택 글자 장평(%) · Alt+Shift+K/J (L도 가능)";
  for (const [text, input] of [
    ["자간 (px)", spacing],
    ["장평 (%)", stretch],
  ]) {
    const label = node("label", "", text);
    label.append(input);
    typography.append(label);
  }
  spacing.onchange = () =>
    document.dispatchEvent(
      new CustomEvent("editor-shell-command", {
        detail: {
          type: "inlineStyle",
          style: { letterSpacing: +spacing.value },
        },
      }),
    );
  stretch.onchange = () =>
    document.dispatchEvent(
      new CustomEvent("editor-shell-command", {
        detail: { type: "inlineStyle", style: { fontScale: +stretch.value } },
      }),
    );
  document.addEventListener("editor-text-style", (e) => {
    spacing.value = +(e.detail.letterSpacing || 0).toFixed(3);
    stretch.value = e.detail.fontScale || 100;
    if (document.activeElement !== $("fontSize")) {
      $("fontSize").value = e.detail.mixedSize ? "" : e.detail.fontSize || 10;
      $("fontSize").placeholder = e.detail.mixedSize ? "혼합" : "";
    }
    for (const [id, value] of [
      ["lineHeight", e.detail.lineHeight ?? 1.5],
      ["paragraphGap", e.detail.paragraphGap ?? 0],
    ])
      if (document.activeElement !== $(id)) $(id).value = value;
    if (document.activeElement !== font) {
      if (
        !e.detail.mixedFont &&
        e.detail.fontFamily &&
        ![...font.options].some((o) => o.value === e.detail.fontFamily)
      )
        font.append(new Option(e.detail.fontFamily, e.detail.fontFamily));
      font.value = e.detail.mixedFont ? "" : e.detail.fontFamily || "휴먼명조";
      const label = font
        .closest(".ui289-select")
        ?.querySelector("button[role=combobox]>span");
      if (label)
        label.textContent = e.detail.mixedFont
          ? "혼합"
          : font.selectedOptions[0]?.textContent || font.value;
    }
    for (const [name, k] of [
      ["굵게", "bold"],
      ["기울임", "italic"],
      ["밑줄", "underline"],
      ["취소선", "strike"],
    ]) {
      const b = ribbon.querySelector('[aria-label="' + name + '"]');
      if (b)
        b.setAttribute(
          "aria-pressed",
          e.detail["mixed" + k[0].toUpperCase() + k.slice(1)]
            ? "mixed"
            : String(!!e.detail[k]),
        );
    }
  });

  const productivity = node("div", "ribbon-group");
  for (const [label, type, tip] of [
    ["모양 복사", "formatBrush", "Alt+C · 커서 모양 복사, 글자 선택 후 적용"],
    ["조판 부호", "marks", "Ctrl+G, C"],
    ["한 페이지 맞춤", "fitPage", "Ctrl+Alt+1"],
    ["PDF 저장", "pdf", "Ctrl+Alt+P"],
    ["인쇄", "print", "Ctrl+P"],
  ]) {
    const b = node("button", "", label);
    b.title = tip;
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () =>
      document.dispatchEvent(
        new CustomEvent("editor-productivity", { detail: type }),
      );
    productivity.append(b);
  }
  context.append(productivity);
  $("cellBorder").append(new Option("두꺼운 실선", "thick"));
  const heavy = action("solid", "굵은 선", { type: "thickBorder" });
  heavy.title = "선택한 위치에 두꺼운 실선 (2px) 적용";
  panes.table.querySelector(".property-mini")?.append(heavy);
  // All visible menu actions also have a compact numeric keyboard route.
  let menuDigits = null;
  function keyboardMenus() {
    const buttons = [
      ...document.querySelectorAll(
        ".shell-ribbon button,.shell-context button,.document-filebar button,.document-conversionbar button,.shell-properties button",
      ),
    ].filter((b) => !b.closest("[hidden]"));
    buttons.forEach((b, i) => {
      b.dataset.menuCode = String(i + 1).padStart(3, "0");
      if (!b.title.includes("Ctrl+;"))
        b.title += (b.title ? " · " : "") + "Ctrl+; " + b.dataset.menuCode;
    });
    return buttons;
  }
  keyboardMenus();
  document.addEventListener("keydown", (e) => {
    if (e.target.closest?.("input,textarea,select,dialog")) return;
    if (e.ctrlKey && e.key === ";") {
      e.preventDefault();
      menuDigits = "";
      return;
    }
    if (menuDigits !== null) {
      if (e.key === "Escape") {
        menuDigits = null;
        return;
      }
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        menuDigits += e.key;
        if (menuDigits.length === 3) {
          keyboardMenus()
            .find((b) => b.dataset.menuCode === menuDigits)
            ?.click();
          menuDigits = null;
        }
      } else menuDigits = null;
    }
  });
  keys.addEventListener("click", () => {
    const dlg = [...document.querySelectorAll("dialog")].at(-1);
    if (!dlg) return;
    const heading = node("h3", "", "메뉴별 단축키");
    dlg.append(heading);
    for (const b of keyboardMenus()) {
      const p = node("p");
      p.textContent =
        (b.getAttribute("aria-label") || b.textContent.trim()) +
        " — Ctrl+; " +
        b.dataset.menuCode;
      dlg.append(p);
    }
  });

  // Visual border controls never move the document selection.
  const visual = section(panes.table, "선 모양 · 바로 적용"),
    lineChoices = node("div", "visual-line-choices"),
    edgePad = node("div", "visual-edge-pad");
  let lineStyle = "solid";
  const lineWidth = node("select");
  lineWidth.setAttribute("aria-label", "선 굵기");
  for (const w of [0.5, 1, 1.5, 2, 3, 4])
    lineWidth.append(new Option(w + " px", w));
  lineWidth.value = "1";
  const lineColor = node("input");
  lineColor.type = "color";
  lineColor.value = "#333333";
  lineColor.setAttribute("aria-label", "선 색상");
  function paintLines() {
    for (const b of lineChoices.children) {
      b.setAttribute("aria-pressed", String(b.dataset.style === lineStyle));
      const sample = b.querySelector("i");
      sample.style.borderTop =
        (b.dataset.style === "thick"
          ? Math.max(2, +lineWidth.value)
          : +lineWidth.value) +
        "px " +
        (b.dataset.style === "thick" ? "solid" : b.dataset.style) +
        " " +
        lineColor.value;
    }
    edgePad.style.setProperty("--sample-color", lineColor.value);
    edgePad.style.setProperty("--sample-width", lineWidth.value + "px");
    edgePad.style.setProperty(
      "--sample-style",
      lineStyle === "thick" ? "solid" : lineStyle,
    );
  }
  for (const [style, label] of [
    ["solid", "실선"],
    ["dotted", "점선"],
    ["thick", "굵은 선"],
    ["double", "두 줄 선"],
    ["none", "선 없음"],
  ]) {
    const b = node("button", "visual-line-choice");
    b.type = "button";
    b.dataset.style = style;
    b.append(node("i"), node("span", "", label));
    b.title = label + " 선택 후 아래 그림에서 적용할 위치를 누르세요";
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => {
      lineStyle = style;
      paintLines();
    };
    lineChoices.append(b);
  }
  function applyEdge(scope) {
    target.value = scope;
    document.dispatchEvent(
      new CustomEvent("editor-visual-border", {
        detail: {
          style: lineStyle,
          width:
            lineStyle === "thick"
              ? Math.max(2, +lineWidth.value)
              : +lineWidth.value,
          color: lineColor.value,
          scope,
        },
      }),
    );
  }
  for (const [scope, label] of [
    ["top", "위쪽"],
    ["left", "왼쪽"],
    ["horizontal", "안쪽 가로"],
    ["right", "오른쪽"],
    ["vertical", "안쪽 세로"],
    ["bottom", "아래쪽"],
    ["outer", "바깥쪽"],
    ["inner", "안쪽"],
    ["all", "전체"],
  ]) {
    const b = node("button", "edge-" + scope, label);
    b.type = "button";
    b.title = label + " 선 적용 · 선택한 셀 범위 기준";
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => applyEdge(scope);
    edgePad.append(b);
  }
  const visualSettings = node("div", "visual-line-settings");
  visualSettings.append(
    node("span", "", "굵기"),
    lineWidth,
    node("span", "", "색"),
    lineColor,
  );
  visual.append(
    lineChoices,
    visualSettings,
    edgePad,
    node(
      "p",
      "visual-help",
      "1. 선 모양 선택  2. 그림에서 위치 클릭 · 선택 유지 · Ctrl+Z 취소",
    ),
  );
  borders.before(visual);
  lineWidth.onchange = lineColor.oninput = paintLines;
  paintLines();
})();

(() => {
  'use strict';
  const make=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el;};
  const host=document.querySelector('.shell-source')||document.querySelector('aside');if(!host)return;
  const section=make('section');section.className='property-section';section.append(make('h3','작업 양식 · 문서 이동'));
  const presets=make('select');presets.setAttribute('aria-label','문서 작업 양식');
  for(const [v,t] of [['','양식 선택'],['회의록','회의록'],['보고서','보고서'],['compact','간결한 문서']])presets.append(new Option(t,v));
  const apply=make('button','문서 전체에 적용');apply.onclick=()=>{if(window.EditorInput?.composing)return;const p=presets.value;if(!p)return;document.dispatchEvent(new CustomEvent('editor-style-preset',{detail:p==='회의록'?{bodySize:11,headingSize:14,tableSize:10,lineHeight:1.6}:p==='보고서'?{bodySize:12,headingSize:16,tableSize:11,lineHeight:1.6}:{bodySize:10,headingSize:12,tableSize:9,lineHeight:1.35}}));};
  const outline=make('select');outline.setAttribute('aria-label','제목·표로 이동');
  const refresh=()=>{if(window.EditorInput?.composing)return;let state;document.dispatchEvent(new CustomEvent('editor-document-request',{detail:s=>state=s}));outline.replaceChildren(new Option('제목·표로 이동',''));for(const b of state?.blocks||[]){if(b.kind==='table'||b.level!==null&&b.level!==undefined){outline.append(new Option(b.kind==='table'?'표 · '+((b.rows?.[0]||[]).join(' / ')).slice(0,55):String(b.text||'제목').slice(0,70),b.id));}}};
  outline.onfocus=refresh;outline.onchange=()=>{const el=document.querySelector('#editor [data-id="'+CSS.escape(outline.value)+'"]');el?.scrollIntoView({block:'center',behavior:'smooth'});};
  const pasteButton=make('button','다음 붙여넣기 방식 선택');pasteButton.onclick=()=>{const select=document.querySelector('select[aria-label="붙여넣기 방식"]');select?.closest('.ui289-select')?.querySelector('button')?.click();if(select&&!select.hidden){select.focus();select.showPicker?.();}select?.parentElement?.scrollIntoView({block:'nearest'});};
  section.append(presets,apply,outline,pasteButton);host.append(section);
})();
