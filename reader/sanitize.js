(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ReaderSanitize = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function stripCssComments(value) {
    return String(value || "").replace(/\/\*[\s\S]*?\*\//g, "");
  }

  /* 依 CSS 規則還原逸出字元，避免用 \68 ttps: 之類手法繞過 scheme 判斷 */
  function cssUnescape(value) {
    return String(value || "")
      .replace(/\\\r?\n/g, "")
      .replace(/\\(?:([0-9a-fA-F]{1,6})\s?|([^\n\r\f0-9a-fA-F]))/g, function (m, hex, ch) {
        if (hex) {
          const code = parseInt(hex, 16);
          if (code > 0 && code <= 0x10FFFF) {
            try { return String.fromCodePoint(code); } catch (e) {}
          }
          return "\uFFFD";
        }
        return ch || "";
      });
  }

  const SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;
  const LOCAL_DATA_RE = /^(?:data|blob):/i;
  const DANGEROUS_DATA_RE = /^data:\s*(?:text\/html|application\/xhtml\+xml)/i;

  function isExternalUrl(value) {
    const v = String(value || "").trim();
    if (!v) return false;
    // 移除控制字元/空白後再判斷，避免 ht\\ntps: 之類拆字繞過
    const compact = v.replace(/[\u0000-\u001F\u007F\s]+/g, "");
    if (!compact || LOCAL_DATA_RE.test(compact)) return false;
    // 瀏覽器會把反斜線視為路徑分隔，\\\\host 等同 //host
    if (compact.replace(/\\/g, "/").startsWith("//")) return true;
    return SCHEME_RE.test(compact);
  }

  function normalizeCssUrl(value) {
    return cssUnescape(stripCssComments(value)).trim();
  }

  function isExternalCssUrl(value) {
    const v = normalizeCssUrl(value);
    if (!v || v.startsWith("#")) return false;
    const compact = v.replace(/[\u0000-\u001F\u007F\s]+/g, "");
    if (DANGEROUS_DATA_RE.test(compact)) return true;
    if (LOCAL_DATA_RE.test(compact)) return false;
    if (compact.replace(/\\/g, "/").startsWith("//")) return true;
    return SCHEME_RE.test(compact);
  }

  // 分開處理雙引號、單引號與無引號 url()，避免引號內含 ) 或另一種引號時漏匹配，並維持無災難回溯風險
  const CSS_URL_RE = /url\(\s*(?:(?:\/\*[\s\S]*?\*\/\s*)*(?:"((?:\\[\s\S]|[^"\\])*)"|'((?:\\[\s\S]|[^'\\])*)')(?:\s*\/\*[\s\S]*?\*\/)*|((?:\\[\s\S]|[^'"\\)])*?))\s*\)/gi;

  function cssUrlValue(match) {
    if (!match) return "";
    if (match[1] !== undefined) return match[1];
    if (match[2] !== undefined) return match[2];
    return match[3] || "";
  }

  function stripExternalCssUrls(css) {
    CSS_URL_RE.lastIndex = 0;
    return String(css || "").replace(CSS_URL_RE, function (full, dq, sq, uq) {
      const value = dq !== undefined ? dq : (sq !== undefined ? sq : (uq || ""));
      return isExternalCssUrl(value) ? "url()" : full;
    });
  }

  function sanitizeCss(css) {
    let out = String(css || "");
    // 反覆移除 </style，避免 </styl</stylee> 單次取代後又拼出合法關閉標籤
    while (/<\/\s*style/i.test(out)) {
      out = out.replace(/<\/\s*style/gi, "");
    }
    out = out
      .replace(/expression\s*\(/gi, "disabled(")
      .replace(/(^|[;{]\s*)behavior\s*:[^;}]*;?/gi, "$1")
      .replace(/(^|[;{]\s*)-moz-binding\s*:[^;}]*;?/gi, "$1")
      .replace(/@import\b[^;{}]*(?:;|(?=[{}])|$)/gi, "");
    return stripExternalCssUrls(out);
  }

  return { sanitizeCss, isExternalUrl, isExternalCssUrl, normalizeCssUrl, CSS_URL_RE, cssUrlValue };
});
