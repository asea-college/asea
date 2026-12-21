(() => {
  "use strict";
  const $ = (id) => document.getElementById(id),
    editor = $("editor"),
    D = DocumentCodec;
  let busy = false,
    reports = [];
  const el = (tag, text) => {
      const e = document.createElement(tag);
      if (text) e.textContent = text;
      return e;
    },
    select = (label, choices) => {
      const s = el("select");
      s.setAttribute("aria-label", label);
      for (const [v, t] of choices) s.append(new Option(t, v));
      return s;
    },
    state = () => {
      let s;
      document.dispatchEvent(
        new CustomEvent("editor-document-request", { detail: (v) => (s = v) }),
      );
      if (scope.value === "selection")
        document.dispatchEvent(
          new CustomEvent("editor-export-request", { detail: (v) => (s = v) }),
        );
      return s;
    },
    options = (patch) =>
      document.dispatchEvent(
        new CustomEvent("editor-options-update", { detail: patch }),
      );
  const scope = select("출력 범위", [
    ["all", "전체 내역"],
    ["selection", "선택 영역"],
  ]);
  scope.id = "editorOutputScope";
  const bar = el("div");
  bar.className = "document-conversionbar";
  const origin = select("소스 원본", [
      ["auto", "자동 감지"],
      ["plain", "변환기"],
      ["docx", "DOCX"],
      ["hwp", "HWP"],
      ["hwpx", "HWPX"],
    ]),
    target = select("출력 형태", [
      ["draft", "기안문 형식"],
      ["academic", "학사정보 형식"],
      ["docx", "DOCX"],
      ["hwp", "HWP"],
      ["hwpx", "HWPX"],
      ["hancom-web", "한컴독스"],
      ["pdf", "PDF"],
    ]),
    delivery = select("출력 방법", [
      ["clipboard", "클립보드 복사"],
      ["file", "파일 저장"],
    ]),
    run = el("button", "변환 · 복사"),
    open = el("button", "파일 열기"),
    calendar = el("button", "일정 추가하기"),
    status = el("span");
  status.className = "conversion-status";
  status.setAttribute("role", "status");
  bar.append(
    el("span", "원본"),
    origin,
    el("span", "→"),
    target,
    scope,
    delivery,
    run,
    open,
    calendar,
    status,
  );
  document.querySelector(".shell-context").after(bar);
  // Stable hidden compatibility actions; one visible source/output workflow.
  const legacy = el("div");
  legacy.hidden = true;
  legacy.append($("copy"), $("copyCK"));
  document.body.append(legacy);
  const file = el("input");
  file.type = "file";
  file.accept = ".docx,.hwp,.hwpx";
  file.multiple = true;
  file.hidden = true;
  document.body.append(file);
  open.onclick = () => file.click();
  file.onchange = () => importFiles([...file.files]);
  const report = el("div");
  report.className = "conversion-report";
  report.hidden = true;
  bar.after(report);
  const datedLine = /^(\d{4})\.(\d{1,2})\.(\d{1,2})\.\s*\(([일월화수목금토])(?:요일)?\)/;
  const listPrefix = /^(?:[-+*•◦○●▪❑□■※]|\d{1,3}[.)]|\(\d{1,3}\)|[가-하][.)])\s+/;
  const timePrefix = /^(\d{1,2}):(\d{2})(?:\s*(?:\\?[~～–-])\s*(\d{1,2}):(\d{2}))?[\t ]*(?:부터[\t ]*)?/;
  const minutes = (hour, minute) =>
    +hour < 24 && +minute < 60 ? +hour * 60 + +minute : null;
  function datesOf(match) {
    const [, y, m, d, weekday] = match;
    const day = new Date(Date.UTC(+y, +m - 1, +d));
    return day.getUTCFullYear() === +y && day.getUTCMonth() === +m - 1 &&
      day.getUTCDate() === +d && "일월화수목금토"[day.getUTCDay()] === weekday
      ? day.getTime() : null;
  }
  const dateRangeTail = /^\s*\\?[~～–-]\s*(?:\d{4}\.)?\d{1,2}\.\d{1,2}\.\s*\([일월화수목금토](?:요일)?\)\s*$/;
  const taskEnd = /(?:수료|종료|개강|시작|마감|보고|발표|검토|신청|제출|실시|접수|운영|회의|개최|완료|안내|준비|점검|교육|만료|입소|개시)(?:\s*(?:예정|기한|추진|완료|처리|일정))*$/;
  function allDayItems(text) {
    const parts = [];
    let depth = 0, start = 0;
    for (const [index, ch] of text.split("").entries()) {
      if ("([{（".includes(ch)) depth++;
      else if (")]}）".includes(ch)) depth = Math.max(0, depth - 1);
      else if (!depth && ",，;；".includes(ch)) {
        parts.push(text.slice(start, index).trim());
        start = index + 1;
      }
    }
    parts.push(text.slice(start).trim());
    return parts.length > 1 && parts.every((part) =>
      taskEnd.test(part.replace(/\s*[(（][^()（）]*[)）]\s*$/, "").trim())
    ) ? parts : [text];
  }
  function findCalendarEvents(blocks) {
    const events = [];
    let date = null, rangeStart = false;
    function scan(b, text, key) {
      let offset = 0;
      let previousItems = [];
      for (const line of text.split(/[\n\u2029]/)) {
        const start = offset;
        offset += line.length + 1;
        let at = line.length - line.trimStart().length;
        const prefix = listPrefix.exec(line.slice(at));
        at += prefix?.[0].length || 0;
        const day = datedLine.exec(line.slice(at));
        if (!prefix && !day && previousItems.length && line.trim() &&
            !timePrefix.test(line.slice(at)) && !/^\[/.test(line.slice(at)) &&
            (at > 0 || !/^\d{1,2}\.\s/.test(line))) {
          previousItems.at(-1).source += "\n" + line.trim();
          continue;
        }
        previousItems = [];
        let inlineDate;
        if (day) {
          const parsed = datesOf(day);
          at += day[0].length;
          const rest = line.slice(at);
          if (!rest.trim() || /^\s*\\?[~～–-]/.test(rest)) {
            rangeStart = dateRangeTail.test(rest);
            date = !rest.trim() || rangeStart ? parsed : null;
            continue;
          }
          if (parsed === null) continue;
          inlineDate = parsed;
          at += rest.length - rest.trimStart().length;
        } else if (!key && (b.kind === "heading" ||
          /^\s*\d{1,2}\.\s+(?!\d{1,2}:)/.test(line))) {
          date = null;
          rangeStart = false;
          continue;
        }
        const when = inlineDate ?? date;
        if (when === null) continue;
        const departmentStart = at;
        const department = /^(\[[^\]\n]{1,32}\])\s*/.exec(line.slice(at));
        at += department?.[0].length || 0;
        const source = line.trim();
        const timed = timePrefix.test(line.slice(at));
        if (!timed && (!department || /^\s*\d{1,2}:/.test(line.slice(at)))) continue;
        const items = timed ? line.slice(at).split(/[,，;；]\s*(?=\d{1,2}:\d{2})/) : allDayItems(line.slice(at));
        for (const [index, item] of items.entries()) {
          const itemStart = line.indexOf(item, at);
          at = itemStart + item.length;
          const time = timePrefix.exec(item);
          if (timed && !time) break;
          const from = time ? minutes(time[1], time[2]) : null;
          const to = time?.[3] ? minutes(time[3], time[4]) : from === null ? null : from + 60;
          if (timed && (from === null || to === null || to <= from)) continue;
          const label = item.slice(time?.[0].length || 0).trim();
          const place = /^(.*)\((?:장소\s*[:：]\s*)?([^()]+)\)$/.exec(label);
          const location = place &&
            (/장소\s*[:：]/.test(label) || /회식|간담회|오찬|만찬/.test(place[1])) ? place[2].trim() : "";
          const title = (location ? place[1] : label).trim();
          if (!title || /^\d/.test(title) && !/\p{L}/u.test(title)) continue;
          const legacyStart = start + itemStart;
          const legacyEnd = legacyStart + item.trimEnd().length;
          const useDepartment = department && index === 0;
          const event = {
            day: when, from, to, title, location,
            department: department?.[1] || "",
            inferredEnd: timed && !time[3], inlineDate: inlineDate !== undefined,
            rangeStart: inlineDate === undefined && rangeStart,
            source, ref: {
              id: b.id, key, legacyStart, legacyEnd,
              start: useDepartment ? start + departmentStart : legacyStart,
              end: useDepartment ? start + departmentStart + department[1].length : legacyEnd,
            },
          };
          events.push(event);
          previousItems.push(event);
        }
      }
    }
    for (const b of blocks) {
      if (b.kind === "table") {
        const surrounding = { date, rangeStart };
        b.rows.forEach((row, r) => row.forEach((text, c) => {
          date = null;
          rangeStart = false;
          scan(b, text, r + ":" + c);
        }));
        ({ date, rangeStart } = surrounding);
      } else if (b.kind !== "image") scan(b, b.text || "", null);
    }
    const unique = [];
    const name = (event) => event.title.replace(/[\s·ㆍ.,]/g, "").toLowerCase();
    for (const event of events.sort((a, b) => Number(a.inlineDate) - Number(b.inlineDate))) {
      const duplicate = unique.find((prior) => {
        if (prior.day !== event.day || prior.from !== event.from ||
            (prior.department && event.department && prior.department !== event.department)) return false;
        const a = name(prior), b = name(event);
        return a === b || (prior.inlineDate !== event.inlineDate && Math.min(a.length,b.length) >= 6 &&
          (a.startsWith(b) || b.startsWith(a)));
      });
      if (duplicate) duplicate.refs.push(event.ref);
      else unique.push({ ...event, refs: [event.ref] });
    }
    return unique.sort((a, b) => a.day - b.day || (a.from ?? -1) - (b.from ?? -1));
  }
  function calendarURL(event) {
    const asUTC = (m) => new Date(event.day + (m - 9 * 60) * 60000)
      .toISOString().replace(/[-:]/g, "").replace(".000", "");
    const asDay = (offset) => new Date(event.day + offset * 86400000)
      .toISOString().slice(0, 10).replace(/-/g, "");
    const uri = new URL("https://calendar.google.com/calendar/r/eventedit");
    uri.search = new URLSearchParams({
      action: "TEMPLATE",
      text: event.title,
      dates: event.from === null ? asDay(0) + "/" + asDay(1) : asUTC(event.from) + "/" + asUTC(event.to),
      stz: "Asia/Seoul",
      etz: "Asia/Seoul",
      ...(event.location ? { location: event.location } : {}),
    });
    return uri;
  }
  calendar.onclick = () => {
    if (busy || window.EditorInput?.composing) return;
    let current;
    document.dispatchEvent(new CustomEvent("editor-document-request", { detail: (s) => (current = s) }));
    if (!current) return;
    const events = findCalendarEvents(current.blocks);
    if (!events.length) {
      status.textContent = "날짜에 연결된 일정 항목을 찾지 못했습니다.";
      return;
    }
    const dialog = el("dialog");
    dialog.className = "file-import-choice";
    dialog.setAttribute("aria-label", "구글 캘린더 일정 후보");
    dialog.append(el("h2", "구글 캘린더 일정 " + events.length + "건"),
      el("p", "일정을 열어 구글 캘린더에서 저장하세요. 본문 링크는 Ctrl+클릭으로 열 수 있습니다."));
    const list = el("ol");
    const ranges = [];
    const clock = (m) => String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" +
      String(m % 60).padStart(2, "0");
    for (const event of events) {
      const uri = calendarURL(event);
      const dateText = new Date(event.day).toISOString().slice(0, 10);
      ranges.push(...event.refs.map((ref) => ({ ...ref, url: uri.href })));
      const entry = el("li");
      const link = el("a", [event.department, event.title].filter(Boolean).join(" "));
      link.href = uri.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      const timeText = event.from === null ? "종일" : clock(event.from) + "–" +
        (event.to >= 1440 ? "다음 날 " : "") + clock(event.to);
      entry.append(link, el("p", dateText + " " + timeText +
        (event.inferredEnd ? " · 기본 1시간" : "") +
        (event.rangeStart ? " · 기간 시작일" : "") +
        (event.location ? " · " + event.location : "")), el("p", "원문 · " + event.source));
      list.append(entry);
    }
    const result = { ranges, added: 0 };
    document.dispatchEvent(new CustomEvent("editor-add-calendar-links", { detail: result }));
    const close = el("button", "닫기");
    close.onclick = () => dialog.close();
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    dialog.append(list, close);
    document.body.append(dialog);
    dialog.showModal();
    status.textContent = events.length + "건 확인 · 새 링크 " + result.added + "개";
  };
  function showReports(items) {
    reports = items || [];
    report.replaceChildren();
    report.hidden = !reports.length;
    if (reports.length) {
      const summary = el("button", "변환 차이 " + reports.length + "건");
      summary.onclick = () => report.classList.toggle("expanded");
      report.append(summary);
      for (const item of reports) {
        const b = el("button", item.message);
        b.className = "conversion-report-item";
        b.onclick = () => {
          const node =
            editor.querySelector('[data-id="' + item.blockId + '"]') ||
            editor.querySelector(".doc-block");
          node?.scrollIntoView({ block: "center" });
          node?.classList.add("conversion-attention");
          setTimeout(
            () => node?.classList.remove("conversion-attention"),
            2200,
          );
        };
        report.append(b);
      }
    }
    drawArrows();
  }
  function drawArrows() {
    editor.querySelectorAll(".conversion-arrow").forEach((n) => n.remove());
    for (const item of reports) {
      const block =
        editor.querySelector('[data-id="' + item.blockId + '"]') ||
        editor.querySelector(".doc-block");
      if (!block) continue;
      const arrow = el("button");
      arrow.className = "conversion-arrow";
      arrow.setAttribute("data-pagination", "report");
      arrow.contentEditable = "false";
      arrow.title = item.message;
      arrow.setAttribute("aria-label", item.message);
      arrow.style.top = block.offsetTop + 3 + "px";
      arrow.onclick = (e) => {
        e.preventDefault();
        report.classList.add("expanded");
        status.textContent = item.message;
      };
      editor.append(arrow);
    }
  }
  document.addEventListener("editor-layout-ready", drawArrows);
  async function post(route, data) {
    const r = await fetch(route, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      }),
      out = await r.json();
    if (!r.ok) throw Error(out.error || "변환 실패");
    return out;
  }
  async function hash(blocks) {
    if (!window.crypto?.subtle || !window.TextEncoder) return null;
    return [
      ...new Uint8Array(
        await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(JSON.stringify(blocks)),
        ),
      ),
    ]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("");
  }
  function chooseImport() {
    return new Promise((resolve) => {
      const s = state();
      if (!s.blocks.length) {
        resolve(true);
        return;
      }
      const dialog = el("dialog");
      dialog.className = "file-import-choice";
      dialog.append(
        el("h2", "파일 내용을 어떻게 넣을까요?"),
        el(
          "p",
          "새로운 내용으로 쓸까요? 현재 문서의 커서 위치에 이어서 삽입할까요?",
        ),
      );
      for (const [label, value] of [
        ["커서에 이어서 삽입", false],
        ["새로운 내용으로 열기", true],
        ["취소", null],
      ]) {
        const b = el("button", label);
        b.onclick = () => {
          dialog.remove();
          resolve(value);
        };
        dialog.append(b);
      }
      dialog.addEventListener("cancel", () => {
        dialog.remove();
        resolve(null);
      });
      document.body.append(dialog);
      dialog.showModal();
    });
  }
  function base64(buffer) {
    const a = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < a.length; i += 8192)
      binary += String.fromCharCode(...a.subarray(i, i + 8192));
    return btoa(binary);
  }
  async function importFiles(files) {
    if (busy || !files.length) return;
    document.dispatchEvent(new Event("editor-capture-insertion"));
    const replace = await chooseImport();
    if (replace === null) return;
    busy = true;
    run.disabled = open.disabled = true;
    try {
      const blocks = [],
        warnings = [],
        sources = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        if (!/\.(docx|hwpx|hwp)$/i.test(f.name))
          throw Error("DOCX/HWP/HWPX 파일을 넣어 주세요.");
        status.textContent =
          i + 1 + "/" + files.length + " · " + f.name + " 읽는 중";
        const data = await post("import-file", {
          name: f.name,
          data: base64(await f.arrayBuffer()),
        });
        blocks.push(...data.blocks);
        warnings.push(...data.warnings);
        sources.push(data.source);
        origin.options[0].textContent =
          "자동 (" + data.detected.toUpperCase() + ")";
      }
      let idMap = {};
      document.addEventListener(
        "editor-inserted",
        (e) => (idMap = e.detail.idMap),
        { once: true },
      );
      document.dispatchEvent(
        new CustomEvent("editor-insert-blocks", {
          detail: { blocks, replace },
        }),
      );
      const imported = state(),
        source =
          sources.length === 1 && replace
            ? { ...sources[0], signature: await hash(imported.blocks) }
            : null;
      options({
        sourceDocument: source,
        sourceFiles: [
          ...(replace ? [] : imported.documentOptions?.sourceFiles || []),
          ...sources,
        ],
      });
      showReports(
        warnings.map((w) => ({ ...w, blockId: idMap[w.blockId] || w.blockId })),
      );
      status.textContent =
        files.length + "개 파일 불러옴 · 원본은 문서함 폴더에 보존";
      if (replace && files.length === 1 && $("documentTitle"))
        $("documentTitle").value = files[0].name.replace(/\.[^.]+$/, "");
      document.dispatchEvent(new Event("editor-content-changed"));
    } catch (e) {
      status.textContent = e.message;
      showReports([{ blockId: "", message: e.message, feature: "import" }]);
    } finally {
      busy = false;
      run.disabled = open.disabled = false;
      file.value = "";
    }
  }
  document.addEventListener("dragover", (e) => {
    if ([...e.dataTransfer.types].includes("Files")) {
      e.preventDefault();
      document.body.classList.add("document-dragover");
    }
  });
  document.addEventListener("dragleave", (e) => {
    if (!e.relatedTarget) document.body.classList.remove("document-dragover");
  });
  document.addEventListener("drop", (e) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    document.body.classList.remove("document-dragover");
    importFiles([...e.dataTransfer.files]);
  });
  // Preserve clipboard HTML through the rich parser and insert it at the selection bookmark.
  document.addEventListener(
    "paste",
    (e) => {
      if (!editor.contains(e.target)) return;
      const {html,text} = e.clipboardData && window.OfficeClipboard?.read(e.clipboardData) || {
        html:e.clipboardData?.getData("text/html"),text:e.clipboardData?.getData("text/plain") || ""};
      if (!html || !text.trim()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      document.dispatchEvent(new Event("editor-capture-insertion"));
      try {
        const blocks = D.parse(html, text);
        let idMap = {};
        document.addEventListener(
          "editor-inserted",
          (e) => (idMap = e.detail.idMap),
          { once: true },
        );
        document.dispatchEvent(
          new CustomEvent("editor-insert-blocks", { detail: { blocks } }),
        );
        showReports(
          (D.lastImportWarnings || []).map((w) => ({
            ...w,
            blockId: idMap[w.blockId] || w.blockId,
          })),
        );
        status.textContent = "서식 있는 본문을 커서 위치에 삽입했습니다.";
      } catch (err) {
        status.textContent = err.message;
      }
    },
    true,
  );
  async function execute() {
    if (busy) return;
    const s = state();
    if (!s.blocks.length) {
      status.textContent = "본문을 먼저 작성하거나 파일을 넣어 주세요.";
      return;
    }
    busy = true;
    run.disabled = true;
    try {
      status.textContent = "변환 중";
      let academic;
      if (target.value === "academic") {
        const detail = {blocks: s.blocks};
        document.dispatchEvent(new CustomEvent("editor-academic-export", {detail}));
        if (!detail.payload) throw Error("학사정보 변환에 실패했습니다.");
        academic = detail.payload;
      }
      let native = null,
        warnings = [];
      let content = s.blocks;
      const hancomParagraphs = delivery.value === "clipboard" &&
        !["academic", "pdf"].includes(target.value);
      if (hancomParagraphs) {
        const detail = { blocks: content, style: s.baseStyle };
        document.dispatchEvent(new CustomEvent("editor-hancom-export", { detail }));
        content = detail.blocks;
      }
      if (target.value === "pdf") {
        delivery.value = "file";
        const payload = D.convert(content, {
          ...s.baseStyle,
          ...s.settings,
          page: s.documentOptions?.page,
        });
        native = await post("export-pdf", {
          html: payload.html,
          page: s.documentOptions?.page,
          title: $("documentTitle")?.value || "문서",
        });
      }
      if (delivery.value === "file" && ["docx", "hwp", "hwpx"].includes(target.value)) {
        const source = s.documentOptions?.sourceDocument;
        native = await post("export-file", {
          state: s,
          target: target.value,
          title: $("documentTitle")?.value || "문서",
          source: source
            ? {
                ...source,
                pristine:
                  source.signature &&
                  source.signature === (await hash(s.blocks)),
              }
            : null,
        });
        warnings = native.warnings || [];
      }
      if (delivery.value === "file") {
        if (native?.handled) {
          status.textContent = native.message || "처리 완료";
        } else if (native) {
          if (window.EditorRuntime?.download) {
            window.EditorRuntime.download(native);
            status.textContent = native.name + " · 파일 재읽기 검증 완료";
          } else {
          const a = el("a");
          a.href = "download/" + native.id;
          a.download = native.name;
          document.body.append(a);
          a.click();
          a.remove();
          status.textContent = native.name + " · 파일 재읽기 검증 완료";
          }
        } else {
          const payload = academic || D.convert(content, {
            ...s.baseStyle,
            ...s.settings,
            width: +s.settings.width || 620,
            fontSize: s.baseStyle?.fontSize || 10,
            lineHeight: s.baseStyle?.lineHeight || 1.5,
            paragraphGap: s.baseStyle?.paragraphGap ?? 6,
            page: s.documentOptions?.page,
          });
          const url = URL.createObjectURL(
              new Blob([payload.html], { type: "text/html;charset=utf-8" }),
            ),
            a = el("a");
          a.href = url;
          a.download = ($("documentTitle")?.value || "문서") + ".html";
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          status.textContent = "HTML 파일 저장";
        }
      } else {
        const payload = academic || D.convert(content, {
          ...s.baseStyle,
          ...s.settings,
          width: +s.settings.width || 620,
          fontSize: s.baseStyle?.fontSize || 10,
          lineHeight: s.baseStyle?.lineHeight || 1.5,
          paragraphGap: s.baseStyle?.paragraphGap ?? 6,
          hancomParagraphs,
          page: s.documentOptions?.page,
        });
        await post("copy", payload);
        status.textContent =
          (target.value === "academic"
            ? "학사정보"
            : target.value === "draft"
              ? "기안문"
              : target.value === "hancom-web"
                ? "한컴독스"
                : target.value.toUpperCase()) +
          " 서식 복사 완료 · 대상 본문에 Ctrl+V";
      }
      if (target.value === "academic")
        warnings.push({
          blockId: s.blocks[0]?.id,
          message:
            "학사정보 편집기가 지원하지 않는 자간·줄 간격·개체 속성은 붙여넣기 또는 게시 시 달라질 수 있습니다.",
          feature: "filter",
        });
      showReports(warnings);
      options({
        conversion: {
          origin: origin.value,
          target: target.value,
          delivery: delivery.value,
        },
      });
    } catch (e) {
      status.textContent = delivery.value === "clipboard"
        ? "복사 실패 · " + e.message
        : "파일 저장 실패 · " + e.message;
      showReports([{ blockId: "", message: status.textContent, feature: "export" }]);
    } finally {
      busy = false;
      run.disabled = false;
    }
  }
  run.onclick = execute;
  target.onchange = () => {
    if (target.value === "hancom-web") {
      delivery.value = "clipboard";
      delivery.onchange();
    }
  };
  delivery.onchange = () =>
    (run.textContent =
      delivery.value === "file" ? "변환 · 저장" : "변환 · 복사");
  document.addEventListener("editor-options-restored", (e) => {
    const c = e.detail?.conversion;
    if (c) {
      origin.value = c.origin || "auto";
      target.value = c.target || "draft";
      delivery.value = c.delivery || "clipboard";
      delivery.onchange();
    }
  });
  window.EditorDocumentIO = { importFiles, execute, showReports };
})();
