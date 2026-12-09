// 簡易靜態檔案伺服器(測試/部署用):node serve.js [port]
const http = require("http");
const fs = require("fs");
const path = require("path");

/* 只公開 reader/ 目錄，避免把 .git、serve.js、測試檔等一起外洩 */
const root = path.resolve(__dirname, "reader");
const rootReal = fs.realpathSync(root);
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.argv[2] || 8642);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".xhtml": "application/xhtml+xml; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".epub": "application/epub+zip",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2"
};

// 縱深防禦:即使 reader 消毒被繞過,也限制頁面可載入的資源來源
const CSP = [
  "default-src 'self' blob:",
  "img-src 'self' blob: data:",
  "style-src 'self' 'unsafe-inline' blob:",
  "script-src 'self' 'unsafe-inline'",
  "font-src 'self' blob:",
  "media-src 'self' blob:",
  "connect-src 'self' blob: https: http:",
  "frame-src 'self' blob: about:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'"
].join("; ");

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": CSP,
  "Cache-Control": "no-cache"
};

function sendError(res, code, msg, extra) {
  res.writeHead(code, {
    ...SECURITY_HEADERS,
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    ...(extra || {})
  });
  res.end(msg);
}

function redirect(res, location) {
  res.writeHead(302, { ...SECURITY_HEADERS, Location: location });
  res.end();
}

function reqQuery(url) {
  const i = String(url || "").indexOf("?");
  return i >= 0 ? String(url).slice(i) : "";
}

/* 把 stream pipe 給 response,任一端出錯時同時銷毀另一端,避免客戶端中斷連線時殘留 */
function pipeFile(res, file, opts) {
  const stream = fs.createReadStream(file, opts);
  stream.on("error", () => res.destroy());
  res.on("error", () => stream.destroy());
  stream.pipe(res);
}

function handler(req, res) {
  try {
    handle(req, res);
  } catch (e) {
    console.error("請求處理錯誤：" + ((e && e.stack) || e));
    if (!res.headersSent) sendError(res, 500, "Internal Server Error");
    else res.destroy();
  }
}

function handle(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return sendError(res, 405, "Method Not Allowed", { Allow: "GET, HEAD" });
  }

  let urlPath;
  try {
    urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  } catch (e) {
    return sendError(res, 400, "Bad Request");
  }
  // null 字元會讓 fs API 同步丟出例外,直接拒絕
  if (urlPath.includes("\0")) return sendError(res, 400, "Bad Request");

  if (urlPath === "/" || urlPath === "") return redirect(res, "/reader/" + reqQuery(req.url));
  if (urlPath === "/reader") return redirect(res, "/reader/" + reqQuery(req.url));

  const safePath = urlPath.replace(/^([\\/])+/, "");
  if (!safePath.startsWith("reader/")) return sendError(res, 404, "Not found");

  let rel = safePath.slice("reader/".length).replace(/^([\\/])+/, "");
  if (!rel) rel = "index.html";

  const file = path.resolve(root, rel);
  const relToRoot = path.relative(root, file);
  if (relToRoot === ".." || relToRoot.startsWith(".." + path.sep) || path.isAbsolute(relToRoot)) {
    return sendError(res, 403, "Forbidden");
  }
  // 封鎖隱藏檔/目錄(含 .git)與 . / .. 路徑段
  if (rel.split(/[\\/]+/).some(seg => seg.startsWith("."))) {
    return sendError(res, 404, "Not found");
  }

  // 解析 symlink 後再確認仍位於 reader/ 內，避免以連結逃逸
  fs.realpath(file, (realErr, realFile) => {
    if (realErr) return sendError(res, 404, "Not found");
    const relReal = path.relative(rootReal, realFile);
    if (relReal === ".." || relReal.startsWith(".." + path.sep) || path.isAbsolute(relReal)) {
      return sendError(res, 403, "Forbidden");
    }

    fs.stat(realFile, (err, stats) => {
      if (err || !stats.isFile()) {
        return sendError(res, err ? 404 : 403, err ? "Not found" : "Forbidden");
      }

      const mime = TYPES[path.extname(realFile).toLowerCase()] || "application/octet-stream";
      const total = stats.size;
      const etag = '"' + total + "-" + Math.floor(stats.mtimeMs) + '"';
      const baseHeaders = {
        ...SECURITY_HEADERS,
        "Content-Type": mime,
        "Accept-Ranges": "bytes",
        "Last-Modified": stats.mtime.toUTCString(),
        ETag: etag
      };

      // 先處理條件式請求;若未命中再決定完整回應或 Range
      const inm = req.headers["if-none-match"];
      if (inm && inm.split(",").map(s => s.trim()).includes(etag)) {
        res.writeHead(304, baseHeaders);
        return res.end();
      }
      const ims = req.headers["if-modified-since"];
      if (!inm && ims) {
        const t = Date.parse(ims);
        if (Number.isFinite(t) && Math.floor(stats.mtimeMs / 1000) <= Math.floor(t / 1000)) {
          res.writeHead(304, baseHeaders);
          return res.end();
        }
      }

      const range = req.headers.range;
      if (!range) {
        res.writeHead(200, { ...baseHeaders, "Content-Length": total });
        if (req.method === "HEAD") return res.end();
        return pipeFile(res, realFile);
      }

      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!m || (!m[1] && !m[2])) {
        res.writeHead(416, { ...SECURITY_HEADERS, "Content-Range": `bytes */${total}` });
        return res.end();
      }
      const start = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(total - 1, Number(m[2])) : total - 1;
      if (start >= total || start > end || !Number.isFinite(start) || !Number.isFinite(end)) {
        res.writeHead(416, { ...SECURITY_HEADERS, "Content-Range": `bytes */${total}` });
        return res.end();
      }
      res.writeHead(206, {
        ...baseHeaders,
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Content-Length": end - start + 1
      });
      if (req.method === "HEAD") return res.end();
      return pipeFile(res, realFile, { start, end });
    });
  });
}

const server = http.createServer(handler);

/* 啟動伺服器;回傳 Promise 以便測試用 port 0(隨機連接埠)啟動 */
function start(listenPort, listenHost) {
  return new Promise((resolve, reject) => {
    const onError = err => {
      server.off("listening", onListening);
      reject(err);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve(server);
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(listenPort, listenHost);
  });
}

/* 執行階段的伺服器錯誤(如 ECONNRESET 以外的意外),記錄而不讓 process 直接中斷 */
server.on("error", err => {
  console.error("伺服器錯誤：" + ((err && err.stack) || err));
});

if (require.main === module) {
  start(port, host)
    .then(s => console.log("Serving " + root + " at http://" + host + ":" + s.address().port))
    .catch(err => {
      console.error(
        "無法啟動伺服器：" +
          (err && err.code === "EADDRINUSE"
            ? "連接埠 " + port + " 已被占用"
            : ((err && err.stack) || err))
      );
      process.exit(1);
    });
}

module.exports = { start, handler };
