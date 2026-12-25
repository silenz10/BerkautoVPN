// BerkVPN: сборщик подписки.
<<<<<<< HEAD
// Результат (обычный режим):
//   auto.json       — подписка: АВТО + RAW-конфиги + одиночные серверы
//   auto.txt        — только одиночные серверы в виде vless:// ссылок
//   raw-links.*     — список ссылок на готовые конфиги авторов
//
// Локальный режим (BUILD_MODE=local):
//   auto-local.json / auto-local.txt — те же данные, но с проверкой с твоего Mac

const fs = require('fs');
const https = require('https');
const http = require('http');
const net = require('net');
const tls = require('tls');

// === ЛОКАЛЬНЫЙ РЕЖИМ ===
const IS_LOCAL = process.env.BUILD_MODE === "local";
const OUT_TXT = IS_LOCAL ? "auto-local.txt" : "auto.txt";
const OUT_JSON = IS_LOCAL ? "auto-local.json" : "auto.json";

// ============================================================
// ПОДПИСКИ
=======
// Результат:
//   auto.json       — подписка: АВТО + RAW-конфиги + одиночные серверы
//   auto.txt        — только одиночные серверы в виде vless:// ссылок
//   raw-links.*     — список ссылок на готовые конфиги авторов

const fs = require('fs');          // запись файлов
const https = require('https');    // скачивание по https
const http = require('http');      // скачивание по http
const net = require('net');        // TCP-пинг
const tls = require('tls');        // TLS-проверка

// ============================================================
// ПОДПИСКИ: отсюда берутся серверы для АВТО и одиночных
//   limit            — сколько серверов максимум взять
//   minPing/maxPing  — границы порога пинга (мс)
>>>>>>> b219603d376656fbc5c7dd4cc7a3f9c92cfa08a0
// ============================================================
const SUBS = [
  {
    url: "https://pozor.bond/sub/unlisted-vpn-free",
    name: "Pozor Unlisted",
    limit: 20,
    minPing: 500,
    maxPing: 1500,
  },
  {
    url: "https://pozor.bond/sub/8ka8lwpfuf8r",
    name: "Pozor 8ka8lwpfuf8r",
    limit: 30,
    minPing: 500,
    maxPing: 1500,
  },
  {
    url: "https://pozor.bond/sub/9jbdqalc2ut9",
    name: "Pozor 9jbdqalc2ut9",
    limit: 30,
    minPing: 500,
    maxPing: 1500,
  },
  {
    url: "https://sub.vlessfo.ru/vlessforu/working_configs.txt",
    name: "VlessForu",
    limit: 25,
    minPing: 500,
    maxPing: 1500,
  },
  {
    url: "https://raw.githubusercontent.com/splatedk-web/vless-splate-configs-country/refs/heads/main/subscriptions/only_vless.txt",
    name: "Splate Only VLESS",
    limit: 40,
    minPing: 600,
    maxPing: 1800,
  },
  {
    url: "https://raw.githubusercontent.com/splatedk-web/vless-splate-configs-country/refs/heads/main/subscriptions/vless.txt",
    name: "Splate VLESS (full)",
    limit: 40,
    minPing: 600,
    maxPing: 1800,
  },
  {
    url: "https://raw.githack.com/luxxuria/harvester/main/ping_tested.txt",
    name: "Harvester ping_tested",
    limit: 30,
    minPing: 400,
    maxPing: 1200,
  },
  {
    url: "https://raw.githubusercontent.com/igareck/vpn-configs-for-russia/refs/heads/main/Vless-Reality-White-Lists-Rus-Mobile.txt",
    name: "Igarack VLESS Reality White Mobile",
    limit: 30,
    minPing: 500,
    maxPing: 1500,
  },
<<<<<<< HEAD
];

// ============================================================
// ГОТОВЫЕ КОНФИГИ АВТОРОВ
// ============================================================
const RAW_LINKS = [
  {
    name: "VLESS",
    url: "https://raw.githubusercontent.com/novavpnfree/Nova-vpn/refs/heads/main/%F0%9F%8E%84NOVA%20VPN%20BS%20AUTO%F0%9F%8E%84",
  },
  {
    name: "Dazzle hysteria",
    url: "https://raw.githack.com/igareck/vpn-configs-for-russia/main/Export/Happ/RU_DIRECT/BLACK_SS%2BAll_RUS_Happ_rudirect.json",
  },
  {
    name: "VLESS WI-FI",
    url: "https://raw.githack.com/igareck/vpn-configs-for-russia/main/Export/Happ/RU_DIRECT/BLACK_VLESS_RUS_Happ_rudirect.json",
  },
  {
    name: "VLESS Mobile",
    url: "https://raw.githack.com/igareck/vpn-configs-for-russia/main/Export/Happ/RU_DIRECT/BLACK_VLESS_RUS_mobile_Happ_rudirect.json",
  },
  {
    name: "VLESS WHITE",
    url: "https://bitbucket.org/igareck/vpn-configs-for-russia/raw/main/Export/Happ/GLOBAL/WHITE-CIDR-RU-all-Happ-global.json",
  },
];

const SERVER_NAME = "🦅BerkVPN🦅";
const RAW_NAME = "🎄BerkVPN-RAW🎄";
const AUTO_PREFIX = "АВТО";

// === АДАПТИВНЫЕ НАСТРОЙКИ ===
const TOTAL_CAP = 250;
const MIN_PING_FLOOR = 600;
const MAX_PING_CEIL = 2000;
const PING_MULTIPLIER = 2.2;
const CONCURRENCY = 80;
const TLS_TIMEOUT = 5000;

// === АВТОПОИСК ПО GITHUB ===
const GITHUB_QUERIES = [
  "vless free configs",
  "vless reality subscription",
  "free vpn vless configs",
];
const KNOWN_FILES = [
  "sub.txt", "subs.txt", "vless.txt", "configs.txt", "working_configs.txt",
  "final.txt", "all.txt", "keys.txt", "proxy.txt", "list.txt"
];
const MAX_DISCOVERED_REPOS = 3;

function ghGet(url) {
  return new Promise((resolve, reject) => {
    const headers = {
      "User-Agent": "BerkVPN-Builder",
      "Accept": "application/vnd.github+json"
    };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    https.get(url, { headers }, (res) => {
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
        catch (e) { reject(e); }
      });
    }).on("error", reject);
  });
}

async function discoverSubs() {
  const urls = new Set();
  for (const q of GITHUB_QUERIES) {
    try {
      console.log("GitHub search:", q);
      const data = await ghGet(
        `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=updated&per_page=5`
      );
      const items = (data.items || []).slice(0, MAX_DISCOVERED_REPOS);
      console.log("  найдено репо:", items.length);
      for (const repo of items) {
        const branch = repo.default_branch || "main";
        for (const f of KNOWN_FILES) {
          urls.add(`https://raw.githubusercontent.com/${repo.full_name}/${branch}/${f}`);
        }
      }
    } catch (e) {
      console.log("GitHub search failed for", q, e.message);
    }
  }
  console.log("Автонайдено URL:", urls.size);
  return [...urls];
}

function limitFor(size) {
  if (size <= 10) return Math.max(1, Math.floor(size * 0.7));
  if (size <= 30) return Math.max(3, Math.floor(size * 0.5));
  if (size <= 100) return Math.max(6, Math.floor(size * 0.3));
  if (size <= 300) return Math.max(15, Math.floor(size * 0.2));
  if (size <= 800) return Math.min(120, Math.floor(size * 0.15));
  return Math.min(150, Math.floor(size * 0.12));
}

function adaptiveMaxPing(pings, floor = MIN_PING_FLOOR, ceil = MAX_PING_CEIL) {
  const vals = pings.filter(Number.isFinite).sort((a, b) => a - b);
  if (!vals.length) return ceil;
  const median = vals[Math.floor(vals.length / 2)];
  const raw = Math.round(median * PING_MULTIPLIER);
  return Math.max(floor, Math.min(ceil, raw));
}
=======
];

// ============================================================
// ГОТОВЫЕ КОНФИГИ АВТОРОВ
// Каждая ссылка = отдельный сервер в подписке, без парсинга и пинга.
// name виден только в описании сервера и в логах.
// ============================================================
const RAW_LINKS = [
  {
    name: "VLESS",
    url: "https://raw.githubusercontent.com/novavpnfree/Nova-vpn/refs/heads/main/%F0%9F%8E%84NOVA%20VPN%20BS%20AUTO%F0%9F%8E%84",
  },
  {
    name: "Dazzle hysteria",
    url: "https://raw.githack.com/igareck/vpn-configs-for-russia/main/Export/Happ/RU_DIRECT/BLACK_SS%2BAll_RUS_Happ_rudirect.json",
  },
  {
    name: "VLESS WI-FI",
    url: "https://raw.githack.com/igareck/vpn-configs-for-russia/main/Export/Happ/RU_DIRECT/BLACK_VLESS_RUS_Happ_rudirect.json",
  },
  {
    name: "VLESS Mobile",
    url: "https://raw.githack.com/igareck/vpn-configs-for-russia/main/Export/Happ/RU_DIRECT/BLACK_VLESS_RUS_mobile_Happ_rudirect.json",
  },
  {
    name: "VLESS WHITE",
    url: "https://bitbucket.org/igareck/vpn-configs-for-russia/raw/main/Export/Happ/GLOBAL/WHITE-CIDR-RU-all-Happ-global.json",
  },
];

const SERVER_NAME = "🦅BerkVPN🦅";      // имя одиночных серверов
const RAW_NAME = "🎄BerkVPN-RAW🎄";     // имя готовых конфигов
const AUTO_PREFIX = "АВТО";             // префикс серверов внутри АВТО

// === АДАПТИВНЫЕ НАСТРОЙКИ ===
const TOTAL_CAP = 250;        // максимум одиночных серверов
const MIN_PING_FLOOR = 600;   // порог пинга не ниже этого
const MAX_PING_CEIL = 2000;   // и не выше этого
const PING_MULTIPLIER = 2.2;  // порог = медиана пинга * множитель
const CONCURRENCY = 80;       // сколько проверок идёт одновременно
const TLS_TIMEOUT = 5000;     // сколько ждать TLS (мс)
>>>>>>> b219603d376656fbc5c7dd4cc7a3f9c92cfa08a0

// === АВТОПОИСК ПО GITHUB ===
const GITHUB_QUERIES = [
  "vless free configs",
  "vless reality subscription",
  "free vpn vless configs",
];
const KNOWN_FILES = [
  "sub.txt", "subs.txt", "vless.txt", "configs.txt", "working_configs.txt",
  "final.txt", "all.txt", "keys.txt", "proxy.txt", "list.txt"
];
const MAX_DISCOVERED_REPOS = 3;

// Запрос к GitHub API, ответ разбирается как JSON
function ghGet(url) {
  return new Promise((resolve, reject) => {
    const headers = {
      "User-Agent": "BerkVPN-Builder",
      "Accept": "application/vnd.github+json"
    };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    https.get(url, { headers }, (res) => {
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
        catch (e) { reject(e); }
      });
    }).on("error", reject);
  });
}

// Ищет свежие репозитории и составляет возможные адреса файлов
async function discoverSubs() {
  const urls = new Set();
  for (const q of GITHUB_QUERIES) {
    try {
      console.log("GitHub search:", q);
      const data = await ghGet(
        `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=updated&per_page=5`
      );
      const items = (data.items || []).slice(0, MAX_DISCOVERED_REPOS);
      console.log("  найдено репо:", items.length);
      for (const repo of items) {
        const branch = repo.default_branch || "main";
        for (const f of KNOWN_FILES) {
          urls.add(`https://raw.githubusercontent.com/${repo.full_name}/${branch}/${f}`);
        }
      }
    } catch (e) {
      console.log("GitHub search failed for", q, e.message);
    }
  }
  console.log("Автонайдено URL:", urls.size);
  return [...urls];
}

// Лимит для автонайденных подписок: чем больше список, тем меньше доля
function limitFor(size) {
  if (size <= 10) return Math.max(1, Math.floor(size * 0.7));
  if (size <= 30) return Math.max(3, Math.floor(size * 0.5));
  if (size <= 100) return Math.max(6, Math.floor(size * 0.3));
  if (size <= 300) return Math.max(15, Math.floor(size * 0.2));
  if (size <= 800) return Math.min(120, Math.floor(size * 0.15));
  return Math.min(150, Math.floor(size * 0.12));
}

// Порог пинга по медиане, в пределах floor..ceil
function adaptiveMaxPing(pings, floor = MIN_PING_FLOOR, ceil = MAX_PING_CEIL) {
  const vals = pings.filter(Number.isFinite).sort((a, b) => a - b);
  if (!vals.length) return ceil;
  const median = vals[Math.floor(vals.length / 2)];
  const raw = Math.round(median * PING_MULTIPLIER);
  return Math.max(floor, Math.min(ceil, raw));
}

// Достаёт флаг страны из названия
function extractFlag(name) {
  if (!name) return "";
  const m = name.match(/[\u{1F1E6}-\u{1F1FF}]{2}/u);
  return m ? m[0] : "";
}

// Российские серверы отсеиваются (по флагу, названию или домену .ru)
function isRussianServer(o) {
  const tag = o.tag || "";
  if (tag.includes("🇷🇺")) return true;
  if (/(^|[^a-z])(ru|rus|russia|russian|рф|россия)([^a-z]|$)/i.test(tag)) return true;
  const ss = o.streamSettings || {};
  const sni = (ss.tlsSettings?.serverName || ss.realitySettings?.serverName || "").toLowerCase();
  if (sni === ".ru" || sni.endsWith(".ru") || sni.includes(".ru.")) return true;
  const host = (o.settings?.vnext?.[0]?.address || "").toLowerCase();
  if (host.endsWith(".ru") || host.includes(".ru.")) return true;
  return false;
}

// Есть ли адрес, порт и id
function isValidVless(o) {
  const v = o?.settings?.vnext?.[0];
  const u = v?.users?.[0];
  if (!v || !u) return false;
  if (!v.address || !v.port) return false;
  if (!u.id) return false;
  return true;
}

// Декодирует %XX, не падая на битых строках
function safe(s) {
  try { return decodeURIComponent(s); } catch (e) { return s; }
}

// vless:// ссылка -> объект сервера
function fromLink(link) {
  const raw = link.trim();
  if (!raw || raw.startsWith("#")) return null;
  const m = raw.match(/^vless:\/\/([^@]+)@(\[[^\]]+\]|[^:\/?#]+):(\d+)\/?(?:\?([^#]*))?(?:#(.*))?$/);
  if (!m) return null;
  const [, id, host, port, query = "", name = ""] = m;
  const q = {};
  for (const pair of query.split("&")) {
    if (!pair) continue;
    const [k, ...v] = pair.split("=");
    q[k] = safe(v.join("="));
  }
  let netw = q.type || "tcp";
  if (netw === "raw") netw = "tcp";
  const sec = q.security || "none";
  const enc = q.encryption || "none";
  if (sec === "none" && enc === "none") return null;  // без шифрования не берём
  const user = { id, encryption: enc };
  if (q.flow) user.flow = q.flow;
  const ss = { network: netw, security: sec };
  if (sec === "tls" || sec === "reality") {
    const t = { serverName: q.sni || host, fingerprint: q.fp || "chrome" };
    if (sec === "reality") {
      if (!q.pbk || !q.sid || q.sid.length % 2 !== 0) return null;
      Object.assign(t, { publicKey: q.pbk, shortId: q.sid });
    } else if (q.alpn) {
      t.alpn = q.alpn.split(",");
    }
    ss[sec + "Settings"] = t;
  }
  if (netw === "grpc") ss.grpcSettings = { serviceName: q.serviceName || "" };
  if (netw === "ws" || netw === "xhttp") {
    ss[netw + "Settings"] = { path: q.path || "/", host: q.host || "" };
    if (netw === "xhttp") ss.xhttpSettings.mode = q.mode || "auto";
  }
  return {
    protocol: "vless",
    tag: safe(name),
    streamSettings: ss,
    settings: {
      vnext: [{
        address: host.replace(/[\[\]]/g, ""),
        port: Number(port),
        users: [user]
      }]
    }
  };
}

// Разбор подписки: JSON, base64 или список ссылок
function parse(text, decode) {
  text = text.trim();
  if (!text) return [];
  if (text[0] === "[" || text[0] === "{") {
    try {
      const data = JSON.parse(text);
      const arr = Array.isArray(data) ? data : [data];
      return arr.flatMap(c => c.outbounds || [])
        .filter(o => o.protocol === "vless");
    } catch (e) {
      return [];
    }
  }
  if (!text.includes("://")) text = decode(text);
  return text.split(/\r?\n/).map(fromLink).filter(Boolean);
}

function getHostPort(o) {
  const v = o.settings?.vnext?.[0];
  if (v) return { host: v.address, port: v.port };
  return null;
}

// Ключ для удаления дублей
function dedupKey(o) {
  const v = o.settings?.vnext?.[0];
  const u = v?.users?.[0];
  if (!v || !u) return null;
  return `${v.address}:${v.port}:${u.id}`;
}

// Время TCP-подключения (Infinity = не ответил)
function tcpPing(host, port, timeout) {
  return new Promise((resolve) => {
    const start = Date.now();
    const sock = net.connect({ host, port });
    let done = false;
    const finish = (ms) => {
      if (!done) {
        done = true;
        try { sock.destroy(); } catch {}
        resolve(ms);
      }
    };
    sock.setTimeout(timeout);
    sock.on("connect", () => finish(Date.now() - start));
    sock.on("timeout", () => finish(Infinity));
    sock.on("error", () => finish(Infinity));
  });
}

// Проверка, что сервер отвечает на TLS-рукопожатие
function tlsPing(host, port, sni, timeout) {
  return new Promise((resolve) => {
    const start = Date.now();
    const isIp = net.isIP(host) !== 0;
    const opts = { host, port, rejectUnauthorized: false, timeout };
    if (!isIp && sni) opts.servername = sni;
    const sock = tls.connect(opts, () => {
      const ms = Date.now() - start;
      try { sock.destroy(); } catch {}
      resolve(ms);
    });
    sock.setTimeout(timeout, () => {
      try { sock.destroy(); } catch {}
      resolve(Infinity);
    });
    sock.on("error", () => {
      try { sock.destroy(); } catch {}
      resolve(Infinity);
    });
  });
}

// TCP-пинг всех серверов пачками
async function pingInBatches(items, limit) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      const hp = getHostPort(items[i]);
      if (!hp) { results[i] = Infinity; continue; }
      results[i] = await tcpPing(hp.host, hp.port, limit);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  return results;
}

// TLS-проверка всех серверов пачками
async function tlsCheckInBatches(items) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      const o = items[i];
      const ss = o.streamSettings || {};
      const sec = ss.security;
      if (sec !== "tls" && sec !== "reality") { results[i] = 0; continue; }
      const hp = getHostPort(o);
      if (!hp) { results[i] = Infinity; continue; }
      const sni = (ss[sec + "Settings"] || {}).serverName || hp.host;
      results[i] = await tlsPing(hp.host, hp.port, sni, TLS_TIMEOUT);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  return results;
}

// Локальные порты, которые открывает клиент
function inbounds() {
  return [
    { tag: "socks", listen: "127.0.0.1", port: 10808, protocol: "socks", settings: { udp: true } },
    { tag: "http", listen: "127.0.0.1", port: 10809, protocol: "http", settings: {} }
  ];
}

<<<<<<< HEAD
async function build(lists, subConfigs) {
=======
// Отбор серверов и сборка профилей АВТО + одиночные
async function build(lists, subConfigs) {
  // 1. Все кандидаты без дублей и без российских
>>>>>>> b219603d376656fbc5c7dd4cc7a3f9c92cfa08a0
  const seen = new Set(), candidates = [];
  for (const list of lists) {
    for (const o of list) {
      const key = dedupKey(o);
      if (!key || seen.has(key) || isRussianServer(o) || !isValidVless(o)) continue;
      seen.add(key);
      candidates.push(o);
    }
  }
  if (!candidates.length) return { profiles: null, report: ["кандидатов нет"] };

<<<<<<< HEAD
=======
  // 2. Проверка доступности
>>>>>>> b219603d376656fbc5c7dd4cc7a3f9c92cfa08a0
  const pings = await pingInBatches(candidates, MAX_PING_CEIL + 200);
  const tlsOk = await tlsCheckInBatches(candidates);

  const keyToIdx = new Map();
  for (let i = 0; i < candidates.length; i++) {
    const k = dedupKey(candidates[i]);
    if (k) keyToIdx.set(k, i);
  }

<<<<<<< HEAD
=======
  // 3. Из каждой подписки берём самые быстрые
>>>>>>> b219603d376656fbc5c7dd4cc7a3f9c92cfa08a0
  const picked = [];
  const pickedKeys = new Set();
  const report = [];

  for (let li = 0; li < lists.length; li++) {
    const cfg = subConfigs[li];
    const listSize = lists[li].length;
    const limit = (cfg.limit !== null && cfg.limit !== undefined)
      ? cfg.limit
      : limitFor(listSize);

    const localPings = [];
    for (const o of lists[li]) {
      const key = dedupKey(o);
      if (!key) continue;
      const idx = keyToIdx.get(key);
      if (idx === undefined) continue;
      if (Number.isFinite(pings[idx])) localPings.push(pings[idx]);
    }
    const floor = (cfg.minPing !== null && cfg.minPing !== undefined) ? cfg.minPing : MIN_PING_FLOOR;
    const ceil = (cfg.maxPing !== null && cfg.maxPing !== undefined) ? cfg.maxPing : MAX_PING_CEIL;
    const maxPing = (cfg.minPing !== null && cfg.minPing !== undefined && cfg.maxPing !== null && cfg.maxPing !== undefined)
      ? cfg.maxPing
      : adaptiveMaxPing(localPings, floor, ceil);

    const local = [];
    for (const o of lists[li]) {
      const key = dedupKey(o);
      if (!key) continue;
      const idx = keyToIdx.get(key);
      if (idx === undefined) continue;
      const ms = pings[idx];
      const tms = tlsOk[idx];
      if (!Number.isFinite(ms) || ms > maxPing) continue;
      if (!Number.isFinite(tms) || tms > TLS_TIMEOUT) continue;
      if (pickedKeys.has(key)) continue;
      local.push({ o, ms, key });
    }
    local.sort((a, b) => a.ms - b.ms);
    const take = local.slice(0, limit);
    for (const { o, key } of take) {
      picked.push(o);
      pickedKeys.add(key);
    }

    report.push(`  ${cfg.name}: загружено ${listSize}, взято ${take.length}/${limit}, порог пинга ${maxPing} мс`);
  }

  if (!picked.length) return { profiles: null, report };
  if (picked.length > TOTAL_CAP) picked.length = TOTAL_CAP;

<<<<<<< HEAD
=======
  // 4. Переименование: BerkVPN | 01 + флаг
>>>>>>> b219603d376656fbc5c7dd4cc7a3f9c92cfa08a0
  const proxies = picked.map((o, i) => {
    const flag = extractFlag(o.tag || "");
    const num = String(i + 1).padStart(2, "0");
    return { ...o, tag: `${SERVER_NAME} | ${num}${flag ? " " + flag : ""}` };
  });

  const autoOutbounds = proxies.map((o, i) => ({
    ...JSON.parse(JSON.stringify(o)),
    tag: `${AUTO_PREFIX}${String(i + 1).padStart(2, "0")}`
  }));

<<<<<<< HEAD
=======
  // Профиль АВТО: клиент сам выбирает сервер с меньшим пингом
>>>>>>> b219603d376656fbc5c7dd4cc7a3f9c92cfa08a0
  const autoProfile = {
    remarks: "💻BerkVPN - АВТО💻",
    meta: { serverDescription: `Серверов - ${proxies.length} Онлайн 🐸` },
    log: { loglevel: "warning" },
    inbounds: inbounds(),
    outbounds: autoOutbounds.concat(
      { tag: "direct", protocol: "freedom" },
      { tag: "block", protocol: "blackhole" }
    ),
    burstObservatory: {
      subjectSelector: [AUTO_PREFIX],
      pingConfig: {
        destination: "https://www.gstatic.com/generate_204",
        connectivity: "https://www.gstatic.com/generate_204",
        interval: "2m", sampling: 2, timeout: "5s"
      }
    },
    routing: {
      balancers: [{ tag: "pool", selector: [AUTO_PREFIX], strategy: { type: "leastPing" } }],
      rules: [{ type: "field", network: "tcp,udp", balancerTag: "pool" }]
    }
  };

  const singleProfiles = proxies.map((o) => ({
    remarks: o.tag,
    log: { loglevel: "warning" },
    inbounds: inbounds(),
    outbounds: [o],
    routing: { rules: [{ type: "field", network: "tcp,udp", outboundTag: o.tag }] }
  }));

  return { profiles: [autoProfile].concat(singleProfiles), report };
}

// Объект сервера -> vless:// ссылка (для auto.txt)
function toVlessLink(o) {
  const v = o.settings?.vnext?.[0];
  const u = v?.users?.[0];
  if (!v || !u) return null;
  const ss = o.streamSettings || {};
  const q = [];
  q.push(`encryption=${encodeURIComponent(u.encryption || "none")}`);
  if (u.flow) q.push(`flow=${encodeURIComponent(u.flow)}`);
  q.push(`security=${encodeURIComponent(ss.security || "none")}`);
  q.push(`type=${encodeURIComponent(ss.network || "tcp")}`);
  if (ss.tlsSettings) {
    if (ss.tlsSettings.serverName) q.push(`sni=${encodeURIComponent(ss.tlsSettings.serverName)}`);
    if (ss.tlsSettings.fingerprint) q.push(`fp=${encodeURIComponent(ss.tlsSettings.fingerprint)}`);
    if (ss.tlsSettings.alpn) q.push(`alpn=${encodeURIComponent(ss.tlsSettings.alpn.join(","))}`);
  }
  if (ss.realitySettings) {
    if (ss.realitySettings.serverName) q.push(`sni=${encodeURIComponent(ss.realitySettings.serverName)}`);
    if (ss.realitySettings.fingerprint) q.push(`fp=${encodeURIComponent(ss.realitySettings.fingerprint)}`);
    if (ss.realitySettings.publicKey) q.push(`pbk=${encodeURIComponent(ss.realitySettings.publicKey)}`);
    if (ss.realitySettings.shortId) q.push(`sid=${encodeURIComponent(ss.realitySettings.shortId)}`);
  }
  if (ss.grpcSettings) q.push(`serviceName=${encodeURIComponent(ss.grpcSettings.serviceName || "")}`);
  if (ss.wsSettings) {
    q.push(`path=${encodeURIComponent(ss.wsSettings.path || "/")}`);
    q.push(`host=${encodeURIComponent(ss.wsSettings.host || "")}`);
  }
  if (ss.xhttpSettings) {
    q.push(`path=${encodeURIComponent(ss.xhttpSettings.path || "/")}`);
    q.push(`host=${encodeURIComponent(ss.xhttpSettings.host || "")}`);
    if (ss.xhttpSettings.mode) q.push(`mode=${encodeURIComponent(ss.xhttpSettings.mode)}`);
  }
  const name = encodeURIComponent(o.tag || "");
  return `vless://${u.id}@${v.address}:${v.port}?${q.join("&")}#${name}`;
}

// Скачивает файл, следуя за редиректами
function getUrl(url, redirectsLeft) {
  if (redirectsLeft === undefined) redirectsLeft = 5;
  return new Promise(function (resolve, reject) {
    const mod = url.indexOf("https:") === 0 ? https : http;
    const req = mod.get(url, { headers: { "User-Agent": "v2rayNG" } }, function (res) {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (redirectsLeft <= 0) return reject(new Error("too many redirects"));
        return resolve(getUrl(new URL(res.headers.location, url).href, redirectsLeft - 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error("HTTP " + res.statusCode)); }
      const chunks = [];
      res.on("data", function (c) { chunks.push(c); });
      res.on("end", function () { resolve(Buffer.concat(chunks).toString("utf8")); });
    });
    req.setTimeout(30000, function () { req.destroy(new Error("timeout")); });
    req.on("error", reject);
  });
}

<<<<<<< HEAD
=======
// Скачивает готовые конфиги и меняет в них только название.
// Серверы, DNS и маршруты остаются такими, как у автора.
>>>>>>> b219603d376656fbc5c7dd4cc7a3f9c92cfa08a0
async function loadRawProfiles() {
  const result = [];
  for (const [i, link] of RAW_LINKS.entries()) {
    try {
      const data = JSON.parse(await getUrl(link.url));
<<<<<<< HEAD
=======
      // файл может содержать один конфиг или массив конфигов
>>>>>>> b219603d376656fbc5c7dd4cc7a3f9c92cfa08a0
      const configs = [].concat(data).filter(c => c && c.outbounds);
      if (!configs.length) throw new Error("нет outbounds");

      configs.forEach((c, j) => {
<<<<<<< HEAD
        delete c._meta;
        const num = configs.length > 1 ? `${i + 1}.${j + 1}` : `${i + 1}`;
        c.remarks = `${RAW_NAME} ${num}`;
        c.meta = { serverDescription: link.name };
=======
        delete c._meta;  // служебные заметки автора клиенту не нужны
        const num = configs.length > 1 ? `${i + 1}.${j + 1}` : `${i + 1}`;
        c.remarks = `${RAW_NAME} ${num}`;
        c.meta = { serverDescription: link.name };  // подпись под названием
>>>>>>> b219603d376656fbc5c7dd4cc7a3f9c92cfa08a0
        result.push(c);
      });
      console.log("RAW OK:", link.name);
    } catch (e) {
<<<<<<< HEAD
=======
      // одна сломанная ссылка не останавливает сборку
>>>>>>> b219603d376656fbc5c7dd4cc7a3f9c92cfa08a0
      console.log("RAW пропущен:", link.name, e.message);
    }
  }
  return result;
}

const decodeBase64 = (t) => Buffer.from(t.replace(/\s+/g, ""), "base64").toString("utf8");

async function main() {
<<<<<<< HEAD
  console.log("=== BerkVPN build start ===" + (IS_LOCAL ? " [LOCAL]" : ""));

=======
  console.log("=== BerkVPN build start ===");

  // --- Список подписок: свои + найденные на GitHub ---
>>>>>>> b219603d376656fbc5c7dd4cc7a3f9c92cfa08a0
  const discovered = await discoverSubs();
  const discoveredConfigs = discovered.map(u => ({
    url: u,
    name: "Auto: " + u.split("/").slice(-3).join("/"),
    limit: null,
    minPing: null,
    maxPing: null
  }));
  const allConfigs = [...SUBS, ...discoveredConfigs];

  console.log("Всего подписок:", allConfigs.length);

  const cleanLists = [];
  const cleanConfigs = [];
  const report = [];

<<<<<<< HEAD
=======
  // --- Скачивание и разбор подписок ---
>>>>>>> b219603d376656fbc5c7dd4cc7a3f9c92cfa08a0
  for (const [i, cfg] of allConfigs.entries()) {
    try {
      const list = parse(await getUrl(cfg.url), decodeBase64);
      if (!list.length) {
        console.log(`  [${i + 1}/${allConfigs.length}] EMPTY — ${cfg.url}`);
        continue;
      }
      cleanLists.push(list);
      cleanConfigs.push(cfg);
      report.push(`Подписка ${i + 1} (${cfg.name}): ${list.length}`);
      console.log(`  [${i + 1}/${allConfigs.length}] OK ${list.length} — ${cfg.url}`);
    } catch (e) {
      if (i < SUBS.length) {
        report.push(`Подписка ${i + 1} (${cfg.name}): не загрузилась (${e.message})`);
        console.log(`  [${i + 1}/${allConfigs.length}] FAIL ${e.message} — ${cfg.url}`);
      }
    }
  }

  const { profiles, report: buildReport } = await build(cleanLists, cleanConfigs);
  report.push("Параметры отбора:");
  report.push(...buildReport);

<<<<<<< HEAD
  const rawTxt = RAW_LINKS.map(l => l.url).join("\n");
  fs.writeFileSync("raw-links.txt", rawTxt);

=======
  // --- Запись raw-links.txt (чистый список URL) ---
  const rawTxt = RAW_LINKS.map(l => l.url).join("\n");
  fs.writeFileSync("raw-links.txt", rawTxt);

  // --- Запись raw-links.json (массив объектов) ---
>>>>>>> b219603d376656fbc5c7dd4cc7a3f9c92cfa08a0
  const rawJson = RAW_LINKS.map(l => ({
    name: l.name,
    url: l.url
  }));
  fs.writeFileSync("raw-links.json", JSON.stringify(rawJson, null, 2));

  report.push("raw-links.txt: " + RAW_LINKS.length + " ссылок");
  report.push("raw-links.json: " + RAW_LINKS.length + " записей");

<<<<<<< HEAD
=======
  // --- auto.json: АВТО, затем RAW, затем одиночные ---
>>>>>>> b219603d376656fbc5c7dd4cc7a3f9c92cfa08a0
  const rawProfiles = await loadRawProfiles();
  const all = profiles
    ? [profiles[0], ...rawProfiles, ...profiles.slice(1)]
    : rawProfiles;

  if (all.length) {
<<<<<<< HEAD
    fs.writeFileSync(OUT_JSON, JSON.stringify(all));
    report.push(`Профилей в ${OUT_JSON}: ${all.length} (из них RAW: ${rawProfiles.length})`);
  } else {
    report.push("Серверы не найдены");
  }

  if (profiles) {
    const title = Buffer.from("🦅BerkVPN🦅", "utf8").toString("base64");
    const announceText = Buffer.from(
      "Привет! Это 🦅BerkVPN🦅. Серверы обновляются автоматически, выбирай тот, что с наименьшим пингом.",
      "utf8"
    ).toString("base64");
    const links = profiles.slice(1).map(p => toVlessLink(p.outbounds[0])).filter(Boolean);
    const txt = [
      `#profile-title: base64:${title}`,
      `#announce: base64:${announceText}`,
      `#profile-update-interval: 1`,
      `#support-url: https://t.me/`,
      ...links
    ].join("\n");
    fs.writeFileSync(OUT_TXT, txt);
    report.push(`${OUT_TXT} строк: ` + txt.split("\n").length);
  }

=======
    fs.writeFileSync("auto.json", JSON.stringify(all));
    report.push(`Профилей в auto.json: ${all.length} (из них RAW: ${rawProfiles.length})`);
  } else {
    report.push("Серверы не найдены");
  }

  // --- auto.txt: только одиночные (готовый конфиг ссылкой не записать) ---
  if (profiles) {
    const title = Buffer.from("🦅BerkVPN🦅", "utf8").toString("base64");
    const announceText = Buffer.from(
      "Привет! Это 🦅BerkVPN🦅. Серверы обновляются автоматически, выбирай тот, что с наименьшим пингом.",
      "utf8"
    ).toString("base64");
    const links = profiles.slice(1).map(p => toVlessLink(p.outbounds[0])).filter(Boolean);
    const txt = [
      `#profile-title: base64:${title}`,
      `#announce: base64:${announceText}`,
      `#profile-update-interval: 1`,
      `#support-url: https://t.me/`,
      ...links
    ].join("\n");
    fs.writeFileSync("auto.txt", txt);
    report.push("auto.txt строк: " + txt.split("\n").length);
  }

>>>>>>> b219603d376656fbc5c7dd4cc7a3f9c92cfa08a0
  console.log("=== report ===");
  console.log(report.join("\n"));
}

if (require.main === module) {
  main().catch(function (e) { console.error("FATAL:", e); process.exit(1); });
} else {
  module.exports = { parse, build, loadRawProfiles, tcpPing, tlsPing, isValidVless, limitFor, adaptiveMaxPing, discoverSubs };
<<<<<<< HEAD
}
=======
}
>>>>>>> b219603d376656fbc5c7dd4cc7a3f9c92cfa08a0
