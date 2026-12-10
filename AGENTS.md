# AGENTS.md

## Project shape
- Despite the parent path (`android/`), this is not an Android project. It is a zero-build, browser-only EPUB audiobook reader with a small Node static server.
- No framework, bundler, dependencies, `node_modules`, or lockfile. Do not run `npm install` expecting packages.
- `reader/jszip.min.js` is vendored JSZip 3.10.1. Do not edit or regenerate it.
- UI, comments, README, and tests use Traditional Chinese (`zh-Hant`); keep new user-facing text consistent.

## Entrypoints
- `reader/index.html` — the entire app (HTML, CSS, and ~800 lines of inline JS). Most changes belong here.
- `reader/sanitize.js` — shared CSS/URL sanitization helpers exposed as `window.ReaderSanitize` in browsers and `module.exports` in Node tests.
- `index.html` (root) — GitHub Pages redirect to `reader/`. Keep it and all reader asset paths relative; deployment is static with no build step.
- `serve.js` — static server that only serves `reader/` and redirects `/` to `/reader/`. Exports `{ start, handler }`.
- `test/serve.test.js` — Node built-in tests importing `start` from `serve.js`; they bind real ports and use global `fetch`.
- `test/sanitize.test.js` — Node tests for `reader/sanitize.js` (CSS URLs, `@import`, escapes).

## Commands
- Start: `node serve.js` or `npm start` (default `http://127.0.0.1:8642` → `/reader/`).
- Custom port: `node serve.js 3000`. LAN bind: `$env:HOST="0.0.0.0"; node serve.js 8642`.
- Test: `npm test`. No lint, format, typecheck, build, or codegen commands exist.
- Single test: `node --test --test-name-pattern "<test name>" test/serve.test.js` (or `test/sanitize.test.js`).
- If PowerShell blocks `npm.ps1` (`ExecutionPolicy`), use `node --test` or `npm.cmd test`.

## Reader invariants to preserve
- EPUB HTML is sanitized (`sanitizeDoc`, `sanitizeCss`, `rewriteCssUrls`) and rendered in `<iframe sandbox="allow-same-origin">` with no `allow-scripts`. Never enable scripts in book content or inject raw EPUB HTML.
- Book content must never make external requests: remote `@import` / `url()`, protocol-relative URLs, `srcset`, and dangerous URIs (`javascript:`, `vbscript:`, `data:text/html`) are stripped. Preserve this when touching CSS/resource rewriting.
- `reader/index.html` has a meta CSP mirroring `serve.js`; keep both in sync and do not widen `img-src` to remote hosts.
- The chapter iframe `srcdoc` carries its own stricter CSP (`default-src 'none'`, only `blob:`/`data:` for images, fonts, media). It is intentionally stricter than the page CSP; do not loosen it to match.
- Async chapter loads are guarded by `chapterLoadSeq`; re-check it after every `await`. Concurrent book loads are blocked by `loadingBook`, and `bookLoadToken` cancels a load on close.
- Chapter resources (images, fonts) use blob URLs with a 50MB cache, evicted oldest-first and fully revoked on close. Chapter audio is kept out of that cache in `audioBlobUrl` and revoked by `resetAudio()`. Do not leak blob URLs across books. `<source>` elements inside `<audio>` are skipped by the media rewrite in `openChapter`; the whole `<audio>` becomes a play button and its file is loaded only by `loadAudioBlobURL`.
- Zip entries are size-checked twice: `entrySize` (the declared header size, used only for fast rejection) and the actual byte count while streaming (`readEntryChunks` pauses the stream and fails as soon as the limit is exceeded, so a forged header cannot bypass it). Read text entries through `readEntryText` and binary entries through `readBinaryParts`, never `f.async(...)` directly.
- `serve.js` behavior is security-tested (GET/HEAD only, traversal/hidden-file/symlink protection, Range 206/416, 304 handling, CSP/nosniff/referrer headers). Update tests with server changes.
