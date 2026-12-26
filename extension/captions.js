// Xử lý dữ liệu phụ đề json3 của YouTube. Không đụng tới DOM nên test được bằng Node.
(function (root) {
  "use strict";

  const MAX_CHARS = 120; // mỗi ngôn ngữ, khoảng hai dòng trên màn hình
  const MAX_DURATION = 10000;
  const PAUSE = 1000; // im lặng lâu hơn mức này thì coi như hết câu
  const SENTENCE_END = /[.?!…]["'”’)\]]*$/;
  const CLAUSE_END = /[,;:]["'”’)\]]*$/;

  const clean = (text) => text.replace(/[\u200b\s]+/g, " ").trim();
  const join = (items, key) => clean(items.map((item) => item[key]).join(" "));

  // Trả về [{start, end, text}] (mili giây), đã sắp xếp theo thời gian.
  function parseJson3(data) {
    return parse(data).map(({ start, end, text }) => ({ start, end, text }));
  }

  // Như parseJson3 nhưng giữ thêm `lines`: các dòng gốc của câu.
  function parse(data) {
    const cues = [];
    for (const event of data?.events ?? []) {
      if (!event.segs) continue;
      const raw = event.segs.map((seg) => seg.utf8 ?? "").join("");
      const text = clean(raw);
      if (!text) continue; // phụ đề tự động chèn các dòng chỉ có xuống dòng
      const lines = raw.split("\n").map(clean).filter(Boolean);
      const start = event.tStartMs ?? 0;
      cues.push({ start, end: start + (event.dDurationMs ?? 0), text, lines });
    }
    cues.sort((a, b) => a.start - b.start);

    const merged = [];
    for (const cue of cues) {
      const last = merged[merged.length - 1];
      if (last && last.start === cue.start) {
        // Hai người nói cùng lúc: gộp để không mất câu nào.
        last.text += " " + cue.text;
        last.lines.push(...cue.lines);
        last.end = Math.max(last.end, cue.end);
      } else {
        merged.push(cue);
      }
    }
    // Phụ đề tự động có các câu chồng thời gian lên nhau; câu sau thay câu trước.
    for (let i = 0; i < merged.length - 1; i++) {
      merged[i].end = Math.min(merged[i].end, merged[i + 1].start);
    }
    return merged;
  }

  // Phụ đề Anh tự động gộp hai dòng vào một câu, còn bản dịch có mốc thời gian
  // riêng cho từng dòng. Tách tiếng Anh ra theo dòng để hai bên khớp nhau.
  function splitLines(cue, viStarts) {
    if (cue.lines.length < 2) return [cue];
    const inside = viStarts.filter((ms) => ms > cue.start && ms < cue.end);
    const exact = inside.length === cue.lines.length - 1;
    const total = cue.lines.join("").length;
    let before = 0;
    const starts = cue.lines.map((line, i) => {
      const guess = cue.start + ((cue.end - cue.start) * before) / total;
      before += line.length;
      return i === 0 ? cue.start : exact ? inside[i - 1] : guess;
    });
    return cue.lines.map((text, i) => ({
      start: starts[i],
      end: starts[i + 1] ?? cue.end,
      text,
    }));
  }

  // Chia nhóm quá dài làm đôi, ưu tiên chỗ hết câu, rồi dấu phẩy, rồi chỗ cân nhất.
  function splitLong(units) {
    const size = (list) => Math.max(join(list, "en").length, join(list, "vi").length);
    const duration = units[units.length - 1].end - units[0].start;
    if (size(units) <= MAX_CHARS && duration <= MAX_DURATION) return [units];
    // Mảnh không có bản dịch thường có nghĩa nằm ở mảnh trước nên không được tách.
    // Nhưng nếu trống quá lâu thì YouTube đã bỏ sót: để tiếng Anh chạy tiếp một mình.
    const untranslated =
      units.slice(1).every((unit) => !unit.vi) &&
      (size(units) > MAX_CHARS * 1.5 || duration > MAX_DURATION * 1.5);
    let best = null;
    for (let i = 1; i < units.length; i++) {
      if (!units[i].vi && !untranslated) continue;
      const left = units.slice(0, i);
      const right = units.slice(i);
      const previous = units[i - 1].vi;
      const penalty = SENTENCE_END.test(previous) ? 0 : CLAUSE_END.test(previous) ? 15 : 45;
      const cost = Math.abs(size(left) - size(right)) + penalty;
      if (!best || cost < best.cost) best = { cost, left, right };
    }
    return best ? [...splitLong(best.left), ...splitLong(best.right)] : [units];
  }

  // Ghép phụ đề Anh với bản dịch máy của chính nó thành các câu có chung thời gian.
  //
  // YouTube dịch cả câu rồi rải chữ vào các mảnh, nên một mảnh có thể chứa nghĩa
  // của mảnh sau, còn mảnh sau bị trống. Hiện từng mảnh sẽ làm chữ xuất hiện sớm
  // rồi biến mất khi người nói mới nói tới.
  function pairTranslated(englishData, vietnameseData, { autoEnglish = false } = {}) {
    const vi = parse(vietnameseData);
    let en = parse(englishData);
    if (!en.length || !vi.length) return { english: en, vietnamese: vi };
    if (autoEnglish) {
      const starts = vi.map((cue) => cue.start);
      en = en.flatMap((cue) => splitLines(cue, starts));
    }

    const units = en.map((cue) => ({ start: cue.start, end: cue.end, en: cue.text, vi: "" }));
    let index = 0;
    for (const cue of vi) {
      while (index + 1 < units.length && units[index + 1].start <= cue.start) index++;
      units[index].vi = clean(`${units[index].vi} ${cue.text}`);
    }

    const groups = [];
    let current = [];
    units.forEach((unit, i) => {
      current.push(unit);
      const next = units[i + 1];
      const paused = next && next.start - unit.end > PAUSE;
      const finished = next?.vi && SENTENCE_END.test(unit.vi || current.findLast((u) => u.vi)?.vi);
      if (!next || paused || finished) {
        groups.push(...splitLong(current));
        current = [];
      }
    });

    const english = [];
    const vietnamese = [];
    groups.forEach((group, i) => {
      const start = group[0].start;
      const nextStart = groups[i + 1]?.[0].start ?? Infinity;
      let end = group[group.length - 1].end;
      if (nextStart - end < PAUSE / 2) end = nextStart; // tránh nhấp nháy giữa hai câu
      english.push({ start, end, text: join(group, "en") });
      vietnamese.push({ start, end, text: join(group, "vi") });
    });
    return { english, vietnamese };
  }

  // Câu đang hiện tại thời điểm `ms`, hoặc "" nếu không có.
  function textAt(cues, ms) {
    let lo = 0;
    let hi = cues.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (cues[mid].start <= ms) {
        found = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return found >= 0 && ms < cues[found].end ? cues[found].text : "";
  }

  const api = { parseJson3, pairTranslated, textAt };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BisubCaptions = api;
})(globalThis);
