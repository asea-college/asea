/* Shared editing workspace and presentation. Document model stays in #editor;
   spread previews are inert, while the selected page contains the live editor. */
(() => {
  "use strict";
  const editor = document.getElementById("editor"),
    wrap = editor.closest(".paper-wrap"),
    body = document.body;
  const make = (tag, text) => {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    return n;
  };
  const button = (text, fn, title = text) => {
    const n = make("button", text);
    n.type = "button";
    n.title = title;
    n.onmousedown = (e) => e.preventDefault();
    n.onclick = fn;
    return n;
  };
  const iconButton = (label, path, fn, shortcut = "") => {
    const n = button("", fn, shortcut ? `${label} (${shortcut})` : label),
      svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"),
      p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    p.setAttribute("d", path);
    svg.append(p);
    n.append(svg);
    n.setAttribute("aria-label", label);
    n.dataset.toolLabel = label;
    return n;
  };
  const select = (name, options) => {
    const n = make("select");
    n.setAttribute("aria-label", name);
    for (const [v, t] of options) n.append(new Option(t, v));
    return n;
  };
  const post = async (route, data) => {
    const r = await fetch(route, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      }),
      v = await r.json();
    if (!r.ok) throw Error(v.error || "저장 실패");
    return v;
  };
  const get = async (route) => {
    const r = await fetch(route),
      v = await r.json();
    if (!r.ok) throw Error(v.error || "불러오기 실패");
    return v;
  };
  const sessionBuildOK=window.UI289_THEME?.editorBuild==='v292.1';
  body.dataset.editorBuild=sessionBuildOK?'v292.1':'stale';
  if(!sessionBuildOK){
    const mark=()=>{if(document.title.includes('입력안정판 v292.1'))document.title=document.title.replace('입력안정판 v292.1','이전 연결 · 새 창 필요');};
    new MutationObserver(mark).observe(document.querySelector('title'),{subtree:true,childList:true,characterData:true});mark();
  }
  body.classList.add("editor-app");
  body.classList.remove("document-fullscreen");
  const space = make("div"),
    stage = make("div"),
    single = make("div"),
    grid = make("div");
  space.className = "workspace-space";
  stage.className = "workspace-stage";
  single.className = "workspace-single";
  grid.className = "workspace-grid";
  editor.before(space);
  space.append(stage);
  stage.append(single, grid);
  single.append(editor);
  grid.hidden = true;
  const bar = make("div");
  bar.className = "workspace-bar";
  bar.setAttribute("aria-label", "문서 보기 도구");
  document.querySelector(".shell-main").before(bar);
  let spread = false,
    active = 0,
    zoom = 1,
    fitSpread = true,
    template = null,
    frames = [],
    observer = null,
    layoutZoom = null,
    layoutTimer = 0,
    drag = null;
  let media = null,
    mediaSourceData = "",
    showFileHandle = null,
    loadedShow = null,
    present = null;
  const status = make("span");
  status.className = "workspace-status";
  status.setAttribute("role", "status");
  const left = button("입력·메모", () => togglePanel("left")),
    right = button("속성", () => togglePanel("right"));
  const focus = button("편집창만", () => {
    const both =
      body.classList.contains("left-panel-hidden") &&
      body.classList.contains("right-panel-hidden");
    body.classList.toggle("left-panel-hidden", !both);
    body.classList.toggle("right-panel-hidden", !both);
    panels();
  });
  const mode = select("페이지 배열", [
    ["single", "한 페이지"],
    ["spread-fit", "두 페이지 · 화면 맞춤"],
    ["spread-free", "두 페이지 · 확대 보기"],
  ]);
  const zoomControl = document.getElementById("documentZoom");
  for (const [value, text] of [
    ["fit", "화면 맞춤"],
    ["175", "175%"],
    ["200", "200%"],
    ["250", "250%"],
    ["300", "300%"],
  ])
    if (![...zoomControl.options].some((o) => o.value === value))
      zoomControl.append(new Option(text, value));
  const zoomGroup = document.querySelector(".shell-zoom");
  const zoomButtons = [...zoomGroup.children].filter(
    (n) => n.tagName === "BUTTON",
  );
  zoomControl.onchange = () =>
    setZoom(
      zoomControl.value === "fit" ? "fit" : Number(zoomControl.value) / 100,
    );
  zoomButtons[0].onclick = () => setZoom(Math.max(0.25, zoom - 0.1));
  zoomButtons.at(-1).onclick = () => setZoom(Math.min(3, zoom + 0.1));
  const file = make("input");
  file.type = "file";
  file.accept = ".pdf,.pptx";
  file.className = "presentation-file-input";
  const projectFile = make("input");
  projectFile.type = "file";
  projectFile.accept = ".show289,.json,application/json";
  projectFile.className = "presentation-file-input";
  const files = select("공유 발표 자료", [["", "문서 본문 발표"]]);
  const importButton = button("PDF·PPTX 불러오기", () => file.click());
  const native = button(
    "원본 애니메이션 재생",
    async () => {
      if (!media) return;
      try {
        status.textContent = "PowerPoint 원본을 여는 중";
        await post("presentation-native", { id: media.id });
        status.textContent =
          "PowerPoint에서 원본 재생 중 · 공통 필기는 공통 발표에서 사용";
      } catch (e) {
        status.textContent = e.message;
      }
    },
    "PowerPoint 자체 전체화면에서 애니메이션·영상을 재생합니다.",
  );
  native.hidden = true;
  bar.append(
    left,
    right,
    focus,
    mode,
    zoomGroup,
    button("전체화면 F5", () => startPresentation("fit")),
    button("세로 읽기 F4", () => startPresentation("width")),
    importButton,
    button("발표 프로젝트 열기", () => openShowProject()),
    files,
    native,
    status,
    file,
  );
  document.querySelectorAll(".page-view-controls button").forEach((n) => {
    if (n.textContent.includes("편집 영역 확대")) n.hidden = true;
  });
  const syncSelect = (n) => {
    const label = n.closest(".ui289-select")?.querySelector("button>span");
    if (label) label.textContent = n.selectedOptions[0]?.textContent || "";
  };
  function togglePanel(which) {
    body.classList.toggle(which + "-panel-hidden");
    panels();
  }
  function panels() {
    left.setAttribute(
      "aria-pressed",
      String(!body.classList.contains("left-panel-hidden")),
    );
    right.setAttribute(
      "aria-pressed",
      String(!body.classList.contains("right-panel-hidden")),
    );
    focus.setAttribute(
      "aria-pressed",
      String(
        body.classList.contains("left-panel-hidden") &&
          body.classList.contains("right-panel-hidden"),
      ),
    );
    resize();
  }
  function metrics() {
    return (
      window.EditorPages?.metrics?.() || {
        width: 794,
        height: 1123,
        pitch: 1147,
        count: 1,
      }
    );
  }
  function setZoom(value) {
    if (value === "fit") {
      fitSpread = true;
    } else {
      fitSpread = false;
      zoom = Math.max(0.25, Math.min(3, value));
    }
    resize();
  }
  function resize() {
    const m = metrics(),
      w = spread ? m.width * 2 + 24 : m.width;
    if (fitSpread)
      zoom = Math.max(0.15, Math.min(1, (wrap.clientWidth - 40) / w));
    editor.style.zoom = 1;
    stage.style.zoom = String(zoom);
    space.style.width = Math.max(wrap.clientWidth, w * zoom + 32) + "px";
    const h = spread
      ? Math.ceil(m.count / 2) * (m.height + 24) - 24
      : Math.max(editor.offsetHeight, 450);
    space.style.minHeight = h * zoom + 32 + "px";
    if (spread) {
      grid.style.gridTemplateColumns = "repeat(2," + m.width + "px)";
      grid.style.gridAutoRows = m.height + "px";
    }
    const value = fitSpread ? "fit" : String(Math.round(zoom * 100));
    if (![...zoomControl.options].some((o) => o.value === value))
      zoomControl.append(new Option(value + "%", value));
    zoomControl.value = value;
    syncSelect(zoomControl);
    status.textContent = !sessionBuildOK?'이전 실행창입니다. 저장 후 F2+V/T로 새 창을 여세요.':
      (media ? media.name + " · " : "") +
      (spread ? "두 페이지" : "문서") +
      " · " +
      Math.round(zoom * 100) +
      "%";
  }
  function sourcePage() {
    const s = getSelection();
    if (!s?.rangeCount || !editor.contains(s.focusNode)) return active;
    const r = s.getRangeAt(0).cloneRange();
    r.collapse(false);
    const rect =
        r.getClientRects()[0] ||
        s.focusNode.parentElement?.getBoundingClientRect(),
      root = editor.getBoundingClientRect();
    const factor = root.width / (editor.offsetWidth || metrics().width) || 1;
    return rect
      ? Math.max(
          0,
          Math.min(
            metrics().count - 1,
            Math.floor((rect.top - root.top) / factor / metrics().pitch),
          ),
        )
      : active;
  }
  function captureTemplate() {
    template = editor.cloneNode(true);
    template.removeAttribute("id");
    template.classList.add("workspace-page-canvas");
    template.setAttribute("aria-hidden", "true");
    template.style.cssText = editor.style.cssText;
    template.style.position = "absolute";
    template.style.display = "flex";
    template.style.flexDirection = "column";
    template.style.zoom = 1;
    template.style.margin = "0";
    const original = [
        editor,
        ...editor.querySelectorAll(
          ".doc-block,.doc-text,.insert-slot,.table-content",
        ),
      ],
      copies = [
        template,
        ...template.querySelectorAll(
          ".doc-block,.doc-text,.insert-slot,.table-content",
        ),
      ];
    const props = [
      "display",
      "box-sizing",
      "padding-left",
      "padding-right",
      "padding-top",
      "padding-bottom",
      "margin-top",
      "margin-bottom",
      "line-height",
      "font-family",
      "font-size",
      "font-weight",
      "white-space",
      "min-height",
      "text-indent",
    ];
    original.forEach((n, i) => {
      const c = copies[i],
        css = getComputedStyle(n);
      if (c)
        for (const prop of props)
          c.style.setProperty(prop, css.getPropertyValue(prop));
    });
    template.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
    template
      .querySelectorAll("[contenteditable]")
      .forEach((n) => (n.contentEditable = "false"));
    template.querySelectorAll("[tabindex]").forEach((n) => (n.tabIndex = -1));
    template
      .querySelectorAll(".image-grip,.column-grip,.conversion-arrow")
      .forEach((n) => n.remove());
    template
      .querySelectorAll(".image-box.active")
      .forEach((n) => n.classList.remove("active"));
    template
      .querySelectorAll(".chosen,.cell-picked,.row-chosen")
      .forEach((n) =>
        n.classList.remove("chosen", "cell-picked", "row-chosen"),
      );
  }
  function clonePage(index) {
    if (!template) captureTemplate();
    const c = template.cloneNode(true);
    c.style.top = -index * metrics().pitch + "px";
    return c;
  }
  function paintFrame(index) {
    const frame = frames[index];
    if (
      !frame ||
      (index === active && editor.closest(".workspace-live")) ||
      frame.querySelector(".workspace-page-canvas")
    )
      return;
    frame.append(clonePage(index));
  }
  function activate(index, scroll = false) {
    index = Math.max(0, Math.min(metrics().count - 1, index));
    const old = active;
    active = index;
    if (!spread) return;
    const frame = frames[index];
    if (!frame) return;
    const caret = window.EditorDOM?.selection(),
      focused = editor.contains(document.activeElement);
    single.append(editor);
    frames.forEach((n) => n.classList.remove("active"));
    frames[old]?.querySelector(".workspace-live")?.remove();
    if (old !== index) paintFrame(old);
    frame.replaceChildren();
    const clip = make("div");
    clip.className = "workspace-live";
    frame.append(clip);
    clip.append(editor);
    editor.style.top = -index * metrics().pitch + "px";
    frame.classList.add("active");
    if (caret && focused) EditorDOM.selectPoint(caret.a, caret.f);
    if (scroll) frame.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  function rebuild() {
    if (!editor.isConnected || !window.EditorPages) return;
    captureTemplate();
    if (!spread) {
      resize();
      return;
    }
    const caret = window.EditorDOM?.selection(),
      focused = editor.contains(document.activeElement);
    const m = metrics();
    active = Math.min(active, m.count - 1);
    single.append(editor);
    editor.style.top = "0px";
    observer?.disconnect();
    grid.replaceChildren();
    frames = [];
    for (let i = 0; i < m.count; i++) {
      const frame = make("div");
      frame.className = "workspace-page";
      frame.dataset.page = String(i);
      frame.setAttribute("aria-label", i + 1 + "페이지");
      frame.style.width = m.width + "px";
      frame.style.height = m.height + "px";
      frames.push(frame);
      grid.append(frame);
    }
    activate(active);
    if (caret && focused) EditorDOM.selectPoint(caret.a, caret.f);
    observer = new IntersectionObserver(
      (items) => {
        for (const item of items) {
          const i = +item.target.dataset.page;
          if (item.isIntersecting) paintFrame(i);
          else if (i !== active) item.target.replaceChildren();
        }
      },
      { root: wrap, rootMargin: "600px" },
    );
    frames.forEach((n) => observer.observe(n));
    for (let i = 0; i < Math.min(4, frames.length); i++) paintFrame(i);
    resize();
  }
  mode.onchange = () => {
    syncSelect(mode);
    const selection = window.EditorDOM?.selection();
    active = sourcePage();
    single.append(editor);
    editor.style.top = "0px";
    observer?.disconnect();
    spread = mode.value !== "single";
    fitSpread = mode.value !== "spread-free";
    if (!fitSpread) zoom = 1;
    grid.hidden = !spread;
    single.hidden = false;
    if (spread) EditorPages.setMode("pages");
    else EditorPages.layout();
    rebuild();
    single.hidden = spread;
    if (selection) EditorDOM.selectPoint(selection.a, selection.f);
  };
  function hit(x, y) {
    const r = document.caretRangeFromPoint?.(x, y);
    if (!r || !editor.contains(r.startContainer)) return null;
    const h = (
      r.startContainer.nodeType === 1
        ? r.startContainer
        : r.startContainer.parentElement
    ).closest(".doc-text,td");
    if (!h) return null;
    const pre = r.cloneRange();
    pre.selectNodeContents(h);
    pre.setEnd(r.startContainer, r.startOffset);
    return {
      id: h.closest(".doc-block").dataset.id,
      key:
        h.tagName === "TD" ? EditorDOM.row(h) + ":" + EditorDOM.col(h) : null,
      offset: EditorDOM.readText(pre.cloneContents()).length,
    };
  }
  stage.addEventListener(
    "pointerdown",
    (e) => {
      const frame = e.target.closest(".workspace-page");
      if (!spread || !frame || +frame.dataset.page === active || e.button !== 0)
        return;
      e.preventDefault();
      e.stopPropagation();
      activate(+frame.dataset.page);
      const p = hit(e.clientX, e.clientY);
      if (p) {
        EditorDOM.selectPoint(p);
        drag = { anchor: p, id: e.pointerId };
        stage.setPointerCapture(e.pointerId);
      }
    },
    true,
  );
  stage.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const frame = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest(".workspace-page");
    if (frame && +frame.dataset.page !== active) activate(+frame.dataset.page);
    const p = hit(e.clientX, e.clientY);
    if (p) EditorDOM.selectPoint(drag.anchor, p);
  });
  stage.addEventListener("pointerup", () => (drag = null));
  document.addEventListener("selectionchange", () => {
    if (!spread || present || drag) return;
    const p = sourcePage();
    if (p !== active) activate(p, true);
  });
  document.addEventListener("editor-layout-start", () => {
    layoutZoom = stage.style.zoom;
    stage.style.zoom = 1;
    editor.style.zoom = 1;
  });
  document.addEventListener("editor-layout-ready", () => {
    if (!present) rebuild();
    else captureTemplate();
  });
  document.addEventListener("editor-layout-finished", () => {
    if (layoutZoom !== null) {
      stage.style.zoom = layoutZoom;
      layoutZoom = null;
    }
    resize();
  });
  window.addEventListener("resize", () => {
    clearTimeout(layoutTimer);
    layoutTimer = setTimeout(() => {
      resize();
      if (present) {
        placeToolbar();
        fitPresentation(present.fit);
      }
    }, 80);
  });
  window.addEventListener("ui289-theme-changed", () =>
    requestAnimationFrame(() => {
      resize();
      EditorPages.layout();
    }),
  );
  file.onchange = async () => {
    const f = file.files[0];
    if (!f) return;
    try {
      if (f.size > 100e6) throw Error("100MB 이하의 파일을 사용해 주세요.");
      status.textContent = "발표 자료를 불러오는 중";
      const data = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result.split(",")[1]);
        r.onerror = reject;
        r.readAsDataURL(f);
      });
      media = await post("presentation-import", { name: f.name, data });
      mediaSourceData = data;
      loadedShow = null;
      await refreshFiles();
      files.value = media.id;
      syncSelect(files);
      native.hidden = !media.nativeAvailable;
      status.textContent =
        media.name +
        " · " +
        media.pages.length +
        "쪽" +
        (media.hasAnimations
          ? " · 공통 발표는 정적 화면, 원본 재생은 애니메이션 유지"
          : "");
    } catch (e) {
      status.textContent = e.message;
    } finally {
      file.value = "";
    }
  };
  async function refreshFiles() {
    try {
      const v = await get("presentation-files");
      files.replaceChildren(new Option("문서 본문 발표", ""));
      for (const m of v.files) files.append(new Option(m.name, m.id));
    } catch (e) {
      status.textContent = e.message;
    }
  }
  files.onchange = async () => {
    try {
      media = files.value
        ? await get("presentation-media?id=" + files.value)
        : null;
      mediaSourceData = "";
      loadedShow = null;
      native.hidden = !media?.nativeAvailable;
      status.textContent = media?.name || "문서 본문 발표";
    } catch (e) {
      status.textContent = e.message;
    }
  };
  refreshFiles();
  const prefsDefault = {
    penColor: "#E64646",
    penWidth: 2.5,
    penOpacity: 1,
    penDash: "solid",
    penDashScale: 1,
    penCap: "round",
    penJoin: "round",
    highlightDash: "solid",
    highlightDashScale: 1,
    highlightSmoothing: 0.65,
    eraserRadius: 12,
    eraserMode: "stroke",
    highlightColor: "#FFE04A",
    highlightWidth: 24,
    highlightOpacity: 0.35,
    highlightBrightness: 1,
    highlightStyle: "marker",
    waveDensity: 0.035,
    smoothing: 0.65,
    motion: 0.65,
    lightMode: "spotlight",
    lightRadius: 150,
    lightDim: 0.7,
    lightSoftness: 0.7,
    lightColor: "#FFE889",
    ringSize: 54,
    ringWidth: 3,
    ringGlow: 0.45,
    laserSize: 9,
    laserTrail: 0.25,
    laserColor: "#F04444",
    shapeColor: "#E64646",
    shapeWidth: 3,
    shapeDash: "solid",
    shapeType: "rectangle",
    toolbarX: 0.5,
    toolbarY: 0.88,
    toolbarVertical: 0,
    toolbarSnap: 0,
  };
  let prefs = { ...prefsDefault },
    strokes = new Map(),
    pending = [],
    saving = false,
    prefTimer = 0,
    prefPatch = {},
    inkVersion = 0,
    undoInk = [],
    redoInk = [];
  function docKey() {
    if (loadedShow?.projectId) return loadedShow.projectId;
    if (loadedShow?.docKey) return loadedShow.docKey;
    if (media) return "media:" + media.id;
    if (window.MemoNotebookId) return "memo:" + window.MemoNotebookId;
    return (
      "document:" + (window.EditorDocumentIdentity?.()?.id || "shared-draft")
    );
  }
  function showPageCount() {
    return media
      ? media.pages.length
      : loadedShow?.document?.meta?.count || metrics().count;
  }
  function cleanShowTemplate(html) {
    const parsed = new DOMParser().parseFromString(
      `<body>${html}</body>`,
      "text/html",
    );
    parsed
      .querySelectorAll("script,iframe,object,embed,form,foreignObject")
      .forEach((n) => n.remove());
    for (const el of parsed.body.querySelectorAll("*"))
      for (const a of [...el.attributes]) {
        if (
          /^on/i.test(a.name) ||
          ((a.name === "href" || a.name === "src") &&
            /^\s*javascript:/i.test(a.value))
        )
          el.removeAttribute(a.name);
      }
    return parsed.body.firstElementChild;
  }
  async function saveShow(asCopy = false, inkMode = "ink") {
    if (!present) return;
    const existingHandle = showFileHandle;
    if (asCopy) showFileHandle = null;
    if (media && !mediaSourceData) {
      inkStatus(
        "이 발표 자료는 원본 파일을 다시 불러온 뒤 휴대용 발표 파일로 저장할 수 있습니다.",
      );
      showFileHandle = existingHandle;
      return false;
    }
    if (!media && !template) captureTemplate();
    if (!loadedShow?.projectId) {
      const projectId = "show:" + crypto.randomUUID();
      loadedShow = { ...(loadedShow || {}), projectId, uid: projectId };
      present.doc = projectId;
      for (const stroke of strokes.values())
        queue({ doc: projectId, op: "put", stroke });
    }
    const bundle = {
      format: "ASEA_SHOW",
      version: 1,
      projectId: inkMode === "clean" ? "show:"+crypto.randomUUID() : loadedShow.projectId,
      title: media?.name || "문서 발표",
      created: new Date().toISOString(),
      media: media
        ? {
            name: media.name,
            kind: media.kind,
            data: mediaSourceData.split(",").at(-1),
          }
        : null,
      document: media
        ? null
        : { meta: metrics(), html: template?.outerHTML || "" },
      strokes: inkMode === "clean" ? [] : [...strokes.values()],
      settings: { ...prefs },
      ui: {
        toolbar: present.toolbarPosition || toolbarLayout(),
        lightMode: present.lightMode,
      },
    };
    const blob = new Blob([JSON.stringify(bundle)], {
        type: "application/vnd.asea.show+json",
      }),
      name = (bundle.title || "presentation")
        .replace(/[\\/:*?"<>|]/g, "_")
        .replace(/\.[^.]+$/, ""),
      filename = `${name}${inkMode==="clean"?"_필기없음":inkMode==="both"?"_필기포함":""}.show289`;
    try {
      if(inkMode==='both') {
        if(!window.showDirectoryPicker)throw Error('이 브라우저에서는 필기 포함본과 필기 없는 본을 각각 저장하세요.');
        const folder=await window.showDirectoryPicker({mode:'readwrite'});
        for(const [suffix,value] of [['_필기포함',bundle],['_필기없음',{...bundle,projectId:'show:'+crypto.randomUUID(),strokes:[]}]]) {
          const filename=name+suffix+'.show289';
          let exists=false;try{await folder.getFileHandle(filename);exists=true;}catch(e){if(e.name!=='NotFoundError')throw e;}
          if(exists)throw Error('같은 이름의 발표 파일이 있습니다. 다른 폴더를 선택하세요: '+filename);
        }
        for(const [suffix,value] of [['_필기포함',bundle],['_필기없음',{...bundle,projectId:'show:'+crypto.randomUUID(),strokes:[]}]]) {
          const handle=await folder.getFileHandle(name+suffix+'.show289',{create:true}),stream=await handle.createWritable();await stream.write(JSON.stringify(value));await stream.close();
        }
        showFileHandle=existingHandle;inkStatus('필기 포함본과 필기 없는 본을 저장했습니다.');return true;
      }
      if (showFileHandle) {
        const w = await showFileHandle.createWritable();
        await w.write(blob);
        await w.close();
      } else if (window.showSaveFilePicker) {
        showFileHandle = await window.showSaveFilePicker({
          suggestedName: filename,
          types: [
            {
              description: "ASEA 발표 프로젝트",
              accept: { "application/vnd.asea.show+json": [".show289"] },
            },
          ],
        });
        const w = await showFileHandle.createWritable();
        await w.write(blob);
        await w.close();
      } else {
        const url = URL.createObjectURL(blob),
          a = make("a");
        a.href = url;
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 3000);
      }
      inkStatus("발표 프로젝트 파일을 저장했습니다.");
      if (asCopy) showFileHandle = existingHandle;
      return true;
    } catch (e) {
      showFileHandle = existingHandle;
      if (e.name !== "AbortError")
        inkStatus("발표 파일 저장 실패: " + e.message);
    }
    return false;
  }
  async function loadShowFile(f, handle = null) {
    if (!f) return;
    if (present) {
      status.textContent =
        "현재 전체화면 발표를 먼저 종료한 뒤 발표 프로젝트를 여십시오.";
      return;
    }
    try {
      if (f.size > 150_000_000)
        throw Error("150MB 이하 발표 프로젝트 파일만 열 수 있습니다.");
      const v = JSON.parse(await f.text());
      if (v.format !== "ASEA_SHOW" || v.version !== 1)
        throw Error("지원하지 않는 발표 프로젝트 형식입니다.");
      if (v.media) {
        if (!v.media.data) throw Error("발표 원본 파일 데이터가 없습니다.");
        media = await post("presentation-import", {
          name: v.media.name || "presentation.pdf",
          data: v.media.data,
        });
        mediaSourceData = `data:application/${v.media.kind || "pdf"};base64,${v.media.data}`;
      } else {
        media = null;
        mediaSourceData = "";
        if (!v.document?.html || !v.document?.meta)
          throw Error("문서 발표 페이지 정보가 없습니다.");
      }
      const documentNode = !v.media ? cleanShowTemplate(v.document.html) : null;
      const projectId = v.projectId || "show:" + crypto.randomUUID();
      loadedShow = {
        ...v,
        projectId,
        uid: projectId,
        document: v.document ? { ...v.document, node: documentNode } : null,
      };
      showFileHandle = handle;
      prefs = { ...prefsDefault, ...v.settings };
      if (present) stopPresentation();
      status.textContent = `${v.title || f.name} 발표 프로젝트를 열었습니다. F5로 전체화면 실행`;
      if (media) {
        await refreshFiles();
        files.value = media.id;
        syncSelect(files);
        native.hidden = !media.nativeAvailable;
      }
    } catch (e) {
      status.textContent = "발표 파일 열기 실패: " + e.message;
    }
  }
  projectFile.onchange = async () => {
    try {
      await loadShowFile(projectFile.files?.[0]);
    } finally {
      projectFile.value = "";
    }
  };
  async function openShowProject() {
    if (!window.showOpenFilePicker) {
      projectFile.click();
      return;
    }
    try {
      const [handle] = await window.showOpenFilePicker({
        multiple: false,
        types: [
          {
            description: "ASEA 발표 프로젝트",
            accept: { "application/vnd.asea.show+json": [".show289", ".json"] },
          },
        ],
      });
      await loadShowFile(await handle.getFile(), handle);
    } catch (e) {
      if (e.name !== "AbortError")
        status.textContent = "발표 파일 열기 실패: " + e.message;
    }
  }
  async function loadInk() {
    const key = present?.doc,
      version = inkVersion;
    if (!key) return;
    try {
      const v = await get("presentation-state?doc=" + encodeURIComponent(key));
      if (present?.doc !== key || present.drawing || inkVersion !== version)
        return;
      prefs = { ...prefsDefault, ...v.settings, ...prefPatch };
      if (!present.toolbarRestored) {
        present.toolbarRestored = true;
        present.toolbarPosition = loadedShow?.ui?.toolbar || toolbarLayout();
        present.lightMode = loadedShow?.ui?.lightMode || prefs.lightMode;
        placeToolbar();
        updateLight();
      }
      const local = new Map(strokes);
      strokes = new Map(v.strokes.map((s) => [s.id, s]));
      for (const op of pending.filter((p) => p.doc === key)) {
        if (op.op === "put") strokes.set(op.stroke.id, op.stroke);
        else strokes.delete(op.id);
      }
      if (present.drawing)
        for (const [id, s] of local) if (!strokes.has(id)) strokes.set(id, s);
      syncTools();
      drawInk();
      return v;
      inkStatus("공통 필기 불러옴");
    } catch (e) {
      inkStatus(e.message);
      return null;
    }
  }
  function inkStatus(text) {
    if (present) present.message.textContent = text;
  }
  let savingPromise = null;
  function drain() {
    if (savingPromise) return savingPromise;
    saving = true;
    savingPromise = (async () => {
      try {
        while (pending.length) {
          const v = pending[0];
          await post("presentation-ink", v);
          pending.shift();
        }
        inkStatus("공통 저장됨");
      } catch (e) {
        inkStatus("저장 대기 · " + e.message);
      } finally {
        saving = false;
        savingPromise = null;
      }
    })();
    return savingPromise;
  }

  function queue(v) {
    inkVersion++;
    pending.push(v);
    drain();
  }
  function changePref(key, value) {
    prefs[key] = value;
    prefPatch[key] = value;
    clearTimeout(prefTimer);
    prefTimer = setTimeout(async () => {
      const patch = { ...prefPatch };
      try {
        await post("presentation-preferences", patch);
        for (const [k, v] of Object.entries(patch))
          if (prefPatch[k] === v) delete prefPatch[k];
        inkStatus("도구 설정 저장됨");
      } catch (e) {
        inkStatus("설정 저장 실패 · " + e.message);
      }
    }, 250);
  }
  function bounded(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }
  function inkPoint(e) {
    const r = present.paper.getBoundingClientRect();
    return [
      bounded((e.clientX - r.left) / r.width, 0, 1),
      bounded((e.clientY - r.top) / r.height, 0, 1),
    ];
  }
  function inkPolyline(s) {
    if (s.tool !== "shape") return s.points;
    const [a, b] = [s.points[0], s.points.at(-1)],
      x = Math.min(a[0], b[0]),
      y = Math.min(a[1], b[1]),
      w = Math.abs(b[0] - a[0]),
      h = Math.abs(b[1] - a[1]);
    if (s.shapeType === "triangle")
      return [
        [x + w / 2, y],
        [x + w, y + h],
        [x, y + h],
        [x + w / 2, y],
      ];
    if (s.shapeType === "circle")
      return Array.from({ length: 25 }, (_, i) => [
        x + w / 2 + (Math.cos((i / 24) * Math.PI * 2) * w) / 2,
        y + h / 2 + (Math.sin((i / 24) * Math.PI * 2) * h) / 2,
      ]);
    if (s.shapeType === "square") {
      const z = Math.max(w, h);
      return [
        [x, y],
        [x + z, y],
        [x + z, y + z],
        [x, y + z],
        [x, y],
      ];
    }
    return [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
      [x, y],
    ];
  }
  function pointSegmentGap(p, a, b) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      t = bounded(
        ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
        0,
        1,
      );
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  }
  function segmentsNear(a, b, c, d, radius) {
    const cross = (u, v, w) =>
        (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]),
      overlap =
        Math.max(Math.min(a[0], b[0]), Math.min(c[0], d[0])) <=
          Math.min(Math.max(a[0], b[0]), Math.max(c[0], d[0])) &&
        Math.max(Math.min(a[1], b[1]), Math.min(c[1], d[1])) <=
          Math.min(Math.max(a[1], b[1]), Math.max(c[1], d[1])),
      hit =
        overlap &&
        cross(a, b, c) * cross(a, b, d) <= 0 &&
        cross(c, d, a) * cross(c, d, b) <= 0;
    return (
      hit ||
      Math.min(
        pointSegmentGap(a, c, d),
        pointSegmentGap(b, c, d),
        pointSegmentGap(c, a, b),
        pointSegmentGap(d, a, b),
      ) <= radius
    );
  }
  function magneticPoint(p) {
    let best = null,
      dist = 12 / Math.max(present.width, present.height);
    for (const s of strokes.values())
      if (s.page === present.page)
        for (const q of [s.points[0], s.points.at(-1)]) {
          const d = Math.hypot(
            (p[0] - q[0]) * present.width,
            (p[1] - q[1]) * present.height,
          );
          if (d < dist) {
            best = q;
            dist = d;
          }
        }
    return best || p;
  }
  function pointHitsStroke(s, p, radius = 6) {
    const pts = inkPolyline(s).map((q) => [
        q[0] * present.width,
        q[1] * present.height,
      ]),
      q = [p[0] * present.width, p[1] * present.height],
      limit = Math.max(radius, s.width / 2 + radius);
    if (pts.length === 1)
      return Math.hypot(q[0] - pts[0][0], q[1] - pts[0][1]) <= limit;
    return pts.slice(1).some((v, i) => pointSegmentGap(q, pts[i], v) <= limit);
  }
  function nicePath(s, w, h) {
    let raw = s.points.map((p) => [p[0] * w, p[1] * h]);
    if (!raw.length) return "";
    if (s.tool === "shape") {
      const a = raw[0],
        b = raw.at(-1),
        x = Math.min(a[0], b[0]),
        y = Math.min(a[1], b[1]),
        rw = Math.abs(b[0] - a[0]),
        rh = Math.abs(b[1] - a[1]);
      if (s.shapeType === "circle")
        return `M${x + rw / 2},${y} a${rw / 2},${rh / 2} 0 1,0 0,${rh} a${rw / 2},${rh / 2} 0 1,0 0,-${rh}`;
      if (s.shapeType === "triangle")
        return `M${x + rw / 2},${y} L${x + rw},${y + rh} L${x},${y + rh} Z`;
      if (s.shapeType === "square") {
        const side = Math.max(rw, rh);
        return `M${x},${y} H${x + side} V${y + side} H${x} Z`;
      }
      return `M${x},${y} H${x + rw} V${y + rh} H${x} Z`;
    }
    if (s.style === "wavy" && raw.length > 1) {
      const out = [raw[0]],
        wavelength = Math.max(6, (s.waveDensity || 0.035) * Math.min(w, h)),
        amplitude = Math.max(1, Math.min(6, s.width * 0.35));
      let distance = 0;
      for (let i = 1; i < raw.length; i++) {
        const a = raw[i - 1],
          b = raw[i],
          len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!len) continue;
        const steps = Math.max(1, Math.ceil(len / 4));
        for (let j = 1; j <= steps; j++) {
          const t = j / steps,
            d = distance + len * t,
            wave = Math.sin((d / wavelength) * Math.PI * 2) * amplitude,
            nx = -(b[1] - a[1]) / len,
            ny = (b[0] - a[0]) / len;
          out.push([
            a[0] + (b[0] - a[0]) * t + nx * wave,
            a[1] + (b[1] - a[1]) * t + ny * wave,
          ]);
        }
        distance += len;
      }
      raw = out;
    }
    if (raw.length === 1) return "M" + raw[0].join(",") + " l.01,.01";
    const amount = s.smoothing ?? 0.65,
      first = raw[0],
      last = raw.at(-1),
      dist = Math.hypot(last[0] - first[0], last[1] - first[1]);
    if (s.style !== "wavy" && amount > 0.15 && dist > 25) {
      const deviation =
        Math.sqrt(
          raw.reduce(
            (sum, p) =>
              sum +
              ((last[0] - first[0]) * (first[1] - p[1]) -
                (first[0] - p[0]) * (last[1] - first[1])) **
                2,
            0,
          ) / raw.length,
        ) / dist;
      if (deviation < 2 + amount * 7)
        return "M" + first.join(",") + " L" + last.join(",");
    }
    const xs = raw.map((p) => p[0]),
      ys = raw.map((p) => p[1]),
      x = Math.min(...xs),
      y = Math.min(...ys),
      rw = Math.max(...xs) - x,
      rh = Math.max(...ys) - y;
    if (
      s.style !== "wavy" &&
      amount > 0.45 &&
      raw.length > 15 &&
      rw > 25 &&
      rh > 25 &&
      dist < Math.max(rw, rh) * 0.16
    ) {
      const cx = x + rw / 2,
        cy = y + rh / 2,
        error =
          raw.reduce(
            (sum, p) =>
              sum +
              Math.abs(
                ((p[0] - cx) / (rw / 2)) ** 2 +
                  ((p[1] - cy) / (rh / 2)) ** 2 -
                  1,
              ),
            0,
          ) / raw.length;
      if (error < 0.28)
        return (
          "M" +
          x +
          "," +
          cy +
          " a" +
          rw / 2 +
          "," +
          rh / 2 +
          " 0 1,0 " +
          rw +
          ",0 a" +
          rw / 2 +
          "," +
          rh / 2 +
          " 0 1,0 " +
          -rw +
          ",0"
        );
    }
    const p = [first];
    for (let i = 1; i < raw.length; i++) {
      const prev = p.at(-1),
        v = raw[i],
        alpha = 1 - amount * 0.62;
      p.push([
        prev[0] + (v[0] - prev[0]) * alpha,
        prev[1] + (v[1] - prev[1]) * alpha,
      ]);
    }
    p[p.length - 1] = last;
    let d = "M" + p[0].join(",");
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[Math.max(0, i - 1)],
        b = p[i],
        c = p[i + 1],
        e = p[Math.min(p.length - 1, i + 2)],
        t = amount / 6;
      d +=
        " C" +
        [
          b[0] + (c[0] - a[0]) * t,
          b[1] + (c[1] - a[1]) * t,
          c[0] - (e[0] - b[0]) * t,
          c[1] - (e[1] - b[1]) * t,
          c[0],
          c[1],
        ].join(",");
    }
    return d;
  }
  function pathFor(s) {
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.dataset.id = s.id;
    p.dataset.tool = s.tool;
    p.setAttribute("d", nicePath(s, present.width, present.height));
    p.setAttribute("stroke", s.color);
    p.setAttribute("stroke-width", s.width);
    p.setAttribute("opacity", s.opacity);
    const dashScale = s.dashScale || 1;
    p.style.strokeLinecap = s.cap || "round";
    p.style.strokeLinejoin = s.join || "round";
    if (s.dash === "dashed")
      p.setAttribute(
        "stroke-dasharray",
        `${s.width * 3 * dashScale} ${s.width * 2 * dashScale}`,
      );
    if (s.dash === "dotted")
      p.setAttribute(
        "stroke-dasharray",
        `${s.width * dashScale} ${s.width * 2 * dashScale}`,
      );
    if (present.selectedId === s.id || present.selectedIds.has(s.id))
      p.classList.add("ink-selected");
    p.style.pointerEvents = "none";
    return p;
  }
  function drawInk() {
    if (!present) return;
    present.svg.replaceChildren();
    for (const s of strokes.values())
      if (s.page === present.page) present.svg.append(pathFor(s));
  }
  function bright(hex, b) {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return (
      "#" +
      rgb
        .map((c) =>
          Math.round(b <= 1 ? c * b : c + ((255 - c) * (b - 1)) / 0.8),
        )
        .map((c) => bounded(c, 0, 255).toString(16).padStart(2, "0"))
        .join("")
    );
  }
  function pageInfo(index) {
    if (media) return media.pages[index];
    if (loadedShow?.document?.meta)
      return {
        width: loadedShow.document.meta.width,
        height: loadedShow.document.meta.height,
      };
    const m = metrics();
    return { width: m.width, height: m.height };
  }
  function setPage(index) {
    if (!present) return;
    closeToolMenus();
    present.selectedId = "";
    present.selectedIds.clear();
    const count = showPageCount();
    present.page = bounded(index, 0, count - 1);
    const info = pageInfo(present.page);
    present.width = info.width;
    present.height = info.height;
    present.paper.style.width = info.width + "px";
    present.paper.style.height = info.height + "px";
    present.paper.querySelector(":scope > :not(svg)")?.remove();
    if (media) {
      const img = make("img");
      img.alt = present.page + 1 + "페이지";
      img.src = window.EditorRuntime?.mediaPageURL?.(media.id,present.page) || "presentation-page/" + media.id + "/" + present.page + ".png";
      img.onerror = () =>
        inkStatus("페이지 이미지 동기화 또는 변환을 기다리고 있습니다.");
      present.paper.prepend(img);
    } else {
      if (loadedShow?.document?.node) {
        const clone = loadedShow.document.node.cloneNode(true);
        clone.style.top =
          -(present.page * (loadedShow.document.meta.pitch || present.height)) +
          "px";
        present.paper.prepend(clone);
      } else {
        if (!template) captureTemplate();
        present.paper.prepend(clonePage(present.page));
      }
    }
    present.svg.setAttribute(
      "viewBox",
      "0 0 " + info.width + " " + info.height,
    );
    present.counter.textContent = present.page + 1 + " / " + count;
    uxSavePresentationPosition();
    uxUpdatePresenter();
    present.paper.animate([{ opacity: 0.2 }, { opacity: 1 }], {
      duration: 180,
      easing: "ease-out",
    });
    present.tx =
      present.ty =
      present.x =
      present.y =
      present.vx =
      present.vy =
        0;
    fitPresentation(present.fit);
    drawInk();
  }
  function panBounds() {
    if (!present) return { x: 0, y: 0 };
    return {
      x: Math.max(0, (present.width * present.scale - innerWidth) / 2 + 16),
      y: Math.max(
        0,
        (present.height * present.scale -
          (present.availableHeight || innerHeight - 24)) /
          2 +
          16,
      ),
    };
  }
  function fitPresentation(fit) {
    if (!present) return;
    present.fit = fit;
    present.availableHeight = innerHeight - 24;
    present.scale =
      typeof fit === "number"
        ? fit
        : fit === "width"
          ? (innerWidth - 32) / present.width
          : Math.min(
              (innerWidth - 32) / present.width,
              present.availableHeight / present.height,
            );
    present.scale = bounded(present.scale, 0.1, 4);
    const b = panBounds();
    present.tx = bounded(present.tx, -b.x, b.x);
    present.ty = bounded(present.ty, -b.y, b.y);
    if (fit === "width") {
      present.tx = 0;
      present.ty = b.y;
    }
    if (fit === "fit") {
      present.tx = 0;
      present.ty = 0;
    }
    present.x = present.tx;
    present.y = present.ty;
    present.vx = present.vy = 0;
    present.zoom.value =
      typeof fit === "number" ? String(Math.round(fit * 100)) : fit;
    syncSelect(present.zoom);
    present.raf && cancelAnimationFrame(present.raf);
    present.raf = 0;
    wake();
  }
  function wake() {
    if (present && !present.raf) {
      present.last = performance.now();
      present.raf = requestAnimationFrame(animate);
    }
  }
  function animate(now) {
    if (!present) return;
    const s = present,
      dt = Math.min(0.032, (now - s.last) / 1000 || 0.016);
    s.last = now;
    const speed = 460;
    if (s.keys.size) {
      if (s.keys.has("ArrowLeft")) s.tx += speed * dt;
      if (s.keys.has("ArrowRight")) s.tx -= speed * dt;
      if (s.keys.has("ArrowUp")) s.ty += speed * dt;
      if (s.keys.has("ArrowDown")) s.ty -= speed * dt;
    }
    const b = panBounds();
    s.tx = bounded(s.tx, -b.x, b.x);
    s.ty = bounded(s.ty, -b.y, b.y);
    const k = 70 + (1 - prefs.motion) * 230,
      damping = 2 * Math.sqrt(k);
    for (const axis of ["x", "y"]) {
      const target = axis === "x" ? s.tx : s.ty,
        v = axis === "x" ? "vx" : "vy";
      s[v] += (k * (target - s[axis]) - damping * s[v]) * dt;
      s[axis] += s[v] * dt;
      if (Math.abs(target - s[axis]) < 0.02 && Math.abs(s[v]) < 0.05) {
        s[axis] = target;
        s[v] = 0;
      }
    }
    const x = (innerWidth - s.width * s.scale) / 2 + s.x,
      y = ((s.availableHeight || innerHeight) - s.height * s.scale) / 2 + s.y;
    s.paper.style.transform =
      "translate(" + x + "px," + y + "px) scale(" + s.scale + ")";
    const moving =
      s.keys.size ||
      s.drag ||
      Math.abs(s.tx - s.x) > 0.02 ||
      Math.abs(s.ty - s.y) > 0.02 ||
      Math.abs(s.vx) + Math.abs(s.vy) > 0.1;
    s.raf = moving ? requestAnimationFrame(animate) : 0;
  }
  function syncTools() {
    if (!present) return;
    const s = present,
      high = s.tool === "highlight";
    s.overlay.dataset.tool = s.tool;
    s.overlay.dataset.light = s.lightMode || "off";
    s.lightPanel.dataset.mode = s.lightMode;
    for (const [name, n] of Object.entries(s.tools))
      n.setAttribute("aria-pressed", String(name === s.tool));
    const shape = s.tool === "shape",
      light = s.tool === "light",
      eraser = s.tool === "eraser";
    s.fields.width.min = high ? "4" : ".5";
    s.fields.width.max = high ? "80" : "24";
    s.fields.color.value = shape
      ? prefs.shapeColor
      : high
        ? prefs.highlightColor
        : prefs.penColor;
    s.fields.width.value = shape
      ? prefs.shapeWidth
      : high
        ? prefs.highlightWidth
        : prefs.penWidth;
    s.fields.opacity.value = high ? prefs.highlightOpacity : prefs.penOpacity;
    s.fields.brightness.value = prefs.highlightBrightness;
    s.fields.smoothing.value = prefs.smoothing;
    s.fields.motion.value = prefs.motion;
    s.fields.style.value = prefs.highlightStyle;
    s.fields.waveDensity.value = prefs.waveDensity;
    s.fields.dash.value = prefs.shapeDash;
    s.fields.shapeType.value = s.shapeType;
    for (const [key, value] of Object.entries({
      lightRadius: prefs.lightRadius,
      lightDim: prefs.lightDim,
      lightSoftness: prefs.lightSoftness,
      lightColor: prefs.lightColor,
      ringSize: prefs.ringSize,
      ringWidth: prefs.ringWidth,
      ringGlow: prefs.ringGlow,
      laserSize: prefs.laserSize,
      laserTrail: prefs.laserTrail,
      laserColor: prefs.laserColor,
    }))
      if (s.fields[key]) s.fields[key].value = value;
    s.settings.hidden = true;
    s.settings.dataset.mode = light
      ? "light"
      : shape
        ? "shape"
        : eraser
          ? "eraser"
          : high
            ? "highlight"
            : "pen";
    s.fields.brightness.closest("label").hidden = !high;
    s.fields.style.closest("label").hidden = !high;
    s.fields.waveDensity.closest("label").hidden =
      !high || prefs.highlightStyle !== "wavy";
    s.fields.dash.closest("label").hidden = !shape;
    s.fields.smoothing.closest("label").hidden = !["pen", "highlight"].includes(
      s.tool,
    );
    s.fields.opacity.closest("label").hidden = !["pen", "highlight"].includes(
      s.tool,
    );
    s.fields.motion.closest("label").hidden = s.tool !== "pan";
    s.fields.color.closest("label").hidden = ![
      "pen",
      "highlight",
      "shape",
    ].includes(s.tool);
    s.fields.width.closest("label").hidden = ![
      "pen",
      "highlight",
      "shape",
    ].includes(s.tool);
    s.lightPanel.hidden = !s.settingsOpen || !light;
    s.shapePanel.hidden = !s.settingsOpen || !shape;
    s.lightButtons.forEach((b, i) =>
      b.setAttribute(
        "aria-pressed",
        String(s.lightMode === ["spotlight", "ring", "laser"][i]),
      ),
    );
    s.svg.style.pointerEvents = "none";
    s.lightCursor.hidden = !light;
    drawInk();
  }
  function updateLight() {
    if (!present) return;
    const el = present.lightCursor;
    el.dataset.mode = present.lightMode;
    el.style.setProperty("--radius", `${prefs.lightRadius}px`);
    el.style.setProperty("--dim", prefs.lightDim);
    el.style.setProperty("--softness", prefs.lightSoftness);
    el.style.setProperty("--soft-edge", `${100 - prefs.lightSoftness * 42}%`);
    el.style.setProperty("--light-color", prefs.lightColor);
    el.style.setProperty("--ring-size", `${prefs.ringSize}px`);
    el.style.setProperty("--ring-width", `${prefs.ringWidth}px`);
    el.style.setProperty("--ring-glow", prefs.ringGlow);
    el.style.setProperty("--ring-blur", `${2 + prefs.ringGlow * 10}px`);
    el.style.setProperty("--laser-size", `${prefs.laserSize}px`);
    el.style.setProperty("--laser-color", prefs.laserColor);
    el.style.setProperty("--laserTrail", prefs.laserTrail);
  }
  function setLightMode(mode) {
    if (!present || !["spotlight", "ring", "laser"].includes(mode)) return;
    present.tool = "light";
    present.lightMode = mode;
    changePref("lightMode", mode);
    updateLight();
    syncTools();
    if (present.optionPanel) openToolOptions("light");
  }
  function toolbarLayout() {
    try {
      return {
        x: prefs.toolbarX,
        y: prefs.toolbarY,
        vertical: !!prefs.toolbarVertical,
        snap: !!prefs.toolbarSnap,
      };
    } catch {
      return {
        x: prefs.toolbarX,
        y: prefs.toolbarY,
        vertical: !!prefs.toolbarVertical,
        snap: !!prefs.toolbarSnap,
      };
    }
  }
  function persistToolbar() {
    if (!present) return;
    const r = present.toolbar.getBoundingClientRect(),
      maxX = Math.max(1, innerWidth - r.width),
      maxY = Math.max(1, innerHeight - r.height);
    const v = {
      x: bounded(r.left / maxX, 0, 1),
      y: bounded(r.top / maxY, 0, 1),
      vertical: present.toolbar.classList.contains("vertical"),
      snap: !!present.snap,
      lightMode: present.lightMode,
    };
    try {
      localStorage.setItem("presentation-toolbar-v1", JSON.stringify(v));
    } catch {}
    present.toolbarPosition = v;
    changePref("toolbarX", v.x);
    changePref("toolbarY", v.y);
    changePref("toolbarVertical", v.vertical ? 1 : 0);
    changePref("toolbarSnap", v.snap ? 1 : 0);
  }
  function placeToolbar() {
    if (!present) return;
    const s = present,
      v = s.toolbarPosition ||
        loadedShow?.ui?.toolbar ||
        toolbarLayout() || { x: 0.5, y: 0.88, vertical: false, snap: false },
      el = s.toolbar;
    el.classList.toggle("vertical", !!v.vertical);
    el.classList.toggle("snap-enabled", !!v.snap);
    s.snap = !!v.snap;
    el.style.transform = "none";
    el.style.left = "0px";
    el.style.top = "0px";
    el.style.bottom = "auto";
    const r = el.getBoundingClientRect(),
      x = bounded(
        (v.x ?? 0.5) * Math.max(0, innerWidth - r.width),
        0,
        Math.max(0, innerWidth - r.width),
      ),
      y = bounded(
        (v.y ?? 0.88) * Math.max(0, innerHeight - r.height),
        0,
        Math.max(0, innerHeight - r.height),
      );
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    if (s.optionPanel)
      placeFloatingPanel(s.optionPanel, s.tools[s.optionsTool] || s.tools.pen);
    if (s.shapeMenu) placeFloatingPanel(s.shapeMenu, s.tools.shape);
    s.toolbarPosition = {
      ...v,
      x: x / Math.max(1, innerWidth - r.width),
      y: y / Math.max(1, innerHeight - r.height),
    };
  }
  function installToolbarDrag(s, handle) {
    handle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const r = s.toolbar.getBoundingClientRect();
      s.toolbarDrag = {
        x: e.clientX,
        y: e.clientY,
        left: r.left,
        top: r.top,
        id: e.pointerId,
      };
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener("pointermove", (e) => {
      if (!s.toolbarDrag) return;
      const d = s.toolbarDrag;
      s.toolbar.style.left = `${bounded(d.left + e.clientX - d.x, 0, innerWidth - s.toolbar.offsetWidth)}px`;
      s.toolbar.style.top = `${bounded(d.top + e.clientY - d.y, 0, innerHeight - s.toolbar.offsetHeight)}px`;
    });
    const end = (e) => {
      if (!s.toolbarDrag) return;
      s.toolbarDrag = null;
      if (s.snap) {
        const r = s.toolbar.getBoundingClientRect(),
          edge = 24,
          x =
            r.left < edge
              ? 0
              : r.right > innerWidth - edge
                ? innerWidth - r.width
                : r.left,
          y =
            r.top < edge
              ? 0
              : r.bottom > innerHeight - edge
                ? innerHeight - r.height
                : r.top;
        s.toolbar.style.left = `${x}px`;
        s.toolbar.style.top = `${y}px`;
      }
      persistToolbar();
    };
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }
  function toggleToolbarOrientation() {
    if (!present) return;
    present.toolbar.classList.toggle("vertical");
    persistToolbar();
    placeToolbar();
    fitPresentation(present.fit);
  }
  function toggleToolbarSnap() {
    if (!present) return;
    present.snap = !present.snap;
    present.toolbar.classList.toggle("snap-enabled", present.snap);
    if (present.snap) {
      const r = present.toolbar.getBoundingClientRect(),
        x = r.left < innerWidth / 2 ? 0 : innerWidth - r.width,
        y = r.top < innerHeight / 2 ? 0 : innerHeight - r.height;
      present.toolbar.style.left = `${x}px`;
      present.toolbar.style.top = `${y}px`;
    }
    persistToolbar();
  }
  const toolNames = {
    pen: "펜",
    highlight: "형광펜",
    eraser: "지우개",
    shape: "도형",
    pan: "이동",
    select: "개체 선택",
    light: "조명",
  };
  function clearAnnotationSelection() {
    if (!present) return;
    present.selectedId = "";
    present.selectedIds.clear();
    drawInk();
  }
  function selectPageAnnotations() {
    if (!present) return;
    present.selectedId = "";
    present.selectedIds = new Set(
      [...strokes.values()]
        .filter((s) => s.page === present.page)
        .map((s) => s.id),
    );
    drawInk();
    inkStatus(
      `현재 페이지 주석 ${present.selectedIds.size}개 선택 · Delete로 삭제`,
    );
  }
  function deleteSelectedAnnotations() {
    if (!present) return;
    const ids = new Set([...present.selectedIds, present.selectedId]);
    const removed = [...strokes.values()].filter(
      (s) => s.page === present.page && ids.has(s.id),
    );
    if (!removed.length) {
      inkStatus("선택한 주석이 없습니다. Ctrl+A로 현재 페이지를 선택하세요.");
      return;
    }
    for (const s of removed) {
      strokes.delete(s.id);
      queue({ doc: present.doc, op: "delete", id: s.id });
    }
    undoInk.push({ kind: "delete-many", strokes: removed });
    redoInk = [];
    clearAnnotationSelection();
    inkStatus(`주석 ${removed.length}개 삭제 · Z로 복원`);
  }
  function closeToolMenus() {
    if (!present) return;
    present.optionPanel?.remove();
    present.shapeMenu?.remove();
    present.optionPanel = null;
    present.shapeMenu = null;
    present.optionsTool = null;
  }
  function placeFloatingPanel(panel, anchor) {
    if (!present || !panel) return;
    const a = anchor.getBoundingClientRect(),
      vertical = present.toolbar.classList.contains("vertical");
    panel.style.maxHeight = Math.max(100, innerHeight - 16) + "px";
    const r = panel.getBoundingClientRect(),
      gap = 7;
    let x, y;
    if (vertical) {
      x = a.left > innerWidth / 2 ? a.left - r.width - gap : a.right + gap;
      y = a.top;
    } else {
      x = a.left;
      y = a.top > innerHeight / 2 ? a.top - r.height - gap : a.bottom + gap;
    }
    x = bounded(x, 8, Math.max(8, innerWidth - r.width - 8));
    y = bounded(y, 8, Math.max(8, innerHeight - r.height - 8));
    panel.style.left = x + "px";
    panel.style.top = y + "px";
    panel.dataset.openSide = vertical
      ? x < a.left
        ? "left"
        : "right"
      : y < a.top
        ? "above"
        : "below";
  }
  function openShapeMenu() {
    if (!present) return;
    closeToolMenus();
    setTool("shape");
    const panel = make("div");
    panel.className = "shape-picker";
    panel.setAttribute("role", "menu");
    panel.setAttribute("aria-label", "도형 선택");
    for (const [value, label, key, path] of [
      ["triangle", "삼각형", "T", "M12 3 22 21H2z"],
      ["square", "정사각형", "Q", "M4 4h16v16H4z"],
      ["rectangle", "직사각형", "J", "M2 6h20v12H2z"],
      ["circle", "동그라미", "C", "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18"],
    ]) {
      const b = iconButton(label, path, () => chooseShape(value), key);
      b.dataset.shape = value;
      b.append(make("span", label));
      panel.append(b);
    }
    present.shapeMenu = panel;
    present.overlay.append(panel);
    placeFloatingPanel(panel, present.tools.shape);
    panel.querySelector("button")?.focus({ preventScroll: true });
    panel.onkeydown = (e) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        const bs = [...panel.querySelectorAll("button")],
          i = bs.indexOf(document.activeElement),
          next =
            (i +
              (["ArrowUp", "ArrowLeft"].includes(e.key) ? -1 : 1) +
              bs.length) %
            bs.length;
        bs[next].focus();
      }
    };
  }
  function chooseShape(value) {
    if (!present) return;
    present.shapeType = value;
    changePref("shapeType", value);
    closeToolMenus();
    setTool("shape");
    present.overlay.focus({ preventScroll: true });
  }
  function installToolHold(button, open) {
    let timer = 0,
      held = false,
      start = null;
    const cancel = () => {
      clearTimeout(timer);
      timer = 0;
    };
    button.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      held = false;
      button.setPointerCapture(e.pointerId);
      start = [e.clientX, e.clientY];
      cancel();
      timer = setTimeout(() => {
        held = true;
        open();
      }, 450);
    });
    button.addEventListener("pointermove", (e) => {
      if (start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 9)
        cancel();
    });
    for (const t of ["pointerup", "pointercancel"])
      button.addEventListener(t, cancel);
    button.addEventListener(
      "click",
      (e) => {
        if (held) {
          held = false;
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },
      true,
    );
    button.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      open();
    });
  }
  function toolOptionSpecs(tool) {
    const colors = [
        ["pen", "penColor"],
        ["highlight", "highlightColor"],
        ["shape", "shapeColor"],
      ],
      color = colors.find((s) => s[0] === tool)?.[1];
    const common = color ? [[color, "색상", "color"]] : [];
    const lines = [
      ["solid", "실선"],
      ["dashed", "점선"],
      ["dotted", "둥근 점선"],
    ];
    if (tool === "pen")
      return [
        ...common,
        ["penWidth", "굵기", "number", 0.5, 24, 0.5],
        ["penOpacity", "불투명도", "number", 0.05, 1, 0.05],
        ["penDash", "선 종류", "select", lines],
        ["penDashScale", "점선 간격", "number", 0.5, 4, 0.25],
        [
          "penCap",
          "선 끝",
          "select",
          [
            ["round", "둥글게"],
            ["butt", "평평하게"],
            ["square", "사각형"],
          ],
        ],
        [
          "penJoin",
          "꺾임",
          "select",
          [
            ["round", "둥글게"],
            ["miter", "각지게"],
            ["bevel", "잘라내기"],
          ],
        ],
        ["smoothing", "선 보정", "number", 0, 1, 0.05],
      ];
    if (tool === "highlight")
      return [
        ...common,
        ["highlightWidth", "굵기", "number", 4, 80, 0.5],
        ["highlightOpacity", "불투명도", "number", 0.05, 0.85, 0.05],
        ["highlightBrightness", "밝기", "number", 0.3, 1.8, 0.05],
        [
          "highlightStyle",
          "표시 방식",
          "select",
          [
            ["marker", "형광펜"],
            ["wavy", "물결 밑줄"],
          ],
        ],
        ["highlightDash", "선 종류", "select", lines],
        ["highlightDashScale", "점선 간격", "number", 0.5, 4, 0.25],
        ["highlightSmoothing", "선 보정", "number", 0, 1, 0.05],
        ["waveDensity", "물결 간격", "number", 0.012, 0.08, 0.004],
      ];
    if (tool === "eraser")
      return [
        ["eraserRadius", "범위", "number", 4, 100, 1],
        [
          "eraserMode",
          "지우는 방법",
          "select",
          [
            ["stroke", "닿은 주석 지우기"],
            ["area", "사각형 영역 지우기"],
          ],
        ],
      ];
    if (tool === "shape")
      return [
        ...common,
        ["shapeWidth", "굵기", "number", 0.5, 24, 0.5],
        ["shapeDash", "선 종류", "select", lines],
        [
          "shapeType",
          "종류",
          "select",
          [
            ["triangle", "삼각형"],
            ["square", "정사각형"],
            ["rectangle", "직사각형"],
            ["circle", "동그라미"],
          ],
        ],
      ];
    if (tool === "light") {
      const key = present.lightMode;
      return key === "spotlight"
        ? [
            ["lightRadius", "크기", "number", 50, 420, 5],
            ["lightDim", "주변 어둡기", "number", 0.1, 0.9, 0.05],
            ["lightSoftness", "가장자리 보정", "number", 0.1, 1, 0.05],
            ["lightColor", "색상", "color"],
          ]
        : key === "ring"
          ? [
              ["ringSize", "크기", "number", 20, 140, 2],
              ["ringWidth", "굵기", "number", 1, 10, 0.5],
              ["ringGlow", "잔광", "number", 0, 1, 0.05],
              ["lightColor", "색상", "color"],
            ]
          : [
              ["laserSize", "크기", "number", 3, 24, 1],
              ["laserTrail", "잔상", "number", 0, 1, 0.05],
              ["laserColor", "색상", "color"],
            ];
    }
    if (tool === "select") return [];
    return [["motion", "이동 감속", "number", 0, 1, 0.05]];
  }
  function openToolOptions(tool = present?.tool) {
    if (!present) return;
    closeToolMenus();
    const panel = make("section");
    panel.className = "show-tool-options";
    panel.dataset.tool = tool;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", toolNames[tool] + " 설정");
    const head = make("header");
    head.append(
      make("strong", toolNames[tool] + " 설정"),
      button("닫기", closeToolMenus, "설정 닫기 (Esc)"),
    );
    panel.append(head);
    for (const [key, label, type, a, b, step] of toolOptionSpecs(tool)) {
      const row = make("label", label);
      row.className = "tool-option-row";
      row.dataset.key = key;
      let input;
      if (type === "select") input = select(toolNames[tool] + " " + label, a);
      else {
        input = make("input");
        input.type = type;
        input.setAttribute("aria-label", toolNames[tool] + " " + label);
        if (type === "number") {
          input.min = a;
          input.max = b;
          input.step = step;
        }
      }
      input.value = prefs[key];
      input.dataset.preference = key;
      row.append(input);
      panel.append(row);
      input.addEventListener(type === "select" ? "change" : "input", () => {
        let value =
          type === "number" ? bounded(Number(input.value), a, b) : input.value;
        if (type === "number" && (!input.value || !Number.isFinite(value)))
          return;
        changePref(key, value);
        if (key === "shapeType") present.shapeType = value;
        updateLight();
        syncTools();
      });
    }
    if (tool === "eraser" || tool === "select") {
      const actions = make("div");
      actions.className = "tool-option-actions";
      actions.append(
        button(
          "현재 페이지 전체 선택",
          selectPageAnnotations,
          "현재 페이지 전체 선택 (Ctrl+A)",
        ),
        button(
          "선택 삭제",
          deleteSelectedAnnotations,
          "선택 주석 삭제 (Delete)",
        ),
      );
      panel.append(actions);
      panel.append(make("small", "Shift+드래그: 영역 삭제 · 삭제 후 Z: 복원"));
    }
    present.optionsTool = tool;
    present.optionPanel = panel;
    present.overlay.append(panel);
    placeFloatingPanel(panel, present.tools[tool] || present.tools.pen);
  }
  function toggleToolOptions() {
    if (!present) return;
    if (present.optionPanel) closeToolMenus();
    else openToolOptions();
  }
  function focusToolbarDrag() {
    if (!present) return;
    closeToolMenus();
    present.toolbar
      .querySelector(".toolbar-drag-handle")
      .focus({ preventScroll: true });
    inkStatus("방향키로 도구 모음 이동 · Shift: 크게 이동 · Esc: 완료");
  }
  function moveToolbarKey(e) {
    const r = present.toolbar.getBoundingClientRect(),
      step = e.shiftKey ? 12 : 2;
    present.toolbar.style.left =
      bounded(
        r.left +
          (e.code === "ArrowLeft" ? -step : e.code === "ArrowRight" ? step : 0),
        0,
        innerWidth - r.width,
      ) + "px";
    present.toolbar.style.top =
      bounded(
        r.top +
          (e.code === "ArrowUp" ? -step : e.code === "ArrowDown" ? step : 0),
        0,
        innerHeight - r.height,
      ) + "px";
    persistToolbar();
  }

  function setTool(tool) {
    if (!present) return;
    const previous = present.tool;
    if(tool!=='shape'&&present.shapeMenu){present.shapeMenu.remove();present.shapeMenu=null;}
    if(previous!==tool)present.overlay.querySelectorAll('.ui289-pop').forEach(n=>n.remove());
    present.tool = tool;
    if (tool === "pan") present.lightCursor.hidden = true;
    if (tool === "light" && !present.lightMode) present.lightMode = "spotlight";
    syncTools();
    if (present.optionPanel && previous !== tool) openToolOptions(tool);
  }
  function uxSavePresentationPosition(){
    if(!present)return;const s=present;clearTimeout(s.uxPositionTimer);
    s.uxPositionTimer=setTimeout(()=>{post('presentation-ink',{doc:s.doc,op:'position',page:s.page,scale:s.scale,fit:s.fit,notes:s.uxNotes||{}}).catch(e=>inkStatus('발표 위치 저장 대기 · '+e.message));},800);
  }
  function uxOpenPresenter(){
    if(!present)return;const s=present;
    if(s.uxPresenter&&!s.uxPresenter.closed){s.uxPresenter.focus();return;}
    const win=window.open('','_blank','popup,width=1000,height=760');if(!win){inkStatus('발표자 화면 팝업을 허용하세요.');return;}
    s.uxPresenter=win;s.uxStarted=Date.now();
    win.document.write('<!doctype html><html lang="ko"><meta charset="utf-8"><title>발표자 화면 · 청중에게는 발표 화면을 공유하세요</title><style>body{font:16px sans-serif;margin:20px;background:#f3f5f5}main{display:flex;gap:16px}.pane{width:46%;height:330px;overflow:hidden;background:white;position:relative}.slide{transform-origin:top left;position:absolute;overflow:hidden}textarea{width:94%;height:150px}button{padding:10px;margin:8px}</style><h2 id="counter"></h2><main><div id="current" class="pane"></div><div id="next" class="pane"></div></main><p>현재 페이지 / 다음 페이지</p><textarea id="notes" placeholder="이 페이지의 발표 메모"></textarea><div><button id="back">이전</button><button id="forward">다음</button><span id="elapsed"></span></div></html>');win.document.close();
    for(const href of ['editor_document.css','editor_chrome.css']){const link=win.document.createElement('link');link.rel='stylesheet';link.href=new URL(href,location.href);win.document.head.append(link);}
    win.document.getElementById('back').onclick=()=>setPage(s.page-1);win.document.getElementById('forward').onclick=()=>setPage(s.page+1);
    win.document.getElementById('notes').oninput=e=>{s.uxNotes=s.uxNotes||{};s.uxNotes[s.page]=e.target.value;uxSavePresentationPosition();};
    s.uxPresenterTimer=setInterval(()=>{if(win.closed){clearInterval(s.uxPresenterTimer);return;}uxUpdatePresenter();},1000);uxUpdatePresenter();
  }
  function uxUpdatePresenter(){
    const s=present,win=s?.uxPresenter;if(!s||!win||win.closed)return;
    const doc=win.document;doc.getElementById('counter').textContent=(s.page+1)+' / '+showPageCount();doc.getElementById('elapsed').textContent='경과 '+Math.floor((Date.now()-s.uxStarted)/60000)+'분 '+Math.floor((Date.now()-s.uxStarted)/1000)%60+'초';
    const marker=s.page+':'+strokes.size+':'+s.scale;
    if(s.uxPresenterMarker===marker)return;s.uxPresenterMarker=marker;
    for(const [id,index] of [['current',s.page],['next',s.page+1]]){
      const pane=doc.getElementById(id);pane.replaceChildren();if(index>=showPageCount())continue;
      const info=pageInfo(index),slide=doc.createElement('div');slide.className='slide';slide.style.cssText='width:'+info.width+'px;height:'+info.height+'px;transform:scale('+Math.min(pane.clientWidth/info.width,pane.clientHeight/info.height)+')';
      if(index===s.page){for(const child of s.paper.childNodes)slide.append(doc.importNode(child,true));}
      else if(media){const img=doc.createElement('img');img.src=window.EditorRuntime?.mediaPageURL?.(media.id,index)||new URL('presentation-page/'+media.id+'/'+index+'.png',location.href);img.style.width='100%';slide.append(img);}
      else if(loadedShow?.document?.node){const clone=loadedShow.document.node.cloneNode(true);clone.style.top=-(index*(loadedShow.document.meta.pitch||info.height))+'px';slide.append(doc.importNode(clone,true));}
      else slide.append(doc.importNode(clonePage(index),true));
      pane.append(slide);
    }
    const notes=doc.getElementById('notes');if(doc.activeElement!==notes)notes.value=s.uxNotes?.[s.page]||'';
  }
  async function startPresentation(fit = "fit") {
    if (present) {
      fitPresentation(fit);
      return;
    }
    if (!media && !loadedShow?.document?.node) {
      EditorPages.setMode("pages");
      captureTemplate();
    }
    const overlay = make("div");
    overlay.className = "presentation-overlay";
    overlay.tabIndex = -1;
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", "전체화면 발표");
    const viewport = make("div");
    viewport.className = "presentation-viewport";
    const paper = make("div");
    paper.className = "presentation-page";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.classList.add("presentation-ink");
    paper.append(svg);
    viewport.append(paper);
    const tools = make("div");
    tools.className = "presentation-tools";
    const counter = make("span"),
      message = make("span");
    message.setAttribute("role", "status");
    const s = {
      overlay,
      viewport,
      paper,
      svg,
      counter,
      message,
      tools: {},
      fields: {},
      page: media || loadedShow ? 0 : sourcePage(),
      width: 794,
      height: 1123,
      scale: 1,
      fit,
      tool: "pan",
      lightMode: loadedShow?.ui?.lightMode || prefs.lightMode || "spotlight",
      toolbarPosition: loadedShow?.ui?.toolbar || toolbarLayout(),
      shapeType: prefs.shapeType || "rectangle",
      selectedId: "",
      selectedIds: new Set(),
      x: 0,
      y: 0,
      tx: 0,
      ty: 0,
      vx: 0,
      vy: 0,
      keys: new Set(),
      raf: 0,
      drag: null,
      drawing: null,
      doc: docKey(),
      previousInert: editor.inert,
    };
    s.toolbar = tools;
    present = s;
    strokes = new Map();
    undoInk = [];
    redoInk = [];
    editor.inert = true;
    body.classList.add("presenting");
    tools.append(
      button("이전", () => setPage(s.page - 1)),
      counter,
      button("다음", () => setPage(s.page + 1)),
    );
    s.zoom = select("발표 확대", [
      ["fit", "쪽 맞춤"],
      ["width", "가로폭 맞춤"],
      ["50", "50%"],
      ["75", "75%"],
      ["100", "100%"],
      ["125", "125%"],
      ["150", "150%"],
      ["200", "200%"],
      ["300", "300%"],
    ]);
    s.zoom.title="발표 확대 (F 쪽 맞춤 / B 가로폭 / + 확대 / - 축소)";
    s.zoom.onchange = () =>
      fitPresentation(
        ["fit", "width"].includes(s.zoom.value)
          ? s.zoom.value
          : +s.zoom.value / 100,
      );
    tools.append(s.zoom);
    for (const [tool, label] of [
      ["pan", "이동"],
      ["pen", "펜 Ctrl+W"],
      ["highlight", "하이라이트 Ctrl+H"],
      ["eraser", "필기 지우기"],
    ]) {
      const b = button(label, () => setTool(tool));
      s.tools[tool] = b;
      tools.append(b);
    }
    tools.append(
      button("되돌리기", () => undoStroke()),
      button("다시 실행", () => redoStroke()),
      button("닫기 Esc", () => stopPresentation()),
    );
    for (const b of Object.values(s.tools)) b.hidden = true;
    const olderButtons = Array.from(tools.querySelectorAll("button"));
    olderButtons[0].hidden = true;
    olderButtons[1].hidden = true;
    olderButtons.slice(-3).forEach((b) => (b.hidden = true));
    const dragHandle = iconButton(
      "도구 모음 끌기",
      "M8 5h8M8 12h8M8 19h8",
      focusToolbarDrag,
      "D",
    );
    dragHandle.classList.add("toolbar-drag-handle");
    tools.prepend(dragHandle);
    const iconRow = make("div");
    iconRow.className = "presentation-icon-row";
    const lightCursor = make("div");
    lightCursor.className = "presentation-light-cursor";
    lightCursor.hidden = true;
    s.lightCursor = lightCursor;
    iconRow.append(
      iconButton(
        "이전 페이지",
        "m15 18-6-6 6-6",
        () => setPage(s.page - 1),
        "Page Up",
      ),
      iconButton(
        "다음 페이지",
        "m9 18 6-6-6-6",
        () => setPage(s.page + 1),
        "Page Down",
      ),
    );
    for (const [tool, label, path, shortcut] of [
      ["pan", "이동", "M5 12h14M12 5l7 7-7 7", "V"],
      ["pen", "펜", "m7 17 9-9 2 2-9 9H7zM14 10l2 2", "W / Ctrl+W"],
      ["highlight", "형광펜", "m5 16 9-9 5 5-9 9H5zM4 21h16", "H / Ctrl+H"],
      ["shape", "도형", "M4 4h7v7H4zM15 4l5 8h-10z", "G · 길게 눌러 종류 선택"],
      ["select", "개체 선택", "M5 3v16l4-4 3 6 2-1-3-6h6z", "S"],
      ["eraser", "지우개", "m4 15 8-10 8 6-8 10H8zM11 21h9", "E"],
      [
        "light",
        "조명",
        "M12 3a7 7 0 0 0-4 12c1 1 1 2 1 3h6c0-1 0-2 1-3a7 7 0 0 0-4-12zM9 21h6",
        "L / Ctrl+L",
      ],
    ]) {
      const b = iconButton(label, path, () => setTool(tool), shortcut);
      s.tools[tool] = b;
      if (tool === "shape") installToolHold(b, openShapeMenu);
      else if (["pen", "highlight", "eraser"].includes(tool))
        installToolHold(b, () => openToolOptions(tool));
      iconRow.append(b);
    }
    s.lightButtons = [];
    for (const [i, modeName, label] of [
      [1, "spotlight", "스포트라이트"],
      [2, "ring", "집중 링"],
      [3, "laser", "레이저 포인터"],
    ]) {
      const b = button(
        String(i),
        () => setLightMode(modeName),
        `${label} (${i})`,
      );
      b.className = "light-mode-button";
      s.lightButtons.push(b);
      iconRow.append(b);
    }
    iconRow.append(
      iconButton(
        "페이지 주석 지우기",
        "M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3",
        () => clearPageInk(),
        "C",
      ),
      iconButton(
        "별도 발표 파일 저장",
        "M5 3h12l4 4v14H3V3zM7 3v6h10V3M7 21v-7h10v7",
        () => saveShow(),
        "K / Ctrl+S",
      ),
      iconButton(
        "발표 파일 열기",
        "M12 3v12m0 0 5-5m-5 5-5-5M4 20h16",
        () => openShowProject(),
        "O",
      ),
      iconButton(
        "가로/세로 전환",
        "M4 6h16v12H4zM8 9h8M8 12h5",
        () => toggleToolbarOrientation(),
        "R",
      ),
      iconButton(
        "자석 고정",
        "M4 4h7v7H4zM13 13h7v7h-7z",
        () => toggleToolbarSnap(),
        "M",
      ),
      iconButton(
        "발표 종료",
        "M6 6l12 12M18 6 6 18",
        () => stopPresentation(),
        "Esc",
      ),
    );
    iconRow.append(
      iconButton(
        "실행 취소",
        "M9 7 4 12l5 5M4 12h10a6 6 0 0 1 6 6",
        undoStroke,
        "Z / Ctrl+Z",
      ),
      iconButton(
        "다시 실행",
        "m15 7 5 5-5 5M20 12H10a6 6 0 0 0-6 6",
        redoStroke,
        "Y / Ctrl+Y",
      ),
      iconButton(
        "쪽 맞춤",
        "M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5",
        () => fitPresentation("fit"),
        "F",
      ),
      iconButton(
        "가로폭 맞춤",
        "M3 7v10M21 7v10M3 12h18m-4-4 4 4-4 4M7 8l-4 4 4 4",
        () => fitPresentation("width"),
        "B",
      ),
    );
    tools.append(iconRow);
    s.settingsOpen = false;
    iconRow.append(
      iconButton(
        "도구 설정",
        "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2",
        () => {
          toggleToolOptions();
        },
        "P",
      ),
    );
    const settings = make("div");
    settings.className = "ink-settings";
    s.settings = settings;
    function field(key, label, type, min, max, step) {
      const l = make("label", label),
        n = make("input");
      n.type = type;
      n.setAttribute("aria-label", label);
      if (min !== undefined) {
        n.min = min;
        n.max = max;
        n.step = step;
      }
      s.fields[key] = n;
      l.append(n);
      settings.append(l);
      n.oninput = () => {
        const high = s.tool === "highlight",
          shape = s.tool === "shape",
          map = {
            color: shape ? "shapeColor" : high ? "highlightColor" : "penColor",
            width: shape ? "shapeWidth" : high ? "highlightWidth" : "penWidth",
            opacity: high ? "highlightOpacity" : "penOpacity",
            brightness: "highlightBrightness",
            smoothing: "smoothing",
            motion: "motion",
          };
        changePref(map[key], type === "color" ? n.value : +n.value);
      };
    }
    field("color", "필기 색상", "color");
    field("width", "굵기", "range", 0.5, 80, 0.5);
    field("opacity", "투명도", "range", 0.05, 1, 0.05);
    field("brightness", "밝기", "range", 0.3, 1.8, 0.05);
    field("smoothing", "선 보정", "range", 0, 1, 0.05);
    field("motion", "이동 감속", "range", 0, 1, 0.05);
    const shapePanel = make("div");
    shapePanel.className = "shape-settings";
    s.shapePanel = shapePanel;
    const shapeLabel = make("label", "도형 종류"),
      shapeSelect = select("도형 종류", [
        ["circle", "동그라미"],
        ["square", "정사각형"],
        ["rectangle", "직사각형"],
        ["triangle", "이등변 삼각형"],
      ]);
    shapeLabel.append(shapeSelect);
    shapePanel.append(shapeLabel);
    s.fields.shapeType = shapeSelect;
    shapeSelect.onchange = () => {
      s.shapeType = shapeSelect.value;
      changePref("shapeType", shapeSelect.value);
    };
    const dashLabel = make("label", "선 종류"),
      dash = select("선 종류", [
        ["solid", "실선"],
        ["dashed", "굵은 점선"],
        ["dotted", "점선"],
      ]);
    dashLabel.append(dash);
    shapePanel.append(dashLabel);
    s.fields.dash = dash;
    dash.onchange = () => changePref("shapeDash", dash.value);
    settings.append(shapePanel);
    const highlightLabel = make("label", "형광펜 표시"),
      highlightStyle = select("형광펜 표시", [
        ["marker", "형광펜"],
        ["wavy", "물결 밑줄"],
      ]);
    highlightLabel.append(highlightStyle);
    settings.append(highlightLabel);
    s.fields.style = highlightStyle;
    highlightStyle.onchange = () => {
      changePref("highlightStyle", highlightStyle.value);
      syncTools();
    };
    const waveLabel = make("label", "물결 촘촘함"),
      waveDensity = make("input");
    waveDensity.type = "range";
    waveDensity.min = "0.012";
    waveDensity.max = "0.08";
    waveDensity.step = "0.004";
    waveLabel.append(waveDensity);
    settings.append(waveLabel);
    s.fields.waveDensity = waveDensity;
    waveDensity.oninput = () => changePref("waveDensity", +waveDensity.value);
    const lightPanel = make("div");
    lightPanel.className = "light-settings";
    s.lightPanel = lightPanel;
    settings.append(lightPanel);
    for (const [key, label, type, min, max, step] of [
      ["lightRadius", "조명 크기", "range", 50, 420, 5],
      ["lightDim", "주변 어둡기", "range", 0.1, 0.9, 0.05],
      ["lightSoftness", "가장자리 부드러움", "range", 0.1, 1, 0.05],
      ["lightColor", "중앙 조명 색", "color"],
      ["ringSize", "링 크기", "range", 20, 140, 2],
      ["ringWidth", "링 두께", "range", 1, 10, 0.5],
      ["ringGlow", "링 잔광", "range", 0, 1, 0.05],
      ["laserSize", "포인터 크기", "range", 3, 24, 1],
      ["laserTrail", "잔상 길이", "range", 0, 1, 0.05],
      ["laserColor", "포인터 색", "color"],
    ]) {
      const l = make("label", label),
        n = make("input");
      l.dataset.lightSetting = key;
      n.type = type;
      n.setAttribute("aria-label", label);
      if (min !== undefined) {
        n.min = min;
        n.max = max;
        n.step = step;
      }
      s.fields[key] = n;
      l.append(n);
      lightPanel.append(l);
      n.oninput = () => {
        changePref(key, type === "color" ? n.value : +n.value);
        updateLight();
      };
    }
    const hint = make(
      "div",
      "F4 가로폭 맞춤 · F5 쪽 맞춤 · Page Up/Down 이전/다음 · 방향키/드래그 이동",
    );
    hint.className = "presentation-hint";
    tools.append(settings, message, hint,button("발표자 화면",uxOpenPresenter));
    overlay.append(viewport, lightCursor, tools, projectFile);
    installToolbarDrag(s, dragHandle);
    document.body.append(overlay);
    placeToolbar();
    overlay.focus({ preventScroll: true });
    setPage(s.page);
    syncTools();
    updateLight();
    const fullscreenTask = overlay
      .requestFullscreen()
      .catch(() =>
        inkStatus("전체화면 창 보기 · 브라우저에서 전체화면을 허용해 주세요."),
      );
    const inkState = await loadInk();
    if(present===s && inkState?.position){s.uxNotes=inkState.position.notes||{};if(Number.isInteger(inkState.position.page)){s.fit=inkState.position.fit||s.fit;setPage(inkState.position.page);}}
    for (const stroke of inkState?.hasEvents ? [] : loadedShow?.strokes || []) {
      if (!stroke || stroke.page < 0 || stroke.page >= showPageCount())
        continue;
      strokes.set(stroke.id, stroke);
      queue({ doc: s.doc, op: "put", stroke });
    }
    if (loadedShow?.settings) {
      prefs = { ...prefs, ...loadedShow.settings };
      syncTools();
      updateLight();
    }
    placeToolbar();
    fitPresentation(s.fit);
    drawInk();
    function eraseAt(p) {
      const hit = [...strokes.values()]
        .reverse()
        .find(
          (st) =>
            st.page === s.page && pointHitsStroke(st, p, prefs.eraserRadius),
        );
      if (!hit) return;
      strokes.delete(hit.id);
      undoInk.push({ kind: "delete", stroke: hit });
      redoInk = [];
      queue({ doc: s.doc, op: "delete", id: hit.id });
      drawInk();
    }
    function eraseSegment(a, b) {
      const A = [a[0] * s.width, a[1] * s.height],
        B = [b[0] * s.width, b[1] * s.height],
        removed = [];
      for (const st of [...strokes.values()]) {
        if (st.page !== s.page) continue;
        const pts = inkPolyline(st).map((q) => [
            q[0] * s.width,
            q[1] * s.height,
          ]),
          radius = Math.max(12, st.width / 2 + 10);
        const touched =
          pts.length === 1
            ? pointSegmentGap(pts[0], A, B) <= radius
            : pts
                .slice(1)
                .some((q, i) => segmentsNear(A, B, pts[i], q, radius));
        if (touched) {
          strokes.delete(st.id);
          removed.push(st);
          queue({ doc: s.doc, op: "delete", id: st.id });
        }
      }
      if (removed.length) {
        s.erasing.removed.push(...removed);
        redoInk = [];
        drawInk();
      }
    }
    overlay.addEventListener("pointerdown", (e) => {
      if (
        e.target.closest(
          ".presentation-tools,.ui289-pop,dialog,.show-tool-options,.shape-picker",
        ) ||
        e.button !== 0
      )
        return;
      if (s.tool === "light") return;
      if (s.tool === "eraser") {
        s.erasing = {
          bulk: e.shiftKey || prefs.eraserMode === "area",
          previous: inkPoint(e),
          start: inkPoint(e),
          end: inkPoint(e),
          removed: [],
        };
        if (!s.erasing.bulk) eraseAt(s.erasing.previous);
        else {
          s.eraseBox = document.createElementNS(s.svg.namespaceURI, "rect");
          s.eraseBox.classList.add("erase-marquee");
          s.svg.append(s.eraseBox);
          overlay.setPointerCapture(e.pointerId);
          e.preventDefault();
        }
        return;
      }
      overlay.setPointerCapture(e.pointerId);
      if (["pen", "highlight", "shape"].includes(s.tool)) {
        const high = s.tool === "highlight",
          color = high
            ? bright(prefs.highlightColor, prefs.highlightBrightness)
            : s.tool === "shape"
              ? prefs.shapeColor
              : prefs.penColor,
          point = inkPoint(e);
        s.drawing = {
          id: crypto.randomUUID(),
          tool: s.tool,
          page: s.page,
          color,
          width:
            s.tool === "shape"
              ? prefs.shapeWidth
              : high
                ? prefs.highlightWidth
                : prefs.penWidth,
          opacity: high ? prefs.highlightOpacity : prefs.penOpacity,
          smoothing: high ? prefs.highlightSmoothing : prefs.smoothing,
          cap: s.tool === "pen" ? prefs.penCap : "round",
          join: s.tool === "pen" ? prefs.penJoin : "round",
          dashScale: high ? prefs.highlightDashScale : prefs.penDashScale,
          waveDensity: prefs.waveDensity,
          style: high ? prefs.highlightStyle : "solid",
          dash:
            s.tool === "shape"
              ? prefs.shapeDash
              : high
                ? prefs.highlightDash
                : prefs.penDash,
          shapeType: s.shapeType,
          shiftStraight: e.shiftKey,
          points: [magneticPoint(point)],
        };
        if (s.tool === "shape") s.drawing.points.push(point);
        else addPoint(e);
        s.path = pathFor(s.drawing);
        s.svg.append(s.path);
      } else if (s.tool === "select") {
        const p = inkPoint(e),
          selected = [...strokes.values()]
            .reverse()
            .find((st) => st.page === s.page && pointHitsStroke(st, p));
        s.selectedId = selected?.id || "";
        s.selectedIds.clear();
        syncTools();
        if (selected)
          s.objectDrag = {
            id: selected.id,
            start: p,
            points: selected.points.map((q) => [...q]),
            resize: e.shiftKey,
          };
      } else {
        s.drag = {
          x: e.clientX,
          y: e.clientY,
          tx: s.tx,
          ty: s.ty,
          lastX: e.clientX,
          lastY: e.clientY,
          last: performance.now(),
          vx: 0,
          vy: 0,
        };
        wake();
      }
      e.preventDefault();
    });
    function addPoint(e) {
      let p = inkPoint(e);
      const first = s.drawing.points[0];
      if ((s.drawing.shiftStraight || e.shiftKey) && first) {
        const dx = (p[0] - first[0]) * s.width,
          dy = (p[1] - first[1]) * s.height;
        p = Math.abs(dx) >= Math.abs(dy) ? [p[0], first[1]] : [first[0], p[1]];
      }
      if (s.drawing.points.length < 2 && s.drawing.points[0])
        p = magneticPoint(p);
      const old = s.drawing.points.at(-1);
      if (
        !old ||
        Math.hypot((p[0] - old[0]) * s.width, (p[1] - old[1]) * s.height) > 0.6
      )
        if (s.drawing.points.length < 6000) s.drawing.points.push(p);
    }
    overlay.addEventListener("pointermove", (e) => {
      if (s.tool === "light") {
        lightCursor.dataset.mode = s.lightMode;
        lightCursor.style.setProperty("--x", `${e.clientX}px`);
        lightCursor.style.setProperty("--y", `${e.clientY}px`);
        return;
      }
      if (s.erasing?.bulk) {
        const a = s.erasing.start,
          b = inkPoint(e);
        s.erasing.end = b;
        for (const [k, v] of Object.entries({
          x: Math.min(a[0], b[0]) * s.width,
          y: Math.min(a[1], b[1]) * s.height,
          width: Math.abs(b[0] - a[0]) * s.width,
          height: Math.abs(b[1] - a[1]) * s.height,
        }))
          s.eraseBox.setAttribute(k, v);
        e.preventDefault();
        return;
      }
      if (s.objectDrag) {
        const d = s.objectDrag,
          st = strokes.get(d.id);
        if (!st) return;
        const p = inkPoint(e),
          dx = p[0] - d.start[0],
          dy = p[1] - d.start[1];
        if (d.resize) {
          const factor = bounded(
              1 +
                (dx * s.width + dy * s.height) /
                  Math.max(40, Math.max(s.width, s.height) * 0.18),
              0.1,
              4,
            ),
            cx = d.points.reduce((v, q) => v + q[0], 0) / d.points.length,
            cy = d.points.reduce((v, q) => v + q[1], 0) / d.points.length;
          st.points = d.points.map((q) => [
            bounded(cx + (q[0] - cx) * factor, 0, 1),
            bounded(cy + (q[1] - cy) * factor, 0, 1),
          ]);
        } else
          st.points = d.points.map((q) => [
            bounded(q[0] + dx, 0, 1),
            bounded(q[1] + dy, 0, 1),
          ]);
        drawInk();
        e.preventDefault();
        return;
      }
      if (s.drawing) {
        if (s.drawing.tool === "shape") {
          let p = inkPoint(e),
            a = s.drawing.points[0];
          if (e.shiftKey) {
            const dx = (p[0] - a[0]) * s.width,
              dy = (p[1] - a[1]) * s.height;
            if (Math.abs(dx) > Math.abs(dy)) p = [p[0], a[1]];
            else p = [a[0], p[1]];
          }
          s.drawing.points[1] = magneticPoint(p);
        } else {
          const batch = e.getCoalescedEvents?.();
          for (const point of batch?.length ? batch : [e]) addPoint(point);
        }
        s.path.setAttribute("d", nicePath(s.drawing, s.width, s.height));
        e.preventDefault();
      } else if (s.drag) {
        const d = s.drag,
          now = performance.now(),
          dt = Math.max(0.008, (now - d.last) / 1000);
        d.vx = (e.clientX - d.lastX) / dt;
        d.vy = (e.clientY - d.lastY) / dt;
        d.last = now;
        d.lastX = e.clientX;
        d.lastY = e.clientY;
        s.tx = d.tx + e.clientX - d.x;
        s.ty = d.ty + e.clientY - d.y;
        wake();
        e.preventDefault();
      }
    });
    function release(e) {
      if (s.drawing) {
        if (s.drawing.tool === "shape") {
          let p = inkPoint(e),
            a = s.drawing.points[0];
          if (e.shiftKey) {
            const dx = (p[0] - a[0]) * s.width,
              dy = (p[1] - a[1]) * s.height;
            if (Math.abs(dx) > Math.abs(dy)) p = [p[0], a[1]];
            else p = [a[0], p[1]];
          }
          s.drawing.points[1] = magneticPoint(p);
        } else addPoint(e);
        const stroke = s.drawing;
        strokes.set(stroke.id, stroke);
        undoInk.push({ kind: "put", stroke });
        redoInk = [];
        s.drawing = null;
        queue({ doc: s.doc, op: "put", stroke });
        drawInk();
      }
      if (s.erasing) {
        if (s.erasing.bulk) {
          const a = s.erasing.start,
            b = inkPoint(e),
            box = [
              Math.min(a[0], b[0]),
              Math.min(a[1], b[1]),
              Math.max(a[0], b[0]),
              Math.max(a[1], b[1]),
            ];
          for (const st of [...strokes.values()]) {
            if (st.page !== s.page) continue;
            const xs = st.points.map((p) => p[0]),
              ys = st.points.map((p) => p[1]),
              pad = st.width / 2;
            if (
              Math.max(...xs) + pad / s.width >= box[0] &&
              Math.min(...xs) - pad / s.width <= box[2] &&
              Math.max(...ys) + pad / s.height >= box[1] &&
              Math.min(...ys) - pad / s.height <= box[3]
            ) {
              s.erasing.removed.push(st);
              strokes.delete(st.id);
              queue({ doc: s.doc, op: "delete", id: st.id });
            }
          }
          s.eraseBox?.remove();
          drawInk();
        }
        if (s.erasing.bulk && s.erasing.removed.length)
          undoInk.push({ kind: "delete-many", strokes: s.erasing.removed });
        s.erasing = null;
      }
      if (s.objectDrag) {
        const d = s.objectDrag,
          st = strokes.get(d.id),
          before = st && { ...st, points: d.points };
        if (st && before) {
          undoInk.push({
            kind: "replace",
            before,
            after: { ...st, points: st.points.map((q) => [...q]) },
          });
          redoInk = [];
          queue({ doc: s.doc, op: "put", stroke: st });
        }
        s.objectDrag = null;
      }
      if (s.drag) {
        s.tx += bounded(s.drag.vx, -1600, 1600) * 0.1;
        s.ty += bounded(s.drag.vy, -1600, 1600) * 0.1;
        s.drag = null;
        wake();
      }
    }
    overlay.addEventListener("pointerup", release);
    overlay.addEventListener("pointercancel", (e) => {
      s.drawing = null;
      s.erasing = null;
      s.eraseBox?.remove();
      s.objectDrag = null;
      s.drag = null;
      drawInk();
      wake();
    });
    overlay.addEventListener(
      "wheel",
      (e) => {
        if (
          e.target.closest(
            ".presentation-tools,.ui289-pop,dialog,.show-tool-options,.shape-picker",
          )
        )
          return;
        e.preventDefault();
        s.ty -= e.deltaY * 0.7;
        s.tx -= e.deltaX * 0.7;
        wake();
      },
      { passive: false },
    );
    await fullscreenTask;
  }
  async function clearPageInk() {
    if (!present) return;
    const ok = window.ui289Confirm
      ? await window.ui289Confirm(
          "현재 페이지의 펜·형광펜·도형 주석을 모두 지우시겠습니까?",
        )
      : window.confirm("현재 페이지의 모든 주석을 지우시겠습니까?");
    if (!ok) return;
    const removed = [...strokes.values()].filter(
      (st) => st.page === present.page,
    );
    if (!removed.length) return;
    for (const st of removed) {
      strokes.delete(st.id);
      queue({ doc: present.doc, op: "delete", id: st.id });
    }
    undoInk.push({ kind: "delete-many", strokes: removed });
    redoInk = [];
    drawInk();
  }
  function undoStroke() {
    const op = undoInk.pop();
    if (!op || !present) return;
    redoInk.push(op);
    if (op.kind === "put") {
      strokes.delete(op.stroke.id);
      queue({ doc: present.doc, op: "delete", id: op.stroke.id });
    } else if (op.kind === "delete-many") {
      for (const st of op.strokes) {
        strokes.set(st.id, st);
        queue({ doc: present.doc, op: "put", stroke: st });
      }
    } else if (op.kind === "replace") {
      strokes.set(op.before.id, op.before);
      queue({ doc: present.doc, op: "put", stroke: op.before });
    } else {
      strokes.set(op.stroke.id, op.stroke);
      queue({ doc: present.doc, op: "put", stroke: op.stroke });
    }
    drawInk();
  }
  function redoStroke() {
    const op = redoInk.pop();
    if (!op || !present) return;
    undoInk.push(op);
    if (op.kind === "put") {
      strokes.set(op.stroke.id, op.stroke);
      queue({ doc: present.doc, op: "put", stroke: op.stroke });
    } else if (op.kind === "delete-many") {
      for (const st of op.strokes) {
        strokes.delete(st.id);
        queue({ doc: present.doc, op: "delete", id: st.id });
      }
    } else if (op.kind === "replace") {
      strokes.set(op.after.id, op.after);
      queue({ doc: present.doc, op: "put", stroke: op.after });
    } else {
      strokes.delete(op.stroke.id);
      queue({ doc: present.doc, op: "delete", id: op.stroke.id });
    }
    drawInk();
  }
  async function stopPresentation(force = false) {
    if (!present) return;
    const s = present;
    if (!force && !s.exitPromptOpen && (strokes.size || loadedShow || media)) {
      s.exitPromptOpen = true;
      const d = make("dialog");
      d.className = "presentation-save-dialog";
      d.append(
        make("h2", "발표 주석 저장"),
        make(
          "p",
          "펜·형광펜·도형 주석은 자동 저장되어 있습니다. 휴대용 발표 프로젝트 파일도 저장하시겠습니까?",
        ),
      );
      const row = make("div");
      row.className = "presentation-dialog-actions";
      const finish = () => {
        d.close();
        d.remove();
        s.exitPromptOpen = false;
      };
      const end = () => {
        finish();
        stopPresentation(true);
      };
      if (showFileHandle)
        row.append(
          button("현재 프로젝트 덮어쓰기", async () => {
            if (await saveShow()) end();
          }),
        );
      row.append(
        button("별도 파일로 저장", async () => {
          if (await saveShow(true)) end();
        }),
        button("필기 없는 본 저장",async()=>{if(await saveShow(true,"clean"))end();}),
        button("필기 포함본과 원본 둘 다 저장",async()=>{if(await saveShow(true,"both"))end();}),
        button("저장하지 않고 종료", end),
        button("계속 발표", finish),
      );
      d.append(row);
      (document.fullscreenElement || document.body).append(d);
      d.showModal();
      d.oncancel = (e) => {
        e.preventDefault();
        finish();
      };
      return;
    }
    clearTimeout(prefTimer);
    if (Object.keys(prefPatch).length) {
      const patch = { ...prefPatch };
      try {
        await post("presentation-preferences", patch);
        for (const [k, v] of Object.entries(patch))
          if (prefPatch[k] === v) delete prefPatch[k];
      } catch (e) {
        inkStatus("설정 저장 지연: " + e.message);
      }
    }
    await drain();
    clearTimeout(s.uxPositionTimer);
    try{await post("presentation-ink",{doc:s.doc,op:"position",page:s.page,scale:s.scale,fit:s.fit,notes:s.uxNotes||{}});}catch(e){inkStatus("발표 위치 저장 실패 · "+e.message);}
    if(s.uxPresenter&&!s.uxPresenter.closed)s.uxPresenter.close();
    clearInterval(s.uxPresenterTimer);
    closeToolMenus();
    present = null;
    cancelAnimationFrame(s.raf);
    editor.inert = s.previousInert;
    body.classList.remove("presenting");
    closeToolMenus();
    s.overlay.remove();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    resize();
  }
  window.addEventListener(
    "keydown",
    (e) => {
      if (!present) {
        if (editor.inert) return;
        if (
          e.key !== "F5" &&
          e.target.closest?.("input,textarea,select,dialog,[role=combobox]")
        )
          return;
        if (["F4", "F5"].includes(e.key) && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          e.stopImmediatePropagation();
          startPresentation(e.key === "F4" ? "width" : "fit");
        }
        return;
      }
      if (present.shapeMenu) {
        const shapes = {
          KeyT: "triangle",
          KeyQ: "square",
          KeyJ: "rectangle",
          KeyC: "circle",
        };
        if(e.code.startsWith('Arrow')||e.key==='Tab')return;
        if (shapes[e.code]) {
          e.preventDefault();
          e.stopImmediatePropagation();
          chooseShape(shapes[e.code]);
          return;
        }
      }
      const navigation = ["Escape", "PageUp", "PageDown", "F4", "F5"].includes(
        e.key,
      );
      const editing = e.target.closest?.(
        "input,textarea,select,[contenteditable=true],.ui289-pop,.show-tool-options,dialog",
      );
      if (e.target.closest?.("dialog")) return;
      if (editing && !navigation && !(e.ctrlKey&&['KeyW','KeyH','KeyL'].includes(e.code))) return;
      if (e.key === "Tab") return;
      if (e.target.closest?.("button") && ["Enter", " "].includes(e.key))
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.target.closest?.(".toolbar-drag-handle")) {
        if (e.code.startsWith("Arrow")) {
          moveToolbarKey(e);
          return;
        }
        if (e.key === "Escape") {
          present.overlay.focus({ preventScroll: true });
          return;
        }
      }
      if (e.repeat && ["PageUp", "PageDown", "F4", "F5"].includes(e.key))
        return;
      if (e.key === "Escape") {
        if (present.shapeMenu || present.optionPanel) {
          closeToolMenus();
          present.overlay.focus({ preventScroll: true });
          return;
        }
        if (present.selectedIds.size || present.selectedId) {
          clearAnnotationSelection();
          return;
        }
        stopPresentation();
        return;
      }
      if (e.code === "KeyA" && !e.altKey && !e.metaKey) {
        selectPageAnnotations();
        return;
      }
      if (["Delete", "Backspace"].includes(e.code)) {
        deleteSelectedAnnotations();
        return;
      }
      if (e.key === "PageDown" || e.code === "BracketRight") {
        setPage(present.page + 1);
        return;
      }
      if (e.key === "PageUp" || e.code === "BracketLeft") {
        setPage(present.page - 1);
        return;
      }
      if (e.key === "F4" || e.key === "F5") {
        fitPresentation(e.key === "F4" ? "width" : "fit");
        return;
      }
      if (e.altKey || e.metaKey) return;
      const ctrl = {
        KeyW: () => setTool("pen"),
        KeyH: () => setTool("highlight"),
        KeyL: () => setTool("light"),
        KeyZ: undoStroke,
        KeyY: redoStroke,
        KeyS: () => saveShow(),
      };
      if (e.ctrlKey) {
        ctrl[e.code]?.();
        return;
      }
      const actions = {
        KeyW: () => setTool("pen"),
        KeyH: () => setTool("highlight"),
        KeyL: () => setTool("light"),
        KeyE: () => setTool("eraser"),
        KeyS: () => setTool("select"),
        KeyV: () => setTool("pan"),
        KeyG: () =>
          present.tool === "shape" ? openShapeMenu() : setTool("shape"),
        KeyP: toggleToolOptions,
        KeyF: () => fitPresentation("fit"),
        KeyB: () => fitPresentation("width"),
        KeyR: toggleToolbarOrientation,
        KeyM: toggleToolbarSnap,
        KeyO: () => openShowProject(),
        KeyK: () => saveShow(),
        KeyC: () => clearPageInk(),
        KeyZ: undoStroke,
        KeyY: redoStroke,
        KeyD: focusToolbarDrag,
      };
      if (actions[e.code]) {
        if (!e.repeat) actions[e.code]();
        return;
      }
      if (["1", "2", "3"].includes(e.key)) {
        setTool("light");
        setLightMode(["", "spotlight", "ring", "laser"][+e.key]);
        return;
      }
      if (["Equal", "NumpadAdd", "Minus", "NumpadSubtract"].includes(e.code)) {
        fitPresentation(
          bounded(
            present.scale +
              (["Equal", "NumpadAdd"].includes(e.code) ? 0.1 : -0.1),
            0.1,
            4,
          ),
        );
        return;
      }
      if (e.code === "Digit0") {
        fitPresentation("fit");
        return;
      }
      if (e.key.startsWith("Arrow")) {
        present.keys.add(e.key);
        wake();
      }
    },
    true,
  );
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (
        present &&
        (present.optionPanel || present.shapeMenu) &&
        !e.target.closest?.(
          ".show-tool-options,.shape-picker,.presentation-tools,.ui289-pop",
        )
      )
        closeToolMenus();
    },
    true,
  );
  window.addEventListener(
    "keyup",
    (e) => {
      if (present && e.key.startsWith("Arrow")) {
        present.keys.delete(e.key);
        e.preventDefault();
        wake();
      }
    },
    true,
  );
  window.addEventListener("blur", () => {
    if (present) {
      present.keys.clear();
      present.drag = null;
    }
  });
  document.addEventListener("fullscreenchange", () => {
    if (present && !document.fullscreenElement) stopPresentation();
  });
  setInterval(() => {
    if (pending.length) drain();
    if (present && !present.drawing && !pending.length) loadInk();
  }, 8000);
  window.addEventListener("pagehide", () => {
    if (Object.keys(prefPatch).length)
      navigator.sendBeacon(
        "presentation-preferences",
        new Blob([JSON.stringify(prefPatch)], { type: "application/json" }),
      );
    for (const op of pending)
      navigator.sendBeacon(
        "presentation-ink",
        new Blob([JSON.stringify(op)], { type: "application/json" }),
      );
  });
  panels();
  requestAnimationFrame(() => {
    EditorPages.layout();
    resize();
  });
  window.EditorWorkspace = {
    setSpread: (value) => {
      mode.value = value;
      mode.onchange();
    },
    setZoom,
    startPresentation,
    stopPresentation,
    mode: () => ({
      spread,
      active,
      zoom,
      presenting: !!present,
      scale: present?.scale,
      fit: present?.fit,
      tool: present?.tool,
      lightMode: present?.lightMode,
    }),
    ink: () => ({
      preferences: { ...prefs },
      strokes: [...strokes.values()],
      pending: pending.length,
    }),
    nicePath,
    flush: drain,
  };
})();

(() => {
  "use strict";
  const editor = document.getElementById("editor"),
    wrap = editor.closest(".paper-wrap"),
    layer = document.createElement("div");
  layer.className = "editor-space-marks";
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);
  let timer;
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(draw, 100);
  }
  function draw() {
    layer.replaceChildren();
    if (
      !document.querySelector(".editor-marks") ||
      document.body.classList.contains("presenting") ||
      window.EditorInput?.composing
    )
      return;
    const clip = wrap.getBoundingClientRect(),
      svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", innerWidth);
    svg.setAttribute("height", innerHeight);
    let count = 0;
    for (const h of editor.querySelectorAll(".doc-text,td")) {
      const hb = h.getBoundingClientRect();
      if (
        hb.bottom < clip.top ||
        hb.top > clip.bottom ||
        hb.right < clip.left ||
        hb.left > clip.right
      )
        continue;
      const walker = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walker.nextNode())) {
        if (
          n.parentElement.closest("[data-pagination],[data-repeat],.image-box")
        )
          continue;
        for (let i = 0; i < n.length; i++) {
          if (n.data[i] !== " " && n.data[i] !== "\u00a0" && n.data[i] !== "\t")
            continue;
          const r = document.createRange();
          r.setStart(n, i);
          r.setEnd(n, i + 1);
          const box = r.getBoundingClientRect();
          if (
            box.top < clip.top ||
            box.bottom > clip.bottom ||
            box.left < clip.left ||
            box.right > clip.right
          )
            continue;
          const mark = document.createElementNS(svg.namespaceURI, "circle");
          mark.setAttribute("cx", box.left + box.width / 2);
          mark.setAttribute("cy", box.top + box.height * 0.53);
          mark.setAttribute("r", Math.max(0.8, Math.min(1.5, box.height / 16)));
          svg.append(mark);
          if (++count >= 1800) break;
        }
        if (count >= 1800) break;
      }
      if (count >= 1800) break;
    }
    layer.append(svg);
  }
  new MutationObserver(schedule).observe(editor, {
    subtree: true,
    childList: true,
    characterData: true,
  });
  new MutationObserver(schedule).observe(document.body, {
    attributes: true,
    attributeFilter: ["class"],
  });
  for (const type of [
    "editor-content-changed",
    "editor-layout-finished",
    "editor-composition-state",
  ])
    document.addEventListener(type, schedule);
  wrap.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  schedule();
})();

/* Compact, single-section chrome. Existing nodes/listeners stay intact. */
(() => {
  const header=document.querySelector('header.shell-header'),ribbon=document.querySelector('.shell-ribbon');
  if(!header||!ribbon)return;
  const rows=[...ribbon.querySelectorAll(':scope > .ribbon-row')],context=document.querySelector('.shell-context');
  const root=document.createElement('section');root.className='compact-tools';root.setAttribute('aria-label','편집기 메뉴');
  const tabs=document.createElement('div');tabs.className='compact-tool-tabs';tabs.setAttribute('role','tablist');
  const sections=[['format','서식',[rows[0],context]],['insert','표·삽입',[rows[1]]],['file','파일·저장',[document.querySelector('.document-filebar')]],['convert','가져오기·변환',[document.querySelector('.document-conversionbar')]],['view','보기·발표',[document.querySelector('.workspace-bar')]]];
  header.after(root);root.append(tabs,ribbon);const panes=[],buttons=[];let active='format',collapsed=false;
  for(const [id,title,nodes] of sections){
    const pane=document.createElement('div');pane.className='compact-tool-pane';pane.id='chrome-'+id;pane.setAttribute('role','tabpanel');
    for(const node of nodes.filter(Boolean))pane.append(node);ribbon.append(pane);panes.push([id,pane]);
    const button=document.createElement('button');button.type='button';button.textContent=title;button.setAttribute('role','tab');button.setAttribute('aria-controls',pane.id);
    button.onmousedown=e=>e.preventDefault();button.onclick=()=>{active=id;collapsed=false;paint();};tabs.append(button);buttons.push([id,button]);
  }
  const toggle=document.createElement('button');toggle.type='button';toggle.className='chrome-collapse';toggle.onmousedown=e=>e.preventDefault();toggle.onclick=()=>{collapsed=!collapsed;paint();};tabs.append(toggle);
  function paint(){for(const [id,pane] of panes)pane.hidden=collapsed||id!==active;for(const [id,b] of buttons)b.setAttribute('aria-selected',String(!collapsed&&id===active));toggle.textContent=collapsed?'메뉴 펼치기 ▾':'메뉴 접기 ▴';toggle.setAttribute('aria-expanded',String(!collapsed));requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));}
  paint();
})();

/* Size settings dialogs by content, without touching the document model. */
(() => {
  function prepare(dialog){if(!(dialog instanceof HTMLDialogElement))return;dialog.classList.add('ux-settings-dialog');const count=dialog.querySelectorAll('input,select,textarea').length;dialog.dataset.uxSize=count>10||dialog.querySelector('table,#stepGrid,canvas')?'wide':'compact';}
  document.querySelectorAll('dialog').forEach(prepare);
  new MutationObserver(records=>{for(const record of records){if(record.type==='attributes'){prepare(record.target);continue;}for(const node of record.addedNodes){if(node.nodeType!==1)continue;if(node.matches?.('dialog'))prepare(node);node.querySelectorAll?.('dialog').forEach(prepare);}}}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
})();
