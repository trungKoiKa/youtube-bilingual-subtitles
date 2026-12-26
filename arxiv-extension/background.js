// Giữ API key ở đây: trang web và content script không bao giờ nhận được key.
importScripts("models.js", "translations.js");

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

// Trả về { result, cached }. `fresh` buộc gọi lại model dù đã có bản dịch cũ.
async function callModel(modelId, selection, url, fresh) {
  const { name, keyName } = findModel(modelId);
  const key = (await readEnv())[keyName];
  if (!key) throw new Error(`Chưa có ${keyName} trong file .env.`);
  const request = buildRequest(modelId, key, selection);
  const cacheKey = await ReaderTranslations.keyOf(request.body);
  const known = fresh ? null : await ReaderTranslations.find(cacheKey);
  const source = { text: selection.text, paper: selection.title, url, model: name };
  // Không ghi nhớ được thì vẫn trả kết quả.
  const remember = (result) => ReaderTranslations.remember(cacheKey, result, source).catch(() => {});
  if (known) {
    await remember(known); // đưa lên đầu lịch sử
    return { result: known, cached: true };
  }

  let response;
  try {
    response = await fetch(request.url, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(60000),
    });
  } catch (error) {
    const slow = error.name === "TimeoutError";
    throw new Error(slow ? `${name} trả lời quá lâu, hãy thử lại.` : `Không kết nối được tới ${name}.`);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(errorText(modelId, response.status, data));
  const result = readResponse(modelId, data, kindOf(selection.text));
  await remember(result);
  return { result, cached: false };
}

// Dịch bằng model được yêu cầu, hoặc model đang chọn trong popup.
async function translate({ selection, model, fresh }, sender) {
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
    return { ...info, ...(await callModel(id, selection, sender.url.split("#")[0], fresh)) };
  } catch (error) {
    return { ...info, error: error.message }; // vẫn cho phép thử model khác
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const jobs = {
    translate,
    models: listModels,
    forget: async ({ keys }) => (await ReaderTranslations.forget(keys), {}),
    clear: async () => (await ReaderTranslations.clear(), {}),
  };
  const job = jobs[message.type];
  if (!job) return;
  job(message, sender).then(reply, (error) => reply({ error: error.message }));
  return true; // trả lời bất đồng bộ
});
