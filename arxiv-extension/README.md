# arXiv Reader (English–Vietnamese)

<img src="icons/128.png" width="96" alt="">

A Chrome extension for reading arXiv papers in HTML. Select text and click **Dịch** to get a short Vietnamese explanation that fits the paper's context.

- **Word or phrase (up to 6 words):** part of speech, meaning in this sentence, and a one-sentence note only when it helps.
- **Sentence or paragraph:** a translation, plus up to 4 difficult phrases.
- **Glossary:** saved terms are underlined in every paper. Click one to see its meaning again without calling the API.
- **No paying twice:** selecting a saved term shows its glossary meaning, and the 500 most recent translations are remembered on your computer. You can still ask for a new translation.
- **History:** a page listing past translations, with duplicates merged, search, and filters by paper and type. Open it from the popup.
- **Three models:** pick one in the extension's popup, or retranslate the same text with another model to compare.

The extension's interface is in Vietnamese.

| Model | Key in `.env` | Get a key |
|---|---|---|
| Claude Haiku 5.5 | `ANTHROPIC_API_KEY` | [Claude Console](https://platform.claude.com/) |
| GPT-6 Luna | `OPENAI_API_KEY` | [OpenAI Platform](https://platform.openai.com/api-keys) |
| Gemini 3.8 Flash | `GEMINI_API_KEY` | [Google AI Studio](https://aistudio.google.com/api-keys) |

You only need one key. Models without a key cannot be selected.

## Installation

1. Download or clone this repository.
2. In the `arxiv-extension` folder, copy `.env.example` to `.env`.
3. Paste at least one API key from the table above into `.env`.
4. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select the `arxiv-extension` folder.
5. Open a paper at `https://arxiv.org/html/...`.

## Usage

1. Select a word, phrase, sentence or paragraph, then click **Dịch**.
2. To compare, click another model's name at the bottom of the result.
3. Click **Lưu vào sổ** to save a word or phrase to the glossary.
4. Click the extension's icon to choose the default model, see the glossary or open the history.

These do not call the API:

- Clicking an underlined term, or selecting a saved term again.
- Translating the same selection in the same place with the same model again.

A new sentence always calls the API, even if it contains saved terms.

## Your API keys

- `.env` is ignored by Git. Never commit it, and never share or package this folder while it contains `.env`.
- Web pages cannot read the keys, but anyone with access to this folder can. Use separate keys with low spending limits.
- Each key is sent only to its own provider.

## Privacy

When you click **Dịch**, the selected text, its paragraph, the section title, the paper title and the abstract are sent to the provider of the chosen model. Nothing is sent before you click. On the Gemini free tier, Google may use this content to improve its products.

The glossary and remembered translations stay in your browser. You can delete both from the popup.

## Limitations

- Only works on arXiv papers that have an HTML version, not on PDFs.
- Up to 3,000 characters per selection.
- The history keeps the 500 most recent translations. The glossary has no such limit.
- Translations can be wrong. Check important passages against the original.

## Project structure

| File | Purpose |
|---|---|
| `content.js` | Reads the selection and shows the result on the arXiv page |
| `background.js` | Reads `.env` and calls the chosen model |
| `models.js` | Model list, prompts, and each provider's request and response format |
| `glossary.js` | Saved terms |
| `translations.js` | Remembered translations and history merging |
| `history.*` | History page |
| `popup.*` | Model menu and glossary |

## Tests

Requires Node.js 20 or later. From the repository root:

```
node --test tests/arxiv.test.js
```
