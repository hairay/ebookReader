// reader/sanitize.js 的單元測試:node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const { sanitizeCss, isExternalUrl, isExternalCssUrl, CSS_URL_RE, cssUrlValue } = require("../reader/sanitize.js");

test("sanitizeCss 移除遠端、協議相對與危險 url", () => {
  const css = [
    "a{background:url(https://evil.example/x.png)}",
    'b{background:url("//evil.example/x.png")}',
    "c{background:url(javascript:alert(1))}",
    "d{src:url(data:text/html,<script>alert(1)</script>)}"
  ].join("");
  const out = sanitizeCss(css);
  assert.doesNotMatch(out, /evil\.example|javascript:|data:text\/html/i);
});

test("sanitizeCss 保留本地、data image、blob 與片段 url", () => {
  const css = [
    "a{background:url(images/a.png)}",
    "b{background:url('data:image/png;base64,AAAA')}",
    "c{background:url(blob:abc)}",
    "d{clip-path:url(#clip)}"
  ].join("");
  const out = sanitizeCss(css);
  assert.match(out, /images\/a\.png/);
  assert.match(out, /data:image\/png/);
  assert.match(out, /blob:abc/);
  assert.match(out, /#clip/);
});

test("sanitizeCss 移除沒有分號的 @import", () => {
  assert.equal(sanitizeCss('@import "https://evil.example/x.css"'), "");
  assert.equal(sanitizeCss("a{color:red}@import url(https://evil.example/x.css)"), "a{color:red}");
  assert.equal(sanitizeCss("@import url(https://evil.example/x.css);a{color:red}").trim(), "a{color:red}");
});

test("sanitizeCss 解碼 CSS escape 後仍能判定外部 URL", () => {
  const css = String.raw`a{background:url(\68 ttps://evil.example/x.png)}`;
  const out = sanitizeCss(css);
  assert.doesNotMatch(out, /evil\.example|https/i);
  assert.match(out, /url\(\)/);
});

test("sanitizeCss 移除 </style、expression 與 legacy binding", () => {
  const out = sanitizeCss("</style>a{width:expression(alert(1));behavior:url(x);-moz-binding:url(y)}");
  assert.doesNotMatch(out, /<\/style|expression\s*\(|behavior\s*:|-moz-binding/i);
});

test("sanitizeCss 不會誤刪 scroll-behavior", () => {
  assert.match(sanitizeCss("a{scroll-behavior:smooth}"), /scroll-behavior\s*:\s*smooth/);
});

test("isExternalUrl 僅將網路 scheme 與協議相對視為外部", () => {
  assert.equal(isExternalUrl("https://evil.example"), true);
  assert.equal(isExternalUrl("//evil.example/x"), true);
  assert.equal(isExternalUrl(String.raw`\\evil.example\x`), true);
  assert.equal(isExternalUrl("ht\ntps://evil.example/x"), true);
  assert.equal(isExternalUrl("mailto:a@b.c"), true);
  assert.equal(isExternalUrl("images/a.png"), false);
  assert.equal(isExternalUrl("data:image/png;base64,AAAA"), false);
  assert.equal(isExternalUrl("blob:abc"), false);
  assert.equal(isExternalUrl("#clip"), false);
});

test("isExternalCssUrl 能辨識 escape、註解與危險 data URL", () => {
  assert.equal(isExternalCssUrl("https://evil.example/x"), true);
  assert.equal(isExternalCssUrl(String.raw`\68 ttps://evil.example/x`), true);
  assert.equal(isExternalCssUrl("ht/**/tps://evil.example/x"), true);
  assert.equal(isExternalCssUrl("data:text/html,<script>"), true);
  assert.equal(isExternalCssUrl("data:image/png;base64,AAAA"), false);
  assert.equal(isExternalCssUrl("images/a.png"), false);
});

test("sanitizeCss 防止 </style 巢狀繞過", () => {
  const out = sanitizeCss("</styl</stylee><meta http-equiv='refresh'>");
  assert.doesNotMatch(out, /<\/\s*style/i);
});

test("sanitizeCss 能移除引號內含 ) 或另一種引號的危險 url", () => {
  const css = [
    'a{background:url("https://evil.example/a)b.png")}',
    `b{background:url("data:text/html,<svg onload='alert(1)'>")}`,
    `c{background:url('https://evil.example/a"b.png')}`,
    "d{background:URL(https://evil.example/upper.png)}"
  ].join("");
  const out = sanitizeCss(css);
  assert.doesNotMatch(out, /evil\.example|data:text\/html/i);
});

test("CSS_URL_RE 能匹配大寫 URL() 與含 ) 的引號 URL", () => {
  const matches = [...'a{background:URL(images/a.png);mask:url("images/b)c.svg")}'.matchAll(new RegExp(CSS_URL_RE.source, "gi"))];
  assert.deepEqual(matches.map(cssUrlValue), ["images/a.png", "images/b)c.svg"]);
});

test("sanitizeCss 移除規則尾端無分號的 behavior / -moz-binding 時不吃掉大括號", () => {
  const out = sanitizeCss("a{color:red;behavior:url(x)}b{color:blue;-moz-binding:url(y)}c{color:green}");
  assert.doesNotMatch(out, /behavior\s*:|-moz-binding/i);
  assert.match(out, /a\{color:red;\}b\{color:blue;\}c\{color:green\}/);
});

test("sanitizeCss 移除無分號且緊接規則的 @import", () => {
  const out = sanitizeCss('@import "https://evil.example/x.css" a{color:red}');
  assert.doesNotMatch(out, /@import|evil\.example/i);
  assert.match(out, /color:red/);
});
