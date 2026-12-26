# arXiv Reader (English–Vietnamese)

A Chrome extension for reading arXiv papers in HTML. Select text and click **Dịch** to get a short Vietnamese explanation that fits the paper's context.

- **Word or phrase (up to 6 words):** part of speech, meaning in this sentence, and a one-sentence note only when it helps.
- **Sentence or paragraph:** a translation, plus up to 4 difficult phrases.
- **Glossary:** saved terms are underlined in every paper. Click one to see its meaning again without calling the API.
- **Three models:** pick one in the extension's popup, or retranslate the same text with another model to compare.

The extension's interface is in Vietnamese.

| Model | Key in `.env` | Get a key |
|---|---|---|
| Claude Haiku 5.5 | `ANTHROPIC_API_KEY` | [Claude Console](https://platform.claude.com/) |
| GPT-6 Luna | `OPENAI_API_KEY` | [OpenAI Platform](https://platform.openai.com/api-keys) |
| Gemini 3.8 Flash | `GEMINI_API_KEY` | [Google AI Studio](https://aistudio.google.com/api-keys) |

You only need one key. Models without a key cannot be selected.

## Installation

1. Copy `.env.example` to `.env` in this folder.
2. Paste at least one API key from the table above into `.env`.
3. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select the `arxiv-extension` folder.
4. Open a paper at `https://arxiv.org/html/...`.

## Your API keys

- `.env` is ignored by Git. Never commit it, and never share or package this folder while it contains `.env`.
- Web pages cannot read the keys, but anyone with access to this folder can. Use separate keys with low spending limits.
- Each key is sent only to its own provider.

## Privacy

When you click **Dịch**, the selected text, its paragraph, the section title, the paper title and the abstract are sent to the provider of the chosen model. Nothing is sent before you click. On the Gemini free tier, Google may use this content to improve its products.

The glossary stays in your browser.

## Limitations

- Only works on arXiv papers that have an HTML version, not on PDFs.
- Up to 3,000 characters per selection.

## Tests

Requires Node.js 18 or later. From the repository root:

```
node --test tests/arxiv.test.js
```
