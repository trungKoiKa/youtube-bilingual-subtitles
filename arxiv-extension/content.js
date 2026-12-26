// Bôi đen trên arXiv HTML -> nút "Dịch" -> khung kết quả ngay dưới phần bôi đen.
(function () {
  "use strict";

  const { keyOf, termPattern, findEntry, load, save, remove } = ReaderGlossary;
  const BLOCK = ".ltx_para, .ltx_abstract, .ltx_caption, .ltx_title, .ltx_item, td, .ltx_p";
  const GAP = 8;

  const article = document.querySelector("article.ltx_document") ?? document.querySelector(".ltx_page_main");
  if (!article) return;

  let glossary = {};
  let savedRanges = [];
  let anchor = null; // Range đang được dịch
  let requestId = 0;

  // ---- Lấy chữ từ trang ----

  // Công thức được thay bằng LaTeX, chú thích cuối trang bị bỏ.
  function textOf(range) {
    const box = document.createElement("div");
    box.append(range.cloneContents());
    for (const note of box.querySelectorAll(".ltx_note, script, style")) note.remove();
    for (const math of box.querySelectorAll("math")) {
      const tex = math.getAttribute("alttext");
      math.replaceWith(tex ? `$${tex}$` : math.textContent);
    }
    return box.textContent.replace(/\s+/g, " ");
  }

  function textOfElement(element) {
    if (!element) return "";
    const range = document.createRange();
    range.selectNodeContents(element);
    return textOf(range).trim();
  }

  const elementOf = (node) => (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement);

  function readSelection(range) {
    const text = textOf(range).trim();
    const start = elementOf(range.startContainer);
    const block = start.closest(BLOCK);
    let before = "";
    let after = "";
    if (block) {
      const outside = document.createRange();
      outside.selectNodeContents(block);
      outside.setEnd(range.startContainer, range.startOffset);
      before = textOf(outside);
      if (block.contains(range.endContainer)) {
        outside.selectNodeContents(block);
        outside.setStart(range.endContainer, range.endOffset);
        after = textOf(outside);
      }
    }
    return {
      text,
      before,
      after,
      section: textOfElement(start.closest("section")?.querySelector(":scope > .ltx_title")),
      title: textOfElement(document.querySelector(".ltx_title_document")),
      abstract: block?.matches(".ltx_abstract") ? "" : textOfElement(document.querySelector(".ltx_abstract")),
    };
  }

  // ---- Giao diện, đặt trong shadow DOM để không lẫn CSS với arXiv ----

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  const host = el("div");
  host.style.cssText = "position:absolute;top:0;left:0;z-index:2147483000";
  const shadow = host.attachShadow({ mode: "closed" });
  const style = el("style");
  style.textContent = `
    :host { color-scheme: light; --ink: #1d2726; --muted: #5a6866; --line: #d5dddb; --paper: #fff; --accent: #1f6f67; }
    :host([data-theme="dark"]) { color-scheme: dark; --ink: #e6eceb; --muted: #a3b0ae; --line: #3c4846; --paper: #1e2625; --accent: #7cc7be; }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    button { font: inherit; cursor: pointer; }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .trigger, .panel { position: absolute; color: var(--ink); background: var(--paper); border: 1px solid var(--line); box-shadow: 0 4px 16px rgb(0 0 0 / 18%); font: 15px/1.5 system-ui, sans-serif; }
    .trigger { padding: 4px 12px; border-radius: 6px; color: var(--accent); font-weight: 600; white-space: nowrap; }
    .panel { width: min(360px, calc(100vw - 16px)); max-height: 60vh; overflow: auto; padding: 12px 16px; border-radius: 8px; overflow-wrap: anywhere; }
    p { margin: 0; }
    .head { color: var(--muted); font-size: 13px; }
    .head b { color: var(--ink); font-size: 15px; }
    .meaning { font-size: 17px; font-weight: 600; margin-top: 2px; }
    .note { margin-top: 6px; }
    dl { margin: 10px 0 0; padding-top: 10px; border-top: 1px solid var(--line); font-size: 14px; }
    dt { color: var(--muted); }
    dd { margin: 0 0 6px; }
    dd:last-child { margin-bottom: 0; }
    .action { margin-top: 10px; padding: 4px 10px; border: 1px solid var(--line); border-radius: 6px; color: var(--accent); background: none; font-size: 14px; }
    .action + .action { margin-left: 8px; }
    .models { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--line); color: var(--muted); font-size: 13px; }
    .models .action { margin: 0; padding: 2px 8px; font-size: 13px; }
    .status { color: var(--muted); }
  `;
  const trigger = el("button", "trigger", "Dịch");
  const panel = el("div", "panel");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Bản dịch");
  panel.setAttribute("aria-live", "polite");
  trigger.hidden = panel.hidden = true;
  shadow.append(style, trigger, panel);
  document.documentElement.append(host);

  // Đặt dưới phần bôi đen, hoặc phía trên nếu bên dưới không đủ chỗ.
  function place(node, range) {
    host.dataset.theme = document.documentElement.dataset.theme ?? "";
    node.hidden = false;
    const rects = range.getClientRects();
    const last = rects[rects.length - 1] ?? range.getBoundingClientRect();
    const top = range.getBoundingClientRect().top;
    const { width, height } = node.getBoundingClientRect();
    const left = node === trigger ? last.right - width : last.left;
    const maxLeft = document.documentElement.clientWidth - width - GAP;
    const fitsBelow = last.bottom + GAP + height <= innerHeight;
    const y = fitsBelow || top - GAP - height < 0 ? last.bottom + GAP : top - GAP - height;
    node.style.left = `${Math.max(GAP, Math.min(left, maxLeft)) + scrollX}px`;
    node.style.top = `${y + scrollY}px`;
  }

  function hide() {
    requestId++;
    anchor = null;
    trigger.hidden = panel.hidden = true;
  }

  function show(...nodes) {
    panel.replaceChildren(...nodes);
    place(panel, anchor);
  }

  function action(label, onClick) {
    const button = el("button", "action", label);
    button.addEventListener("click", onClick);
    return button;
  }

  // Dòng cuối khung: model vừa dùng và các model khác có thể dịch lại.
  function modelRow(reply, range) {
    if (!reply?.model) return [];
    const row = el("div", "models");
    row.append(el("span", "", reply.model.name));
    if (reply.cached) row.append(action("Dịch mới", () => translate(range, { model: reply.model.id, fresh: true })));
    if (reply.others.length) {
      row.append(el("span", "", "· Dịch lại bằng"));
      for (const { id, name } of reply.others) row.append(action(name, () => translate(range, { model: id })));
    }
    return [row];
  }

  function showTerm(entry, footer = []) {
    const head = el("p", "head");
    head.append(el("b", "", entry.term), ` · ${entry.partOfSpeech}`);
    const nodes = [head, el("p", "meaning", entry.meaning)];
    if (entry.note) nodes.push(el("p", "note", entry.note));

    const saved = glossary[keyOf(entry.term)];
    const same = saved && ["partOfSpeech", "meaning", "note"].every((field) => saved[field] === entry[field]);
    const label = same ? "Xóa khỏi sổ" : saved ? "Cập nhật trong sổ" : "Lưu vào sổ";
    const button = action(label, async () => {
      button.disabled = true;
      const id = requestId;
      try {
        await (same ? remove(entry.term) : save(entry));
        glossary = await load();
        if (id === requestId) showTerm(entry, footer);
      } catch {
        if (id === requestId) show(el("p", "", "Không lưu được. Hãy tải lại trang rồi thử lại."));
      }
    });
    show(...nodes, button, ...footer);
  }

  function showPassage({ translation, phrases }, footer) {
    const nodes = [el("p", "", translation)];
    if (phrases.length) {
      const list = el("dl");
      for (const { en, vi } of phrases) list.append(el("dt", "", en), el("dd", "", vi));
      nodes.push(list);
    }
    show(...nodes, ...footer);
  }

  // Nghĩa đã lưu trong sổ: không gọi API, trừ khi người đọc muốn nghĩa ở ngữ cảnh khác.
  function showSaved(entry, range) {
    hide();
    anchor = range;
    showTerm(entry, [action("Dịch theo ngữ cảnh này", () => translate(range))]);
  }

  // Không truyền model thì dùng model đang chọn trong popup.
  async function translate(range, { model = null, fresh = false } = {}) {
    hide();
    anchor = range;
    const id = requestId;
    const selection = readSelection(range);
    show(el("p", "status", "Đang dịch…"));
    let reply;
    try {
      reply = await chrome.runtime.sendMessage({ type: "translate", selection, model, fresh });
    } catch {
      // Sau khi cập nhật extension, trang đang mở mất kết nối với phần nền.
      reply = { error: "Extension vừa được cập nhật. Hãy tải lại trang.", stale: true };
    }
    if (id !== requestId) return; // đã đóng hoặc đã chọn phần khác

    const footer = modelRow(reply, range);
    if (reply.error) {
      const retry = reply.stale ? [] : [action("Thử lại", () => translate(range, { model, fresh }))];
      show(el("p", "", reply.error), ...retry, ...footer);
    } else if (reply.result.kind === "passage") {
      showPassage(reply.result, footer);
    } else {
      const { partOfSpeech, meaning, note } = reply.result;
      const url = location.href.split("#")[0];
      showTerm({ term: selection.text, partOfSpeech, meaning, note, paper: selection.title, url }, footer);
    }
  }

  // ---- Từ đã lưu ----

  function markSaved() {
    savedRanges = [];
    const pattern = termPattern(Object.keys(glossary));
    if (pattern) {
      const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.parentElement.closest("math, script, style, .ltx_bibliography")) continue;
        for (const match of node.data.matchAll(pattern)) {
          const range = document.createRange();
          range.setStart(node, match.index);
          range.setEnd(node, match.index + match[0].length);
          savedRanges.push(range);
        }
      }
    }
    CSS.highlights.set("reader-saved", new Highlight(...savedRanges));
  }

  function savedAt(x, y) {
    const position = document.caretPositionFromPoint(x, y);
    if (!position) return null;
    const range = savedRanges.find((item) => item.isPointInRange(position.offsetNode, position.offset));
    if (!range) return null;
    const entry = findEntry(glossary, range.toString());
    return entry && { entry, range };
  }

  async function refresh() {
    glossary = await load();
    markSaved();
  }

  // ---- Sự kiện ----

  const inside = (event) => event.composedPath().includes(host);

  function offer() {
    const selection = getSelection();
    if (selection.isCollapsed || !selection.rangeCount) return;
    const range = selection.getRangeAt(0).cloneRange();
    if (!article.contains(range.commonAncestorContainer)) return;
    if (elementOf(range.commonAncestorContainer).closest("math")) return;
    if (!/\p{L}/u.test(range.toString())) return;
    hide();
    anchor = range;
    place(trigger, range);
  }

  trigger.addEventListener("pointerdown", (event) => event.preventDefault()); // giữ phần bôi đen
  trigger.addEventListener("click", () => {
    const entry = findEntry(glossary, textOf(anchor));
    if (entry) showSaved(entry, anchor);
    else translate(anchor);
  });

  document.addEventListener("pointerdown", (event) => {
    if (!inside(event)) hide();
  });
  document.addEventListener("mouseup", (event) => {
    if (!inside(event)) setTimeout(offer); // đợi trình duyệt cập nhật vùng chọn
  });
  document.addEventListener("keyup", (event) => {
    if (event.key === "Shift" && !inside(event)) offer();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hide();
  });
  document.addEventListener("click", (event) => {
    if (inside(event) || !getSelection().isCollapsed || event.target.closest?.("a")) return;
    const saved = savedAt(event.clientX, event.clientY);
    if (saved) showSaved(saved.entry, saved.range);
  });

  chrome.storage.onChanged.addListener((changes) => {
    if (changes.glossary) refresh();
  });
  refresh();
})();
