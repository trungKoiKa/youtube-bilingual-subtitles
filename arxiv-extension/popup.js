const byId = (id) => document.getElementById(id);

function item(entry) {
  const row = document.createElement("li");
  const text = document.createElement("div");
  const term = document.createElement("strong");
  term.textContent = entry.term;
  const kind = document.createElement("span");
  kind.className = "kind";
  kind.textContent = ` · ${entry.partOfSpeech}`;
  text.append(term, kind);
  for (const line of [entry.meaning, entry.note].filter(Boolean)) {
    const paragraph = document.createElement("p");
    paragraph.textContent = line;
    text.append(paragraph);
  }
  const button = document.createElement("button");
  button.textContent = "Xóa";
  button.setAttribute("aria-label", `Xóa ${entry.term}`);
  button.addEventListener("click", async () => {
    await ReaderGlossary.remove(entry.term);
    render();
  });
  row.append(text, button);
  return row;
}

async function render() {
  const entries = Object.values(await ReaderGlossary.load());
  entries.sort((a, b) => a.term.localeCompare(b.term));
  byId("terms").replaceChildren(...entries.map(item));
  byId("empty").hidden = entries.length > 0;
}

render();

async function renderMemory() {
  const count = await ReaderTranslations.count();
  byId("memory").hidden = count === 0;
  byId("memoryCount").textContent = count;
}

byId("forget").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "clear" });
  renderMemory();
});
renderMemory();

const select = byId("model");
select.addEventListener("change", () => chrome.storage.local.set({ model: select.value }));

chrome.runtime.sendMessage({ type: "models" }).then(({ models, selected }) => {
  select.replaceChildren(
    ...models.map(({ id, name, ready }) => {
      const option = new Option(ready ? name : `${name} (chưa có key)`, id);
      option.disabled = !ready;
      return option;
    }),
  );
  select.value = selected ?? "";
  select.disabled = !selected;
  byId("noKey").hidden = Boolean(selected);
});
