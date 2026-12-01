// 簡易靜態檔案伺服器(測試/部署用):node serve.js [port]
const http = require("http");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname);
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

function sendError(res, code, msg) {
  res.writeHead(code, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(msg);
}

http.createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    return sendError(res, 405, "Method Not Allowed");
  }

  let urlPath;
  try {
    urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  } catch (e) {
    return sendError(res, 400, "Bad Request");
  }

  if (urlPath === "/") urlPath = "/reader/index.html";
  const safePath = urlPath.replace(/^([\\/])+/, "");
  const file = path.resolve(root, safePath);
  const rel = path.relative(root, file);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    return sendError(res, 403, "Forbidden");
  }

  fs.stat(file, (err, stats) => {
    if (err || !stats.isFile()) {
      return sendError(res, err ? 404 : 403, err ? "Not found" : "Forbidden");
    }

    const mime = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
    const total = stats.size;
    const baseHeaders = {
      "Content-Type": mime,
      "Accept-Ranges": "bytes",
      "X-Content-Type-Options": "nosniff"
    };

    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!m || (!m[1] && !m[2])) {
        res.writeHead(416, { "Content-Range": `bytes */${total}` });
        return res.end();
      }
      const start = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(total - 1, Number(m[2])) : total - 1;
      if (start >= total || start > end || !Number.isFinite(start) || !Number.isFinite(end)) {
        res.writeHead(416, { "Content-Range": `bytes */${total}` });
        return res.end();
      }
      res.writeHead(206, {
        ...baseHeaders,
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Content-Length": end - start + 1
      });
      if (req.method === "HEAD") return res.end();
      const stream = fs.createReadStream(file, { start, end });
      stream.on("error", () => res.destroy());
      return stream.pipe(res);
    }

    res.writeHead(200, { ...baseHeaders, "Content-Length": total });
    if (req.method === "HEAD") return res.end();
    const stream = fs.createReadStream(file);
    stream.on("error", () => res.destroy());
    stream.pipe(res);
  });
}).listen(port, host, () => console.log("Serving " + root + " at http://" + host + ":" + port));
