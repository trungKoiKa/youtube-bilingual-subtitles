const test = require("node:test");
const assert = require("node:assert/strict");
const { MODELS, parseEnv, kindOf, buildRequest, readResponse, errorText } = require("../arxiv-extension/models.js");
const { termPattern } = require("../arxiv-extension/glossary.js");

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
