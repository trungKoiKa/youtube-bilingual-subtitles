const test = require("node:test");
const assert = require("node:assert/strict");
const { MODELS, parseEnv, kindOf, buildRequest, readResponse, errorText } = require("../arxiv-extension/models.js");
const { termPattern, findEntry } = require("../arxiv-extension/glossary.js");

test("đọc .env có chú thích, dấu nháy và xuống dòng Windows", () => {
  const env = parseEnv('\ufeff# ghi chú\r\nANTHROPIC_API_KEY="abc=1" # key\r\nexport B = x # y\r\nC=\r\nD=# trống\r\n');
  assert.deepEqual(env, { ANTHROPIC_API_KEY: "abc=1", B: "x", C: "", D: "" });
});

test("phân biệt cụm từ với câu", () => {
  assert.equal(kindOf("albeit"), "term");
  assert.equal(kindOf("et al."), "term");
  assert.equal(kindOf("scaled dot-product attention"), "term");
  assert.equal(kindOf("We do this."), "passage");
  assert.equal(kindOf("one two three four five six seven"), "passage");
});

const [HAIKU, LUNA, GEMINI] = MODELS.map((model) => model.id);

// Phản hồi mẫu của từng hãng, có phần suy nghĩ đứng trước câu trả lời.
const replies = {
  [HAIKU]: (text) => ({ stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text }] }),
  [LUNA]: (text) => ({
    status: "completed",
    incomplete_details: null,
    output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text }] }],
  }),
  [GEMINI]: (text) => ({
    status: "completed",
    steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "text", text }] }],
  }),
};

test("yêu cầu đánh dấu phần bôi đen trong đoạn và bỏ ngữ cảnh trống", () => {
  const expected = "<title>T</title>\n<paragraph>fast, ⟦albeit⟧ costly</paragraph>";
  const selection = { text: "albeit", before: "fast, ", after: " costly", title: "T" };
  const bodies = [HAIKU, LUNA, GEMINI].map((id) => buildRequest(id, "k", selection).body);
  assert.equal(bodies[0].messages[0].content, expected);
  assert.equal(bodies[1].input, expected);
  assert.equal(bodies[2].input, expected);
  assert.deepEqual(bodies.map((body) => body.model), [HAIKU, LUNA, GEMINI]);
  assert.ok(bodies[0].output_config.format.schema.required.includes("partOfSpeech"));
});

test("key chỉ nằm trong header và chỉ gửi tới đúng hãng", () => {
  const hosts = { [HAIKU]: "api.anthropic.com", [LUNA]: "api.openai.com", [GEMINI]: "generativelanguage.googleapis.com" };
  for (const [id, host] of Object.entries(hosts)) {
    const { url, headers, body } = buildRequest(id, "secret", { text: "albeit" });
    assert.equal(new URL(url).host, host);
    assert.ok(Object.values(headers).some((value) => value.includes("secret")));
    assert.ok(!(url + JSON.stringify(body)).includes("secret"));
  }
});

test("đọc được kết quả của cả ba hãng, bỏ qua phần suy nghĩ", () => {
  for (const [id, reply] of Object.entries(replies)) {
    assert.deepEqual(readResponse(id, reply('{"meaning":"dù"}'), "term"), { kind: "term", meaning: "dù" });
    assert.throws(() => readResponse(id, reply("{hỏng"), "term"), /không đọc được/);
    assert.throws(() => readResponse(id, {}, "term"), /không đọc được/);
  }
});

test("báo lỗi khi bị từ chối hoặc bị cắt", () => {
  const refusal = { output: [{ type: "message", content: [{ type: "refusal", refusal: "no" }] }] };
  assert.throws(() => readResponse(HAIKU, { stop_reason: "refusal", content: [] }, "term"), /từ chối/);
  assert.throws(() => readResponse(LUNA, refusal, "term"), /từ chối/);
  assert.throws(() => readResponse(HAIKU, { stop_reason: "max_tokens", content: [] }, "term"), /quá dài/);
  assert.throws(() => readResponse(LUNA, { incomplete_details: { reason: "max_output_tokens" } }, "term"), /quá dài/);
  assert.throws(() => readResponse(GEMINI, { status: "incomplete" }, "term"), /quá dài/);
});

test("lỗi API nói rõ key hoặc model nào", () => {
  const error = (message) => ({ error: { message } });
  assert.match(errorText(LUNA, 401, error("Incorrect API key")), /OPENAI_API_KEY/);
  assert.match(errorText(GEMINI, 400, [error("API key not valid.")]), /GEMINI_API_KEY/);
  assert.match(errorText(HAIKU, 400, error("Your credit balance is too low")), /Haiku 5.5 đã hết tiền/);
  assert.match(errorText(LUNA, 429, error("You exceeded your current quota")), /hết hạn mức/);
  assert.match(errorText(GEMINI, 429, {}), /quá nhanh/);
});

test("tìm từ đã lưu theo cả từ, không phân biệt hoa thường và xuống dòng", () => {
  const find = (text, ...terms) => [...text.matchAll(termPattern(terms))].map((m) => m[0]);
  assert.deepEqual(find("Beam\nsearch, beam searches", "beam search"), ["Beam\nsearch", "beam searches"]);
  assert.deepEqual(find("research token", "search"), []);
  assert.deepEqual(find("self-attention layer", "attention", "self-attention"), ["self-attention"]);
  assert.deepEqual(find("C++ code", "C++"), ["C++"]);
  assert.equal(termPattern([]), null);
});

test("bôi đen từ đã lưu thì tìm thấy mục trong sổ", () => {
  const glossary = { "beam search": 1, loss: 2, "et al.": 3 };
  for (const text of ["Beam\n search", "beam searches", "(beam search),"]) assert.equal(findEntry(glossary, text), 1);
  assert.equal(findEntry(glossary, "losses"), 2);
  assert.equal(findEntry(glossary, "et al."), 3);
  assert.equal(findEntry(glossary, "we use beam search"), null);
  assert.equal(findEntry(glossary, "constructor"), null);
});

test("nhớ bản dịch, ghi cùng lúc không mất và bỏ bản cũ nhất khi đầy", async () => {
  const { MAX_ENTRIES, keyOf, find, remember, forget, count, clear } = require("../arxiv-extension/translations.js");
  let data = {};
  const wait = () => new Promise((done) => setImmediate(done));
  globalThis.chrome = {
    storage: {
      local: {
        get: async (defaults) => (await wait(), { ...defaults, ...structuredClone(data) }),
        set: async (items) => (await wait(), Object.assign(data, structuredClone(items))),
      },
    },
  };
  await Promise.all(Array.from({ length: MAX_ENTRIES + 1 }, (_, i) => remember(`k${i}`, { n: i }, {}, i)));
  assert.equal(await count(), MAX_ENTRIES);
  assert.equal(await find("k0"), null);
  assert.deepEqual(await find("k1"), { n: 1 });
  await Promise.all([forget(["k1", "k2"]), remember("new", { n: 0 }, {})]);
  assert.equal(await count(), MAX_ENTRIES - 1);
  await clear();
  assert.equal(await count(), 0);

  const body = (id, before) => buildRequest(id, "key", { text: "albeit", before }).body;
  assert.equal(await keyOf(body(HAIKU, "a")), await keyOf(body(HAIKU, "a")));
  assert.notEqual(await keyOf(body(HAIKU, "a")), await keyOf(body(HAIKU, "b")));
  assert.notEqual(await keyOf(body(HAIKU, "a")), await keyOf(body(LUNA, "a")));
  delete globalThis.chrome;
});

test("lịch sử gộp trùng, giữ nghĩa khác nhau, tìm không dấu và lọc", () => {
  const { history } = require("../arxiv-extension/translations.js");
  const term = (at, text, meaning, paper, model) => ({
    at, text, paper, model, url: `https://arxiv.org/html/${paper}`,
    result: { kind: "term", partOfSpeech: "danh từ", meaning, note: "" },
  });
  const data = {
    a: term(1, "attention", "cơ chế chú ý", "A", "Haiku"),
    b: term(2, "Attention", "Cơ chế chú ý", "B", "Luna"),
    c: term(3, "attention", "sự chú ý", "B", "Haiku"),
    d: { at: 4, text: "We do this.", paper: "A", url: "u", model: "Haiku", result: { kind: "passage", translation: "Điều này", phrases: [] } },
    old: { at: 5, result: { kind: "term", meaning: "x" } },
  };
  const all = history(data);
  assert.deepEqual(all.map((group) => group.text), ["We do this.", "attention"]);
  assert.deepEqual(all[1].keys, ["c", "b", "a"]);
  assert.deepEqual(all[1].variants.map((item) => item.models), [["Haiku"], ["Luna", "Haiku"]]);
  assert.deepEqual(all[1].papers.map((item) => item.title), ["B", "A"]);
  const texts = (filter) => history(data, filter).map((group) => group.text);
  assert.deepEqual(texts({ query: "CO CHE" }), ["attention"]);
  assert.deepEqual(texts({ query: "dieu" }), ["We do this."]);
  assert.deepEqual(texts({ kind: "passage" }), ["We do this."]);
  assert.deepEqual(texts({ paper: "B" }), ["attention"]);
  assert.deepEqual(history(data, { paper: "A", kind: "term" })[0].keys, ["a"]);
  assert.deepEqual(texts({ query: "không có" }), []);
});
