const test = require("node:test");
const assert = require("node:assert/strict");
const { parseJson3, pairTranslated, textAt } = require("../extension/captions.js");

const event = (tStartMs, dDurationMs, ...texts) => ({
  tStartMs,
  dDurationMs,
  segs: texts.map((utf8) => ({ utf8 })),
});

test("gộp các đoạn chữ và bỏ xuống dòng", () => {
  assert.deepEqual(parseJson3({ events: [event(100, 50, "a lot\nof", " papers.")] }), [
    { start: 100, end: 150, text: "a lot of papers." },
  ]);
});

test("bỏ sự kiện không có chữ", () => {
  assert.deepEqual(parseJson3({ events: [{ tStartMs: 0 }, event(5, 5, "\n")] }), []);
  assert.deepEqual(parseJson3(null), []);
});

test("cắt câu bị câu sau chồng lên (phụ đề tự động)", () => {
  const cues = parseJson3({ events: [event(0, 5000, "one"), event(2000, 5000, "two")] });
  assert.equal(textAt(cues, 1999), "one");
  assert.equal(textAt(cues, 2000), "two");
});

test("giữ cả hai câu bắt đầu cùng lúc", () => {
  const cues = parseJson3({ events: [event(0, 100, "- Hi"), event(0, 200, "- Hello")] });
  assert.deepEqual(cues, [{ start: 0, end: 200, text: "- Hi - Hello" }]);
});

test("không hiện gì ngoài khoảng thời gian của câu", () => {
  const cues = parseJson3({ events: [event(100, 100, "a"), event(300, 100, "b")] });
  for (const ms of [0, 99, 200, 299, 400]) assert.equal(textAt(cues, ms), "");
  assert.equal(textAt(cues, 100), "a");
  assert.equal(textAt(cues, 399), "b");
  assert.equal(textAt([], 10), "");
});

const pair = (en, vi, options) => pairTranslated({ events: en }, { events: vi }, options);

test("mảnh dịch bị trống: câu tiếng Việt vẫn hiện đến khi nói xong", () => {
  const { english, vietnamese } = pair(
    [event(0, 2000, "when you read,"), event(2000, 2000, "or hear about it."), event(4000, 1000, "Next.")],
    [event(0, 2000, "khi đọc hoặc nghe về nó."), event(4000, 1000, "Tiếp.")]
  );
  assert.equal(textAt(vietnamese, 3500), "khi đọc hoặc nghe về nó.");
  assert.equal(textAt(english, 500), "when you read, or hear about it.");
  assert.equal(textAt(vietnamese, 4000), "Tiếp.");
});

test("phụ đề tự động: tách dòng tiếng Anh theo mốc của bản dịch", () => {
  const { english, vietnamese } = pair(
    [event(0, 6000, "hello everyone\nthis is a talk"), event(4000, 4000, "about cats")],
    [event(0, 4000, "Chào mọi người."), event(1500, 4000, "Đây là bài nói"), event(4000, 4000, "về mèo.")],
    { autoEnglish: true }
  );
  assert.deepEqual(english, [
    { start: 0, end: 1500, text: "hello everyone" },
    { start: 1500, end: 8000, text: "this is a talk about cats" },
  ]);
  assert.deepEqual(vietnamese.map((c) => c.text), ["Chào mọi người.", "Đây là bài nói về mèo."]);
});

test("câu quá dài được chia, không tách trước mảnh trống", () => {
  const long = "x".repeat(50);
  const en = [0, 1, 2, 3].map((i) => event(i * 2000, 2000, long));
  const vi = [0, 1, 3].map((i) => event(i * 2000, 2000, `${long}${i}`));
  const { vietnamese } = pair(en, vi);
  assert.ok(vietnamese.length > 1);
  assert.ok(vietnamese.every((c) => c.text && c.start !== 4000));
});

test("khoảng im lặng dài kết thúc câu", () => {
  const { vietnamese } = pair(
    [event(0, 1000, "one"), event(5000, 1000, "two")],
    [event(0, 1000, "một"), event(5000, 1000, "hai")]
  );
  assert.equal(textAt(vietnamese, 3000), "");
  assert.equal(textAt(vietnamese, 5000), "hai");
});

test("YouTube bỏ sót cả đoạn dài: tiếng Anh vẫn được chia nhỏ", () => {
  const en = Array.from({ length: 12 }, (_, i) => event(i * 3000, 3000, "y".repeat(40)));
  const { english, vietnamese } = pair(en, [event(0, 3000, "chỉ có câu này")]);
  assert.ok(english.every((c) => c.text.length <= 180 && c.end - c.start <= 15000));
  assert.equal(textAt(vietnamese, 1000), "chỉ có câu này");
  assert.equal(textAt(vietnamese, 30000), "");
});
