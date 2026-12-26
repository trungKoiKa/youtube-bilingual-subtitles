// Giữ API key ở đây: trang web và content script không bao giờ nhận được key.
importScripts("models.js");

const { MODELS, MAX_CHARS, findModel, parseEnv, kindOf, buildRequest, readResponse, errorText } = ReaderModels;

// Đọc lại mỗi lần, nên sửa .env xong là dùng được ngay.
async function readEnv() {
  try {
    const response = await fetch(chrome.runtime.getURL(".env"), { cache: "no-store" });
    return parseEnv(await response.text());
  } catch {
    return {}; // chưa có file .env
  }
}

// Các model kèm trạng thái có key hay chưa, và model đang được chọn.
async function listModels() {
  const env = await readEnv();
  const models = MODELS.map(({ id, name, keyName }) => ({ id, name, ready: Boolean(env[keyName]) }));
  const { model } = await chrome.storage.local.get("model");
  const ready = models.filter((item) => item.ready);
  return { models, selected: (ready.find((item) => item.id === model) ?? ready[0])?.id ?? null };
}

async function callModel(modelId, selection) {
  const { name, keyName } = findModel(modelId);
  const key = (await readEnv())[keyName];
  if (!key) throw new Error(`Chưa có ${keyName} trong file .env.`);
  const { url, headers, body } = buildRequest(modelId, key, selection);

  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60000),
    });
  } catch (error) {
    const slow = error.name === "TimeoutError";
    throw new Error(slow ? `${name} trả lời quá lâu, hãy thử lại.` : `Không kết nối được tới ${name}.`);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(errorText(modelId, response.status, data));
  return readResponse(modelId, data, kindOf(selection.text));
}

// Dịch bằng model được yêu cầu, hoặc model đang chọn trong popup.
async function translate({ selection, model }) {
  if (selection.text.length > MAX_CHARS) {
    throw new Error(`Phần bôi đen quá dài (tối đa ${MAX_CHARS} ký tự). Hãy chọn từng đoạn.`);
  }
  const { models, selected } = await listModels();
  const id = findModel(model)?.id ?? selected;
  if (!id) throw new Error("Chưa có API key. Tạo file .env từ .env.example rồi điền ít nhất một key.");

  const info = {
    model: { id, name: findModel(id).name },
    others: models.filter((item) => item.ready && item.id !== id),
  };
  try {
    return { ...info, result: await callModel(id, selection) };
  } catch (error) {
    return { ...info, error: error.message }; // vẫn cho phép thử model khác
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const jobs = { translate, models: listModels };
  const job = jobs[message.type];
  if (!job) return;
  job(message).then(reply, (error) => reply({ error: error.message }));
  return true; // trả lời bất đồng bộ
});
