// Nhớ các bản dịch gần đây trên máy để không trả tiền hai lần cho cùng một phần.
(function (root) {
  "use strict";

  const MAX_ENTRIES = 500;

  // Khóa lấy từ toàn bộ yêu cầu, nên đổi model, ngữ cảnh hay prompt đều tính là phần mới.
  async function keyOf(body) {
    const bytes = new TextEncoder().encode(JSON.stringify(body));
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return [...hash].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  async function load() {
    return (await chrome.storage.local.get({ translations: {} })).translations;
  }

  async function find(key) {
    return (await load())[key]?.result ?? null;
  }

  // Chỉ phần nền được ghi, và ghi lần lượt, để các thay đổi cùng lúc không đè nhau.
  let queue = Promise.resolve();
  function update(change) {
    queue = queue.catch(() => {}).then(async () => {
      const entries = change(Object.entries(await load()));
      await chrome.storage.local.set({ translations: Object.fromEntries(entries) });
    });
    return queue;
  }

  // `source` là { text, paper, url, model }: nơi phần này được bôi đen và model đã dịch.
  function remember(key, result, source, now = Date.now()) {
    return update((entries) =>
      [[key, { ...source, result, at: now }], ...entries.filter(([other]) => other !== key)]
        .sort((a, b) => b[1].at - a[1].at)
        .slice(0, MAX_ENTRIES),
    );
  }

  const forget = (keys) => update((entries) => entries.filter(([key]) => !keys.includes(key)));
  const clear = () => update(() => []);

  // ---- Lịch sử ----

  const plain = (text) => text.trim().replace(/\s+/g, " ").toLowerCase();
  // Bỏ dấu để gõ "co che" vẫn tìm thấy "cơ chế".
  const searchable = (text) => plain(text).normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
  const signature = ({ partOfSpeech, meaning, translation }) => plain([partOfSpeech, meaning, translation].join("|"));
  const addUnique = (list, item, field) => {
    if (!list.some((other) => other[field] === item[field])) list.push(item);
  };

  // Mỗi từ hoặc câu thành một nhóm; nghĩa giống nhau gộp lại, nghĩa khác nhau nằm trong `variants`.
  function history(translations, { query = "", paper = "", kind = "" } = {}) {
    const groups = new Map();
    const entries = Object.entries(translations)
      .filter(([, entry]) => entry.text) // bản cũ chưa lưu câu gốc
      .filter(([, entry]) => (!paper || entry.paper === paper) && (!kind || entry.result.kind === kind))
      .sort((a, b) => b[1].at - a[1].at);

    for (const [key, { text, result, paper: title, url, model }] of entries) {
      const id = plain(text);
      if (!groups.has(id)) groups.set(id, { text, kind: result.kind, keys: [], papers: [], variants: [] });
      const group = groups.get(id);
      group.keys.push(key);
      addUnique(group.papers, { title, url }, "title");
      let variant = group.variants.find((item) => signature(item.result) === signature(result));
      if (!variant) group.variants.push((variant = { result, models: [], paper: title, url }));
      if (!variant.models.includes(model)) variant.models.push(model);
    }

    const wanted = searchable(query);
    return [...groups.values()].filter(({ text, variants }) => {
      const words = variants.flatMap(({ result }) => [result.meaning, result.note, result.translation]);
      return searchable([text, ...words].filter(Boolean).join(" ")).includes(wanted);
    });
  }

  const count = async () => Object.keys(await load()).length;

  const api = { MAX_ENTRIES, keyOf, load, find, remember, forget, clear, count, history };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ReaderTranslations = api;
})(globalThis);
