// serve.js 的行為測試:node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { start } = require("../serve.js");

let server, base;
const unknownPath = path.join(__dirname, "..", "reader", "__test_unknown__.bin");

test.before(async () => {
  fs.writeFileSync(unknownPath, "unknown");
  server = await start(0, "127.0.0.1");
  base = "http://127.0.0.1:" + server.address().port;
});

test.after(() => {
  server.close();
  fs.rmSync(unknownPath, { force: true });
});

/* ---------- 基本回應 ---------- */
test("GET / 導向 /reader/", async () => {
  const res = await fetch(base + "/", { redirect: "manual" });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/reader/");
});

test("GET /reader 導向 /reader/", async () => {
  const res = await fetch(base + "/reader", { redirect: "manual" });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/reader/");
});

test("GET / 導向時保留查詢字串", async () => {
  const res = await fetch(base + "/?src=book.epub", { redirect: "manual" });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/reader/?src=book.epub");
});

test("GET /reader/ 回傳 reader/index.html", async () => {
  const res = await fetch(base + "/reader/");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /text\/html/);
  const body = await res.text();
  assert.match(body, /有聲電子書閱讀器/);
});

test("未知的副檔名回傳 application/octet-stream", async () => {
  const res = await fetch(base + "/reader/__test_unknown__.bin");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/octet-stream");
});

test("reader 需要的靜態資源可取得", async () => {
  for (const p of ["/reader/sanitize.js", "/reader/jszip.min.js"]) {
    const res = await fetch(base + p);
    assert.equal(res.status, 200, p);
    assert.match(res.headers.get("content-type"), /javascript/);
  }
});

test("格式錯誤的 URL 編碼回傳 400", async () => {
  const res = await fetch(base + "/reader/%E0%A4%A");
  assert.equal(res.status, 400);
});

test("只服務 reader/ 目錄，不外洩 repo 其他檔案", async () => {
  assert.equal((await fetch(base + "/serve.js")).status, 404);
  assert.equal((await fetch(base + "/.git/HEAD")).status, 404);
  assert.equal((await fetch(base + "/reader/.hidden")).status, 404);
});

/* ---------- 路徑遍歷防護 ---------- */
test("URL 編碼的 ../ 遍歷被拒絕", async () => {
  const res = await fetch(base + "/reader/%2e%2e%2fserve.js");
  assert.equal(res.status, 403);
});

test("URL 編碼的反斜線遍歷被拒絕", async () => {
  const res = await fetch(base + "/reader/..%5Cserve.js");
  assert.equal(res.status, 403);
});

test("絕對磁碟路徑被拒絕", async () => {
  const res = await fetch(base + "/reader/C:%5CWindows%5Cwin.ini");
  assert.equal(res.status, process.platform === "win32" ? 403 : 404);
});

/* ---------- 方法限制 ---------- */
test("POST 回傳 405", async () => {
  const res = await fetch(base + "/reader/", { method: "POST" });
  assert.equal(res.status, 405);
  assert.equal(res.headers.get("allow"), "GET, HEAD");
});

/* ---------- Range 請求 ---------- */
test("bytes=0-9 回傳 206 與前 10 bytes", async () => {
  const full = await (await fetch(base + "/reader/jszip.min.js")).arrayBuffer();
  const res = await fetch(base + "/reader/jszip.min.js", { headers: { Range: "bytes=0-9" } });
  assert.equal(res.status, 206);
  assert.equal(res.headers.get("content-length"), "10");
  assert.match(res.headers.get("content-range"), /^bytes 0-9\//);
  const buf = await res.arrayBuffer();
  assert.equal(buf.byteLength, 10);
  assert.deepEqual(
    Buffer.from(buf).toString("latin1"),
    Buffer.from(full.slice(0, 10)).toString("latin1")
  );
});

test("後綴範圍 bytes=-10 回傳最後 10 bytes", async () => {
  const res = await fetch(base + "/reader/jszip.min.js", { headers: { Range: "bytes=-10" } });
  assert.equal(res.status, 206);
  assert.match(res.headers.get("content-range"), /\/\d+$/);
  assert.equal((await res.arrayBuffer()).byteLength, 10);
});

test("不合理的範圍回傳 416", async () => {
  const res = await fetch(base + "/reader/jszip.min.js", { headers: { Range: "bytes=999999999-" } });
  assert.equal(res.status, 416);
});

test("亂寫的 Range 回傳 416", async () => {
  const res = await fetch(base + "/reader/jszip.min.js", { headers: { Range: "bytes=abc" } });
  assert.equal(res.status, 416);
});

/* ---------- 安全標頭 ---------- */
test("回應包含 CSP、nosniff 與 Referrer-Policy", async () => {
  const res = await fetch(base + "/reader/");
  const csp = res.headers.get("content-security-policy");
  assert.match(csp, /default-src/);
  assert.match(csp, /base-uri 'none'/);
  assert.match(csp, /form-action 'none'/);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("referrer-policy"), "no-referrer");
});

test("錯誤回應也包含安全標頭", async () => {
  const res = await fetch(base + "/serve.js");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("referrer-policy"), "no-referrer");
  assert.match(res.headers.get("content-security-policy"), /default-src/);
});

/* ---------- 條件式請求 ---------- */
test("If-None-Match 命中 ETag 時回傳 304", async () => {
  const first = await fetch(base + "/reader/");
  const etag = first.headers.get("etag");
  assert.ok(etag);
  const res = await fetch(base + "/reader/", { headers: { "If-None-Match": etag } });
  assert.equal(res.status, 304);
  assert.equal((await res.arrayBuffer()).byteLength, 0);
});

test("If-Modified-Since 未變更時回傳 304", async () => {
  const first = await fetch(base + "/reader/");
  const lastMod = first.headers.get("last-modified");
  assert.ok(lastMod);
  const res = await fetch(base + "/reader/", { headers: { "If-Modified-Since": lastMod } });
  assert.equal(res.status, 304);
});

test("If-None-Match 不符時回傳 200", async () => {
  const res = await fetch(base + "/reader/", { headers: { "If-None-Match": '"bogus-1"' } });
  assert.equal(res.status, 200);
});

test("Range 與命中 ETag 的 If-None-Match 同時出現時回傳 304", async () => {
  const first = await fetch(base + "/reader/");
  const etag = first.headers.get("etag");
  const res = await fetch(base + "/reader/", {
    headers: { Range: "bytes=0-9", "If-None-Match": etag }
  });
  assert.equal(res.status, 304);
});

/* ---------- HEAD ---------- */
test("HEAD 回傳標頭但無內容", async () => {
  const res = await fetch(base + "/reader/jszip.min.js", { method: "HEAD" });
  assert.equal(res.status, 200);
  assert.ok(Number(res.headers.get("content-length")) > 0);
  assert.equal((await res.arrayBuffer()).byteLength, 0);
});

/* ---------- 錯誤輸入 ---------- */
test("null 字元回傳 400 且伺服器仍存活", async () => {
  for (const p of ["/%00", "/reader/%00", "/reader/x%00.js"]) {
    assert.equal((await fetch(base + p)).status, 400, p);
  }
  assert.equal((await fetch(base + "/reader/")).status, 200);
});
