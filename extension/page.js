// Chạy trong ngữ cảnh của trang YouTube để dùng được API của trình phát.
//
// YouTube chỉ trả phụ đề khi yêu cầu có tham số do chính trình phát tạo ra.
// Vì vậy ta bật phụ đề của trình phát, ghi lại các tham số đó, rồi dùng chúng
// để tải bản tiếng Anh và bản tiếng Việt của cùng video.
(() => {
  "use strict";

  const originalFetch = window.fetch;
  const capturedUrls = new Map(); // videoId -> URL
  let currentLoad = 0;
  let ccOwner = 0; // lần tải đang tạm bật CC, 0 nếu không có

  function capture(rawUrl) {
    try {
      const url = new URL(rawUrl, location.href);
      if (url.pathname !== "/api/timedtext" || !url.searchParams.has("pot")) return;
      capturedUrls.set(url.searchParams.get("v"), url);
    } catch {
      // URL lạ, không phải của phụ đề.
    }
  }

  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    capture(url);
    return originalOpen.apply(this, arguments);
  };
  window.fetch = function (input) {
    capture(input instanceof Request ? input.url : input);
    return originalFetch.apply(this, arguments);
  };

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const send = (message) =>
    window.postMessage({ source: "bisub-page", ...message }, location.origin);

  async function waitFor(check, timeoutMs, isStale) {
    const deadline = Date.now() + timeoutMs;
    while (!isStale() && Date.now() < deadline) {
      const value = check();
      if (value) return value;
      await sleep(200);
    }
    return null;
  }

  function pickEnglish(tracks) {
    const english = tracks.filter((t) => /^en(-|$)/.test(t.languageCode));
    return english.find((t) => t.kind !== "asr") ?? english[0];
  }

  async function captureUrl(player, videoId, track, loadId, isStale) {
    if (capturedUrls.has(videoId)) return capturedUrls.get(videoId);
    // Nếu lần tải trước bật CC mà chưa kịp tắt, lần này nhận việc tắt thay.
    const userHadCaptions = ccOwner === 0 && (player.isSubtitlesOn?.() ?? false);
    if (!userHadCaptions) ccOwner = loadId;
    try {
      player.loadModule("captions");
      await waitFor(() => player.getOption("captions", "tracklist")?.length, 5000, isStale);
      if (isStale()) return null;
      if (!capturedUrls.has(videoId)) {
        player.setOption("captions", "track", {
          languageCode: track.languageCode,
          ...(track.kind ? { kind: track.kind } : {}),
        });
      }
      return await waitFor(() => capturedUrls.get(videoId), 8000, isStale);
    } finally {
      // Trả nút CC về trạng thái cũ của người dùng, kể cả khi bị hủy giữa chừng.
      if (ccOwner === loadId) {
        ccOwner = 0;
        player.setOption("captions", "track", {});
      }
    }
  }

  async function fetchTrack(track, captured, translateTo) {
    const url = new URL(track.baseUrl, location.href);
    for (const [key, value] of captured.searchParams) {
      if (!url.searchParams.has(key) && !["lang", "kind", "name", "tlang"].includes(key)) {
        url.searchParams.set(key, value);
      }
    }
    url.searchParams.set("fmt", "json3");
    if (translateTo) url.searchParams.set("tlang", translateTo);
    const response = await originalFetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.text();
    if (!body) throw new Error("Phụ đề rỗng");
    return JSON.parse(body);
  }

  async function load(videoId) {
    const loadId = ++currentLoad;
    const isStale = () => loadId !== currentLoad;
    const status = (code) => !isStale() && send({ type: "status", videoId, code });

    const ready = await waitFor(
      () => {
        const player = document.getElementById("movie_player");
        const response = player?.getPlayerResponse?.();
        return response?.videoDetails?.videoId === videoId ? { player, response } : null;
      },
      20000,
      isStale
    );
    if (!ready) return status("failed");

    const { player, response } = ready;
    const tracks = response.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
    const english = pickEnglish(tracks);
    if (!english) return status("no-english");

    // Trong lúc quảng cáo chạy, trình phát chưa tải phụ đề của video chính.
    await waitFor(
      () => !player.classList.contains("ad-showing") && [1, 2].includes(player.getPlayerState()),
      10 * 60 * 1000,
      isStale
    );
    if (isStale()) return;

    const captured = await captureUrl(player, videoId, english, loadId, isStale);
    if (isStale()) return;
    if (!captured) return status("failed");

    const human = tracks.find((t) => /^vi(-|$)/.test(t.languageCode) && t.kind !== "asr");
    const [en, vi] = await Promise.allSettled([
      fetchTrack(english, captured),
      human ? fetchTrack(human, captured) : fetchTrack(english, captured, "vi"),
    ]);
    if (isStale()) return;
    if (en.status === "rejected" && vi.status === "rejected") {
      capturedUrls.delete(videoId);
      return status("failed");
    }
    send({
      type: "captions",
      videoId,
      english: en.value ?? null,
      vietnamese: vi.value ?? null,
      autoEnglish: english.kind === "asr",
      translated: !human,
    });
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.source !== "bisub-content") return;
    if (event.data.type === "load") {
      load(event.data.videoId).catch(() =>
        send({ type: "status", videoId: event.data.videoId, code: "failed" })
      );
    } else if (event.data.type === "cancel") {
      currentLoad++;
    }
  });
})();
