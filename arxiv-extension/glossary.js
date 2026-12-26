// Sổ thuật ngữ, lưu trong chrome.storage.local dưới dạng { "từ viết thường": mục }.
(function (root) {
  "use strict";

  const keyOf = (term) => term.trim().replace(/\s+/g, " ").toLowerCase();

  // Biểu thức tìm các từ đã lưu trong văn bản; từ dài được ưu tiên. Trả về null nếu sổ trống.
  function termPattern(terms) {
    if (!terms.length) return null;
    const sources = [...terms]
      .sort((a, b) => b.length - a.length)
      .map((term) => term.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"));
    return new RegExp(`(?<![\\p{L}\\p{N}])(?:${sources.join("|")})(?:e?s)?(?![\\p{L}\\p{N}])`, "giu");
  }

  async function load() {
    return (await chrome.storage.local.get({ glossary: {} })).glossary;
  }

  async function save(entry) {
    const glossary = await load();
    glossary[keyOf(entry.term)] = entry;
    await chrome.storage.local.set({ glossary });
  }

  async function remove(term) {
    const glossary = await load();
    delete glossary[keyOf(term)];
    await chrome.storage.local.set({ glossary });
  }

  const api = { keyOf, termPattern, load, save, remove };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ReaderGlossary = api;
})(globalThis);
