// Vẽ phụ đề song ngữ lên trình phát và đồng bộ với thời gian của video.
(() => {
  "use strict";

  const { parseJson3, pairTranslated, textAt } = globalThis.BisubCaptions;
  const MESSAGES = {
    "no-english": "Video này không có phụ đề tiếng Anh.",
    "no-vietnamese": "Chưa tải được bản tiếng Việt. Tải lại trang để thử lại.",
    failed: "Không tải được phụ đề. Tải lại trang để thử lại.",
  };

  let settings = { ...globalThis.BISUB_DEFAULTS };
  let videoId = null;
  let captions = null; // { english: cue[], vietnamese: cue[] }
  let frame = 0;
  let noticeTimer = 0;

  const overlay = document.createElement("div");
  overlay.className = "bisub-overlay";
  const box = document.createElement("div");
  box.className = "bisub-box";
  const lines = {
    english: makeLine("bisub-en", "en"),
    vietnamese: makeLine("bisub-vi", "vi"),
  };
  const notice = makeLine("bisub-notice", "vi");
  box.append(lines.english, lines.vietnamese, notice);
  overlay.append(box);

  function makeLine(className, lang) {
    const el = document.createElement("div");
    el.className = `bisub-line ${className}`;
    el.lang = lang;
    return el;
  }

  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  const getPlayer = () => document.getElementById("movie_player");
  const getVideoId = () =>
    location.pathname === "/watch" ? new URLSearchParams(location.search).get("v") : null;

  function attach() {
    const player = getPlayer();
    if (player && overlay.parentElement !== player) player.append(overlay);
    return player;
  }

  function showNotice(code) {
    attach();
    setText(notice, MESSAGES[code] ?? MESSAGES.failed);
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => setText(notice, ""), 5000);
  }

  function render() {
    frame = requestAnimationFrame(render);
    const player = attach();
    const video = player?.querySelector("video.html5-main-video");
    if (!video) return;
    const inAd = player.classList.contains("ad-showing");
    const ms = video.currentTime * 1000;
    const show = (key, on) =>
      setText(lines[key], on && !inAd ? textAt(captions[key], ms) : "");
    show("english", settings.showEnglish);
    show("vietnamese", settings.showVietnamese);
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    captions = null;
    clearTimeout(noticeTimer);
    for (const el of [lines.english, lines.vietnamese, notice]) setText(el, "");
    // Lớp này ẩn phụ đề gốc của YouTube, nên chỉ có khi ta đang hiện phụ đề.
    getPlayer()?.classList.remove("bisub-active");
  }

  function refresh() {
    const next = settings.enabled ? getVideoId() : null;
    if (next === videoId) return;
    videoId = next;
    stop();
    window.postMessage(
      { source: "bisub-content", type: next ? "load" : "cancel", videoId: next },
      location.origin
    );
  }

  function onCaptions(data) {
    captions = data.translated
      ? pairTranslated(data.english, data.vietnamese, { autoEnglish: data.autoEnglish })
      : { english: parseJson3(data.english), vietnamese: parseJson3(data.vietnamese) };
    attach()?.classList.add("bisub-active");
    if (!captions.vietnamese.length) showNotice("no-vietnamese");
    cancelAnimationFrame(frame);
    render();
  }

  function applySettings(changes) {
    settings = { ...settings, ...changes };
    overlay.style.setProperty("--bisub-scale", settings.scale / 100);
    refresh();
  }

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (event.source !== window || data?.source !== "bisub-page") return;
    if (!videoId || data.videoId !== videoId) return;
    if (data.type === "captions") onCaptions(data);
    else if (data.type === "status") showNotice(data.code);
  });

  document.addEventListener("yt-navigate-finish", refresh);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    applySettings(
      Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.newValue]))
    );
  });
  chrome.storage.sync.get(globalThis.BISUB_DEFAULTS).then(applySettings);
})();
