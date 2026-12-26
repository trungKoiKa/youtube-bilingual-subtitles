"use strict";

const byId = (id) => document.getElementById(id);
const checkboxes = ["enabled", "showEnglish", "showVietnamese"].map(byId);
const scale = byId("scale");

function updateView() {
  byId("options").disabled = !byId("enabled").checked;
  byId("scaleValue").textContent = `${scale.value}%`;
}

chrome.storage.sync.get(globalThis.BISUB_DEFAULTS).then((settings) => {
  for (const box of checkboxes) box.checked = settings[box.id];
  scale.value = settings.scale;
  updateView();
});

for (const box of checkboxes) {
  box.addEventListener("change", () => {
    chrome.storage.sync.set({ [box.id]: box.checked });
    updateView();
  });
}
scale.addEventListener("input", updateView);
// "change" chỉ chạy khi thả chuột, tránh vượt giới hạn ghi của storage.sync.
scale.addEventListener("change", () => chrome.storage.sync.set({ scale: Number(scale.value) }));
