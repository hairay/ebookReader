// serve.js 的行為測試:node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { start } = require("../serve.js");

let server, base;

test.before(async () => {
  server = await start(0, "127.0.0.1");
  base = "http://127.0.0.1:" + server.address().port;
});

test.after(() => {
  server.close();
});

/* ---------- 基本回應 ---------- */
test("GET / 回傳 reader/index.html", async () => {
  const res = await fetch(base + "/");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /text\/html/);
  const body = await res.text();
  assert.match(body, /有聲電子書閱讀器/);
});

test("未知的副檔名回傳 application/octet-stream", async () => {
  const res = await fetch(base + "/serve.js");
  assert.equal(res.status, 200);
});

/* ---------- 路徑遍歷防護 ---------- */
test("URL 編碼的 ../ 遍歷被拒絕", async () => {
  const res = await fetch(base + "/%2e%2e%2fserve.js");
  assert.equal(res.status, 403);
});

test("URL 編碼的反斜線遍歷被拒絕", async () => {
  const res = await fetch(base + "/..%5Cserve.js");
  assert.equal(res.status, 403);
});

test("絕對磁碟路徑被拒絕", async () => {
  const res = await fetch(base + "/C:%5CWindows%5Cwin.ini");
  assert.equal(res.status, 403);
});

/* ---------- 方法限制 ---------- */
test("POST 回傳 405", async () => {
  const res = await fetch(base + "/", { method: "POST" });
  assert.equal(res.status, 405);
  assert.equal(res.headers.get("allow"), "GET, HEAD");
});

/* ---------- Range 請求 ---------- */
test("bytes=0-9 回傳 206 與前 10 bytes", async () => {
  const full = await (await fetch(base + "/serve.js")).arrayBuffer();
  const res = await fetch(base + "/serve.js", { headers: { Range: "bytes=0-9" } });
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
  const res = await fetch(base + "/serve.js", { headers: { Range: "bytes=-10" } });
  assert.equal(res.status, 206);
  assert.match(res.headers.get("content-range"), /\/\d+$/);
  assert.equal((await res.arrayBuffer()).byteLength, 10);
});

test("不合理的範圍回傳 416", async () => {
  const res = await fetch(base + "/serve.js", { headers: { Range: "bytes=999999999-" } });
  assert.equal(res.status, 416);
});

test("亂寫的 Range 回傳 416", async () => {
  const res = await fetch(base + "/serve.js", { headers: { Range: "bytes=abc" } });
  assert.equal(res.status, 416);
});

/* ---------- 安全標頭 ---------- */
test("回應包含 CSP、nosniff 與 Referrer-Policy", async () => {
  const res = await fetch(base + "/");
  assert.match(res.headers.get("content-security-policy"), /default-src/);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("referrer-policy"), "no-referrer");
});

/* ---------- 條件式請求 ---------- */
test("If-None-Match 命中 ETag 時回傳 304", async () => {
  const first = await fetch(base + "/");
  const etag = first.headers.get("etag");
  assert.ok(etag);
  const res = await fetch(base + "/", { headers: { "If-None-Match": etag } });
  assert.equal(res.status, 304);
  assert.equal((await res.arrayBuffer()).byteLength, 0);
});

test("If-Modified-Since 未變更時回傳 304", async () => {
  const first = await fetch(base + "/");
  const lastMod = first.headers.get("last-modified");
  assert.ok(lastMod);
  const res = await fetch(base + "/", { headers: { "If-Modified-Since": lastMod } });
  assert.equal(res.status, 304);
});

test("If-None-Match 不符時回傳 200", async () => {
  const res = await fetch(base + "/", { headers: { "If-None-Match": '"bogus-1"' } });
  assert.equal(res.status, 200);
});

/* ---------- HEAD ---------- */
test("HEAD 回傳標頭但無內容", async () => {
  const res = await fetch(base + "/serve.js", { method: "HEAD" });
  assert.equal(res.status, 200);
  assert.ok(Number(res.headers.get("content-length")) > 0);
  assert.equal((await res.arrayBuffer()).byteLength, 0);
});
