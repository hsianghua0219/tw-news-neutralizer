import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const DOCS_DIR = path.resolve(__dirname, "docs");
const ZH_TW_FRONTEND_DIR = path.resolve(__dirname, "profiles/zh-tw/frontend");
const CONFIG_PATH = path.resolve(__dirname, "notification.config.json");
const HISTORY_PATH = path.resolve(__dirname, "notification.history.json");

// Detect if online preview / re-production
const isOnlinePreview = process.env.NODE_ENV === "production" || process.env.RUN_ENV === "cloud-run" || !process.env.PORT;

const MIME_MAP = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

function resolveFile(pathname) {
  let clean = decodeURIComponent(pathname.split("?")[0].split("#")[0]);
  if (clean === "/" || clean === "") clean = "/index.html";

  const safePath = path.normalize(clean).replace(/^(\.\.[\/\\])+/, "");

  const docPath = path.join(DOCS_DIR, safePath);
  if (docPath.startsWith(DOCS_DIR) && fs.existsSync(docPath) && fs.statSync(docPath).isFile()) {
    return docPath;
  }

  const twPath = path.join(ZH_TW_FRONTEND_DIR, safePath);
  if (twPath.startsWith(ZH_TW_FRONTEND_DIR) && fs.existsSync(twPath) && fs.statSync(twPath).isFile()) {
    return twPath;
  }

  const indexPath = path.join(DOCS_DIR, "index.html");
  if (fs.existsSync(indexPath)) {
    return indexPath;
  }

  return null;
}

function parseBody(req) {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(body));
      } catch {
        resolve({});
      }
    });
  });
}

function loadServerConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8"));
    }
  } catch {}
  const defaultCfg = {
    enabled: !isOnlinePreview,
    mode: "cold",
    capFrequency: "hourly",
    dailyCap: 4,
    windows: { morning: true, lunch: true, dinner: true, day_all: false, night: false },
    types: { topicOrEdition: true, emergency: true },
    emergencyOutsideWindow: true,
    isOnlinePreview,
    sentTodayCount: 0,
    dayKey: "",
    lastSentAt: ""
  };
  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(defaultCfg, null, 2), "utf-8");
  } catch {}
  return defaultCfg;
}

function saveServerConfig(cfg) {
  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), "utf-8");
  } catch {}
}

function loadHistory() {
  try {
    if (fs.existsSync(HISTORY_PATH)) {
      const list = JSON.parse(fs.readFileSync(HISTORY_PATH, "utf-8"));
      return Array.isArray(list) ? list : [];
    }
  } catch {}
  return [];
}

function saveHistory(history) {
  try {
    fs.writeFileSync(HISTORY_PATH, JSON.stringify(history.slice(-50), null, 2), "utf-8");
  } catch {}
}

function getTaipeiTime() {
  try {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    });
    const parts = Object.fromEntries(formatter.formatToParts(now).map(p => [p.type, p.value]));
    const hour = Number(parts.hour) % 24;
    const minute = Number(parts.minute) || 0;
    return {
      dayKey: `${parts.year}/${parts.month}/${parts.day}`,
      hour,
      minute,
      minutesOfDay: hour * 60 + minute
    };
  } catch {
    const d = new Date();
    const hour = d.getHours();
    const minute = d.getMinutes();
    return {
      dayKey: d.toISOString().slice(0, 10),
      hour,
      minute,
      minutesOfDay: hour * 60 + minute
    };
  }
}

// Server background worker for backend push (avoids browser tab freezing/closing)
setInterval(() => {
  const cfg = loadServerConfig();
  if (!cfg.enabled || cfg.isOnlinePreview) return;

  const timeInfo = getTaipeiTime();
  if (cfg.dayKey !== timeInfo.dayKey) {
    cfg.dayKey = timeInfo.dayKey;
    cfg.sentTodayCount = 0;
    saveServerConfig(cfg);
  }

  if (cfg.sentTodayCount >= (cfg.dailyCap || 4)) return;

  const minutesOfDay = timeInfo.minutesOfDay;
  const isNight = minutesOfDay >= 23 * 60 || minutesOfDay < 8 * 60;
  if (isNight && !cfg.windows?.night) return;

  let inWindow = false;
  if (cfg.windows?.day_all && minutesOfDay >= 8 * 60 && minutesOfDay < 23 * 60) {
    inWindow = true;
  } else {
    if (cfg.windows?.morning && minutesOfDay >= 8 * 60 && minutesOfDay < 8 * 60 + 30) inWindow = true;
    if (cfg.windows?.lunch && minutesOfDay >= 12 * 60 && minutesOfDay <= 13 * 60 + 30) inWindow = true;
    if (cfg.windows?.dinner && minutesOfDay >= 18 * 60 && minutesOfDay <= 19 * 60 + 30) inWindow = true;
    if (cfg.windows?.night && isNight) inWindow = true;
  }

  if (!inWindow && !cfg.emergencyOutsideWindow) return;

  const lastSentMs = cfg.lastSentAt ? Date.parse(cfg.lastSentAt) : 0;
  const nowMs = Date.now();
  const minInterval = cfg.capFrequency === "half_hourly" ? 25 * 60 * 1000 : 50 * 60 * 1000;
  if (lastSentMs && nowMs - lastSentMs < minInterval) return;

  let pushCandidate = null;
  try {
    const topicsPath = path.join(DOCS_DIR, "topics.json");
    if (fs.existsSync(topicsPath)) {
      const topicsData = JSON.parse(fs.readFileSync(topicsPath, "utf-8"));
      const topics = Array.isArray(topicsData) ? topicsData : topicsData.topics || [];
      if (topics.length > 0) {
        const top = topics[0];
        const title = String(top.issue_title || top.title || "").trim();
        const summary = String(top.summary || top.context || "").trim();
        if (title) {
          pushCandidate = {
            title,
            body: summary.length > 72 ? summary.slice(0, 72) + "…" : (summary || "點擊查看詳細議題內容。"),
            kind: "topic",
            time: new Date().toISOString()
          };
        }
      }
    }
  } catch {}

  if (pushCandidate) {
    cfg.sentTodayCount += 1;
    cfg.lastSentAt = new Date().toISOString();
    saveServerConfig(cfg);

    const history = loadHistory();
    history.push(pushCandidate);
    saveHistory(history);
    console.log(`[toner-server-push] Local server pushed notification: "${pushCandidate.title}"`);
  }
}, 3 * 60 * 1000);

const server = http.createServer((req, res) => {
  const urlPath = req.url || "/";

  // API Routes
  if (urlPath.startsWith("/api/notifications/config")) {
    if (req.method === "POST") {
      parseBody(req).then((data) => {
        const current = loadServerConfig();
        const updated = { ...current, ...data };
        saveServerConfig(updated);
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify({ ok: true, config: updated }));
      });
      return;
    } else {
      const cfg = loadServerConfig();
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify(cfg));
      return;
    }
  }

  if (urlPath.startsWith("/api/notifications/history")) {
    const history = loadHistory();
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(history));
    return;
  }

  const filePath = resolveFile(urlPath);
  if (!filePath) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end("404 Not Found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_MAP[ext] || "application/octet-stream";

  res.statusCode = 200;
  res.setHeader("Content-Type", contentType);

  const baseName = path.basename(filePath);
  const hasVersionQuery = /[?&]v=[^&]+/.test(urlPath);
  if (
    baseName === "sw.js" ||
    baseName === "publishers.json" ||
    ext === ".html" ||
    ext === ".webmanifest"
  ) {
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  } else if ((ext === ".css" || ext === ".js") && hasVersionQuery) {
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  } else if (ext === ".css" || ext === ".js") {
    res.setHeader("Cache-Control", "no-cache, must-revalidate");
  } else {
    res.setHeader("Cache-Control", "public, max-age=3600");
  }

  const stream = fs.createReadStream(filePath);
  stream.pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`[toner-server] Server listening at http://${HOST}:${PORT} (docs: ${DOCS_DIR})`);
  console.log(`[toner-server] Local backend push worker: ${isOnlinePreview ? "DEFAULT OFF (Online Preview)" : "ACTIVE (Local Server)"}`);
});
