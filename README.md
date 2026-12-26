# YouTube Bilingual Subtitles (English–Vietnamese)

A Chrome extension that shows English and Vietnamese subtitles together on YouTube videos. Free, with no API key required.

- Uses human-made Vietnamese subtitles when a video has them, and YouTube's automatic translation otherwise.
- Joins fragments of machine-translated subtitles into sentences, so both languages appear and disappear together.
- Lets you show or hide each language and change the text size.

The extension's interface is in Vietnamese.

> **Also in this repository:** [arXiv Reader](arxiv-extension/README.md), a separate extension that translates and explains selected text in arXiv HTML papers. It needs your own API key for Claude, OpenAI or Gemini.

## Installation

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the `extension` folder.
4. Reload YouTube and open a video that has English subtitles.

## Limitations

- Only works on videos with English subtitles, either human-made or auto-generated.
- Shorts and videos embedded on other sites are not supported. Livestreams are untested.
- YouTube has no official API for this, so the extension may break when the site changes.

## Project structure

| File | Purpose |
|---|---|
| `extension/page.js` | Runs inside the YouTube page and loads the subtitles |
| `extension/captions.js` | Parses subtitles and joins them into sentences |
| `extension/content.js` | Draws the subtitles and keeps them in sync with the video |
| `extension/popup.*` | Settings popup |
| `arxiv-extension/` | arXiv Reader, with its own [README](arxiv-extension/README.md) |

## Tests

Requires Node.js 18 or later:

```
node --test tests/captions.test.js
```
