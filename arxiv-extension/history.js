// Trang xem lại các bản đã dịch. Chỉ đọc dữ liệu trên máy, không gọi API.
const { keyOf, load: loadGlossary, save } = ReaderGlossary;
const byId = (id) => document.getElementById(id);

let translations = {};
let glossary = {};

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function button(label, onClick) {
  const node = el("button", "", label);
  node.type = "button";
  node.addEventListener("click", async () => {
    node.disabled = true;
    await onClick(); // danh sách tự vẽ lại khi dữ liệu đổi
  });
  return node;
}

// Mở paper và cuộn tới chỗ đã bôi đen, nếu phần đầu không có công thức.
function paperLink({ title, url }, text) {
  const start = text.split(" ").slice(0, 6).join(" ");
  const fragment = start.includes("$") ? "" : `#:~:text=${encodeURIComponent(start).replace(/-/g, "%2D")}`;
  const link = el("a", "", title || url);
  link.href = url + fragment;
  link.target = "_blank";
  return link;
}

function termVariant(text, { result, models, paper, url }) {
  const { partOfSpeech, meaning, note } = result;
  const node = el("div", "variant", el("p", "", el("span", "meaning", meaning), ` · ${partOfSpeech}`));
  if (note) node.append(el("p", "", note));
  node.append(el("p", "small", models.join(", ")));

  const saved = glossary[keyOf(text)];
  if (saved?.meaning === meaning && saved.partOfSpeech === partOfSpeech) {
    node.append(el("p", "small", "Đã có trong sổ"));
  } else {
    const label = saved ? "Dùng nghĩa này trong sổ" : "Lưu vào sổ";
    node.append(button(label, () => save({ term: text, partOfSpeech, meaning, note, paper, url })));
  }
  return node;
}

function passageVariant({ result, models }) {
  const node = el("div", "variant", el("p", "", result.translation));
  if (result.phrases.length) {
    node.append(el("dl", "", ...result.phrases.flatMap(({ en, vi }) => [el("dt", "", en), el("dd", "", vi)])));
  }
  node.append(el("p", "small", models.join(", ")));
  return node;
}

function row({ text, kind, keys, papers, variants }) {
  const remove = button("Xóa", () => chrome.runtime.sendMessage({ type: "forget", keys }));
  remove.setAttribute("aria-label", `Xóa ${text.slice(0, 60)}`);
  const links = papers.flatMap((paper, index) => [index ? " · " : "", paperLink(paper, text)]);
  return el(
    "li",
    "",
    el("div", "head", el("p", kind, text), remove),
    ...variants.map((variant) => (kind === "term" ? termVariant(text, variant) : passageVariant(variant))),
    el("p", "small papers", ...links),
  );
}

function renderPapers() {
  const select = byId("paper");
  const chosen = select.value;
  const titles = [...new Set(Object.values(translations).map((entry) => entry.paper).filter(Boolean))].sort();
  select.replaceChildren(new Option("Tất cả", ""), ...titles.map((title) => new Option(title, title)));
  select.value = titles.includes(chosen) ? chosen : "";
}

function renderList() {
  const filter = { query: byId("query").value, paper: byId("paper").value, kind: byId("kind").value };
  const groups = ReaderTranslations.history(translations, filter);
  const entries = Object.values(translations);
  const old = entries.filter((entry) => !entry.text).length;

  let status = `${groups.length} mục`;
  if (!entries.length) status = "Chưa có bản dịch nào. Mở một paper trên arxiv.org/html, bôi đen rồi bấm Dịch.";
  else if (!groups.length && entries.length > old) status = "Không có mục nào khớp. Thử từ khóa khác hoặc bỏ bớt bộ lọc.";
  if (old) status += ` · ${old} bản dịch cũ chưa lưu câu gốc nên không hiện ở đây.`;
  byId("status").textContent = status;
  byId("list").replaceChildren(...groups.map(row));
}

async function refresh() {
  [translations, glossary] = await Promise.all([ReaderTranslations.load(), loadGlossary()]);
  renderPapers();
  renderList();
}

byId("filters").addEventListener("input", renderList);
byId("filters").addEventListener("submit", (event) => event.preventDefault());
chrome.storage.onChanged.addListener(refresh);
refresh();
