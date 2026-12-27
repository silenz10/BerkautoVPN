// BerkVPN: сборщик подписки.
// Всегда пишет auto.json / auto.txt (одна подписка).
// Локальный режим (BUILD_MODE=local):
//   - сохраняет локально проверенные серверы в local-extra.json
//   - подмешивает серверы из auto.json (если есть)
//   - перезаписывает auto.json / auto.txt
// Обычный режим (GitHub Actions):
//   - собирает свою сборку
//   - подмешивает local-extra.json (если есть)
//   - перезаписывает auto.json / auto.txt

const fs = require('fs');
const https = require('https');
const http = require('http');
const net = require('net');
const tls = require('tls');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

// Где запущено и как называются файлы
const IS_LOCAL = process.env.BUILD_MODE === "local";
const OUT_TXT = "auto.txt";
const OUT_JSON = "auto.json";
const LOCAL_EXTRA = "local-extra.json";

// ============================================================
// ПОДПИСКИ
// ============================================================
const SUBS = [
  // --- БЕЛЫЕ СПИСКИ ---
  { url: "https://raw.githubusercontent.com/igareck/vpn-configs-for-russia/main/Vless-Reality-White-Lists-Rus-Mobile.txt", name: "Белые: igareck mobile", limit: 20 },
  { url: "https://raw.githubusercontent.com/igareck/vpn-configs-for-russia/main/WHITE-CIDR-RU-all.txt", name: "Белые: igareck CIDR", limit: 20 },
  { url: "https://raw.githubusercontent.com/zieng2/wl/main/vless_universal.txt", name: "Белые: zieng2 universal", limit: 20 },
  { url: "https://raw.githubusercontent.com/zieng2/wl/main/vless_lite.txt", name: "Белые: zieng2 lite", limit: 20 },
  { url: "https://raw.githubusercontent.com/kilib1k/Sabkivpnfree/main/subscription.txt", name: "Белые: Sabkivpnfree", limit: 30 },
  { url: "https://raw.githubusercontent.com/whoahaow/rjsxrd/main/githubmirror/bypass/bypass-all.txt", name: "Белые: rjsxrd", limit: 40 },
  // --- ОБЫЧНЫЕ БЛОКИРОВКИ ---
  { url: "https://raw.githubusercontent.com/igareck/vpn-configs-for-russia/main/BLACK_VLESS_RUS_mobile.txt", name: "igareck BLACK mobile", limit: 30 },
  { url: "https://raw.githubusercontent.com/igareck/vpn-configs-for-russia/main/BLACK_VLESS_RUS.txt", name: "igareck BLACK", limit: 30 },
  { url: "https://raw.githubusercontent.com/indelingDanil/MyAppVPN-subs/output/reality.txt", name: "MyAppVPN reality", limit: 20 },
  // --- ДОПОЛНИТЕЛЬНЫЕ ИСТОЧНИКИ ---
  { url: "https://raw.githubusercontent.com/splatedk-web/vless-splate-configs-country/refs/heads/main/subscriptions/vless.txt", name: "Splate vless", limit: 15 },
  { url: "https://raw.githubusercontent.com/splatedk-web/vless-splate-configs-country/refs/heads/main/subscriptions/only_vless.txt", name: "Splate only_vless", limit: 15 },
  { url: "https://raw.githack.com/luxxuria/harvester/main/ping_tested.txt", name: "Harvester", limit: 15 },
  { url: "https://pozor.bond/sub/unlisted-vpn-free", name: "Pozor Unlisted", limit: 15 },
  { url: "https://pozor.bond/sub/8ka8lwpfuf8r", name: "Pozor 8ka8", limit: 15 },
  { url: "https://pozor.bond/sub/9jbdqalc2ut9", name: "Pozor 9jbd", limit: 15 },
  { url: "https://pozor.bond/sub/bf49b9e66c5d4edc8486", name: "Pozor bf49", limit: 15 },
  { url: "https://sub.vlessfo.ru/vlessforu/working_configs.txt", name: "VlessForu", limit: 15 },
  { url: "https://sub.my-vpn.click/subscriptions/9yUzAsuAH535uk2DSFHSlg.txt", name: "My-VPN Click", limit: 20 },
  { url: "https://raw.githubusercontent.com/novavpnfree/Nova-vpn/main/happ.txt?utm_source=chatgpt.com", name: "novavpnfree", limit: 20 },
  { url: "https://walide.ru/exec?url=http%3A%2F%2F144.31.5.17%3A5051%2Fecnnqn%2Fsub%2Fb0FtQ3MyLDE3OTgzMDQ5OTIo7J6e6L4Qw", name: "walide.ru", limit: 20 },
  { url: "https://subrostunnel.vercel.app/gen.txt", name: "subrostunnel.vercel.app", limit: 20 },
  { url: "https://raw.githubusercontent.com/Z-ikko/ZikkO-Vpn-configs/main/sub/3.txt", name: "ZikkO-Vpn3", limit: 20 },
  { url: "https://raw.githubusercontent.com/Z-ikko/ZikkO-Vpn-configs/main/sub/4.txt", name: "ZikkO-Vpn4", limit: 20 },
  { url: "https://raw.githubusercontent.com/Z-ikko/ZikkO-Vpn-configs/main/sub/2.txt", name: "ZikkO-Vpn2", limit: 20 },
  { url: "https://raw.githubusercontent.com/Z-ikko/ZikkO-Vpn-configs/main/sub/1.txt", name: "ZikkO-Vpn1", limit: 20 },
  { url: "https://raw.githubusercontent.com/morpheusadam/v2ray-config/main/subs/bundles/top.txt", name: "morpheusadam", limit: 20 },
  { url: "https://raw.githubusercontent.com/morpheusadam/v2ray-config/main/subs/bundles/verified-lite.txt", name: "morpheusadam-lite", limit: 20 },
  { url: "https://raw.githubusercontent.com/morpheusadam/v2ray-config/main/subs/bundles/lite.txt", name: "morpheusadam-lite1", limit: 20 },
  { url: "https://raw.githubusercontent.com/AriyanMLZM/github-v2ray-configs/main/Splitted/80/Base64/Sub2_base64.txt", name: "AriyanMLZM", limit: 20 },
  { url: "https://github.com/Mehinator/Derafsh/raw/refs/heads/main/derafsh_sub.txt", name: "Mehinator", limit: 20 },
  // --- НОВЫЕ СВЕЖИЕ ИСТОЧНИКИ (активно обновляются) ---
  { url: "https://raw.githubusercontent.com/roosterkid/openproxylist/main/V2RAY_RAW.txt", name: "Roosterkid Raw", limit: 30 },
  { url: "https://raw.githubusercontent.com/Mohammadgb0078/IRV2ray/main/vless.txt", name: "IRV2ray VLESS", limit: 25 },
  { url: "https://raw.githubusercontent.com/MatinGhanbari/v2ray-configs/main/subscriptions/v2ray/all_sub.txt", name: "MatinGhanbari All", limit: 25 },
  { url: "https://raw.githubusercontent.com/Au1rxx/free-vpn-subscriptions/main/output/v2ray-base64.txt", name: "Au1rxx Free VPN", limit: 30 },
  // (ссылка не работает, отключена) { url: "https://raw.githubusercontent.com/Epodonios/v2ray-configs/main/All_Configs_base64_Sub.txt", name: "Epodonios Base64", limit: 20 },
];

const RAW_LINKS = [];

// ============================================================
// НАСТРОЙКИ
// ============================================================
const SERVER_NAME = "🦅BerkVPN🦅";
const RAW_NAME = "🎄BerkVPN-RAW🎄";
// Отсев "пустышек"
const MIN_SERVER_PING = 100;            // пинг с Mac меньше этого = не берём, мс (0 = выключить)
const SKIP_PROTOCOLS = ["shadowsocks"]; // эти протоколы не берём вообще ([] = брать все)
const AUTO_PREFIX = "АВТО";
const TOTAL_CAP = 100;
const AUTO_CAP = 60;
const MIN_PING_FLOOR = 300;
const MAX_PING_CEIL = 1500;
const PING_MULTIPLIER = 2.2;
const CONCURRENCY = 80;
const TLS_TIMEOUT = 8000;

const REAL_CHECK = true;
const TEST_URL = process.env.TEST_URL || "http://www.gstatic.com/generate_204";
const REAL_MAX_PING_CEIL = 1500;    // медленнее этого через сервер = не берём, мс
const REAL_TIMEOUT = 5000;
const REAL_CONCURRENCY = 35;
const XRAY_VERSION = "v26.11.9";

const AUTO_SEARCH = false;

const DIRECT_RULES = [
  { type: "field", domain: ["domain:ru", "domain:su", "domain:xn--p1ai"], outboundTag: "direct" },
  { type: "field", ip: ["geoip:private", "geoip:ru"], outboundTag: "direct" }
];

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
      const data = await ghGet(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=updated&per_page=5`);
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

function extractFlag(name) {
  if (!name) return "";
  const m = name.match(/[\u{1F1E6}-\u{1F1FF}]{2}/u);
  return m ? m[0] : "";
}

function isRussianServer(o) {
  const tag = o.tag || "";
  if (tag.includes("🇷🇺")) return true;
  if (/(^|[^a-z])(ru|rus|russia|russian|рф|россия)([^a-z]|$)/i.test(tag)) return true;
  const host = (server(o)?.address || "").toLowerCase();
  if (host.endsWith(".ru") || host.includes(".ru.")) return true;
  return false;
}

// Какие протоколы берём
const PROTOCOLS = ["vless", "vmess", "trojan", "shadowsocks", "hysteria"];
// Адрес и порт лежат в разных местах в зависимости от протокола
const server = (o) => o?.settings?.vnext?.[0] || o?.settings?.servers?.[0]
  || (o?.protocol === "hysteria" ? o.settings : undefined);
// "Ключ доступа": id или пароль
const secret = (o) => server(o)?.users?.[0]?.id || server(o)?.password
  || o?.streamSettings?.hysteriaSettings?.auth;

function isValidVless(o) {
  const v = server(o);
  return Boolean(v && v.address && v.port && secret(o));
}

function safe(s) {
  try { return decodeURIComponent(s); } catch (e) { return s; }
}

function fromVless(link) {
  const raw = link.trim();
  if (!raw || raw.startsWith("#")) return null;
  const m = raw.match(/^vless:\/\/([^@]+)@(\[[^\]]+\]|[^:/?#]+):(\d+)(?:\?([^#]*))?(?:#(.*))?$/);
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
  if (sec === "none" && enc === "none") return null;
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
        address: host.replace(/\[|\]/g, ""),
        port: Number(port),
        users: [user]
      }]
    }
  };
}

// base64 -> текст
const b64 = (t) => Buffer.from(t, "base64").toString("utf8");

// Настройки транспорта и шифрования для vmess и trojan
function streamOf(netw, sec, host, q) {
  if (netw === "raw" || !netw) netw = "tcp";
  if (!["tcp", "ws", "grpc", "xhttp"].includes(netw)) return null;
  const ss = { network: netw, security: sec };
  if (sec === "tls" || sec === "reality") {
    const t = { serverName: q.sni || q.host || host, fingerprint: q.fp || "chrome" };
    if (sec === "reality") {
      if (!q.pbk) return null;
      Object.assign(t, { publicKey: q.pbk, shortId: q.sid || "" });
    } else if (q.alpn) t.alpn = q.alpn.split(",");
    ss[sec + "Settings"] = t;
  }
  if (netw === "grpc") ss.grpcSettings = { serviceName: q.serviceName || "" };
  if (netw === "ws" || netw === "xhttp") ss[netw + "Settings"] = { path: q.path || "/", host: q.host || "" };
  return ss;
}

// trojan://пароль@адрес:порт?параметры#имя
function fromTrojan(link) {
  const u = new URL(link);
  const q = Object.fromEntries(u.searchParams);
  const host = u.hostname.replace(/\[|\]/g, "");
  const ss = streamOf(q.type, q.security || "tls", host, q);
  if (!ss || ss.security === "none") return null;
  return {
    protocol: "trojan", tag: safe(u.hash.slice(1)), streamSettings: ss,
    settings: { servers: [{ address: host, port: Number(u.port), password: safe(u.username) }] }
  };
}

// vmess://base64 с описанием сервера внутри
function fromVmess(link) {
  const j = JSON.parse(b64(link.slice(8)));
  const q = { sni: j.sni, host: j.host, path: j.path, fp: j.fp, alpn: j.alpn, serviceName: j.path };
  const ss = streamOf(j.net, j.tls === "tls" ? "tls" : "none", j.add, q);
  if (!ss) return null;
  return {
    protocol: "vmess", tag: j.ps || "", streamSettings: ss,
    settings: { vnext: [{ address: j.add, port: Number(j.port),
      users: [{ id: j.id, alterId: Number(j.aid) || 0, security: j.scy || "auto" }] }] }
  };
}

// ss://... (Shadowsocks), только современные шифры и без плагинов
function fromShadowsocks(link) {
  const [main, name = ""] = link.slice(5).split("#");
  if (main.includes("plugin=")) return null;
  let body = main.split("?")[0].replace(/\/$/, "");
  if (!body.includes("@")) body = b64(body);
  const at = body.lastIndexOf("@");
  let user = body.slice(0, at);
  if (!user.includes(":")) user = b64(safe(user));
  const i = user.indexOf(":");
  const method = user.slice(0, i), password = safe(user.slice(i + 1));
  const hp = body.slice(at + 1).match(/^(\[[^\]]+\]|[^:]+):(\d+)$/);
  const ok = /^(aes-(128|256)-gcm|(x)?chacha20(-ietf)?-poly1305|2022-blake3-.+)$/.test(method);
  if (!hp || !ok || !password) return null;
  return {
    protocol: "shadowsocks", tag: safe(name), streamSettings: { network: "tcp", security: "none" },
    settings: { servers: [{ address: hp[1].replace(/\[|\]/g, ""), port: Number(hp[2]), method, password }] }
  };
}

// hysteria2://пароль@адрес:порт?sni=...#имя (работает по UDP)
function fromHysteria(link) {
  const u = new URL(link);
  const q = Object.fromEntries(u.searchParams);
  const host = u.hostname.replace(/\[|\]/g, "");
  const auth = safe(u.username) + (u.password ? ":" + safe(u.password) : "");
  // без проверки сертификата (insecure=1) новый Xray подключаться не умеет
  if (!auth || (q.insecure === "1" && !q.pinSHA256)) return null;
  if (q.obfs && q.obfs !== "salamander") return null;
  const tlsSettings = { serverName: q.sni || host, alpn: ["h3"] };
  if (q.pinSHA256) tlsSettings.pinnedPeerCertSha256 = q.pinSHA256.replace(/:/g, "").toLowerCase();
  const ss = { network: "hysteria", security: "tls", tlsSettings, hysteriaSettings: { version: 2, auth } };
  if (q.obfs) ss.finalmask = { udp: [{ type: "salamander", settings: { password: q["obfs-password"] || "" } }] };
  return {
    protocol: "hysteria", tag: safe(u.hash.slice(1)), streamSettings: ss,
    settings: { version: 2, address: host, port: Number(u.port || 443) }
  };
}

// Определяет протокол по началу ссылки; битую ссылку пропускает
function fromLink(link) {
  const l = link.trim();
  try {
    if (l.startsWith("vless://")) return fromVless(l);
    if (l.startsWith("trojan://")) return fromTrojan(l);
    if (l.startsWith("vmess://")) return fromVmess(l);
    if (l.startsWith("hysteria2://") || l.startsWith("hy2://")) return fromHysteria(l);
    if (l.startsWith("ss://")) return fromShadowsocks(l);
  } catch (e) { /* битая ссылка */ }
  return null;
}

function parse(text, decode) {
  text = text.trim();
  if (!text) return [];
  if (text[0] === "[" || text[0] === "{") {
    try {
      const data = JSON.parse(text);
      const arr = Array.isArray(data) ? data : [data];
      return arr.flatMap(c => (c.outbounds || [])
        .filter(o => PROTOCOLS.includes(o.protocol))
        .map(o => c.remarks ? { ...o, tag: c.remarks } : o));
    } catch (e) {
      return [];
    }
  }
  if (!text.includes("://")) text = decode(text);
  return text.split(/\r?\n/).map(fromLink).filter(Boolean);
}

function getHostPort(o) {
  const v = server(o);
  if (v) return { host: v.address, port: v.port };
  return null;
}

function dedupKey(o) {
  const v = server(o);
  if (!v || !secret(o)) return null;
  return `${v.address}:${v.port}:${secret(o)}`;
}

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

function tlsPing(host, port, sni, timeout) {
  return new Promise((resolve) => {
    const start = Date.now();
    const isIp = net.isIP(host) !== 0;
    const isSniIp = sni && net.isIP(sni) !== 0;
    const opts = { host, port, rejectUnauthorized: false, timeout };
    if (!isIp && sni && !isSniIp) opts.servername = sni;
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

async function pingInBatches(items, limit) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      const hp = getHostPort(items[i]);
      if (!hp) { results[i] = Infinity; continue; }
      // Hysteria работает по UDP: обычный пинг не подходит, ставим условные 500 мс
      // (живой ли сервер, покажет настоящая проверка)
      if (items[i].protocol === "hysteria") { results[i] = 500; continue; }
      results[i] = await tcpPing(hp.host, hp.port, limit);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  return results;
}

async function tlsCheckInBatches(items) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      const o = items[i];
      const ss = o.streamSettings || {};
      const sec = ss.security;
      if (o.protocol === "hysteria" || (sec !== "tls" && sec !== "reality")) { results[i] = 0; continue; }
      const hp = getHostPort(o);
      if (!hp) { results[i] = Infinity; continue; }
      const sni = (ss[sec + "Settings"] || {}).serverName || hp.host;
      results[i] = await tlsPing(hp.host, hp.port, sni, TLS_TIMEOUT);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  return results;
}

function ensureXray() {
  if (process.env.XRAY_PATH) return process.env.XRAY_PATH;
  const dir = path.join(os.homedir(), ".berkvpn-xray", XRAY_VERSION);
  const bin = path.join(dir, "xray");
  if (fs.existsSync(bin)) return bin;
  const file = process.platform === "darwin"
    ? (process.arch === "arm64" ? "Xray-macos-arm64-v8a.zip" : "Xray-macos-64.zip")
    : "Xray-linux-64.zip";
  try {
    console.log("Скачиваю Xray для проверки серверов...");
    fs.mkdirSync(dir, { recursive: true });
    const zip = path.join(dir, file);
    const url = `https://github.com/XTLS/Xray-core/releases/download/${XRAY_VERSION}/${file}`;
    execFileSync("curl", ["-fsSL", "-o", zip, url], { timeout: 180000 });
    execFileSync("unzip", ["-o", "-q", zip, "-d", dir]);
    fs.chmodSync(bin, 0o755);
    return bin;
  } catch (e) {
    console.log("Xray скачать не удалось:", e.message);
    return null;
  }
}

async function waitPort(port) {
  for (let i = 0; i < 30; i++) {
    if (Number.isFinite(await tcpPing("127.0.0.1", port, 200))) return true;
    await new Promise(r => setTimeout(r, 100));
  }
  return false;
}

function requestViaProxy(port) {
  return new Promise((resolve) => {
    const start = Date.now(); // засекаем время
    const req = http.request({
      host: "127.0.0.1", port, path: TEST_URL,
      headers: { Host: new URL(TEST_URL).host }
    }, (res) => { res.resume(); finish(res.statusCode === 204 ? Date.now() - start : Infinity); });
    const timer = setTimeout(() => finish(Infinity), REAL_TIMEOUT);
    function finish(ms) { clearTimeout(timer); req.destroy(); resolve(ms); }
    req.on("error", () => finish(Infinity));
    req.end();
  });
}

async function checkOne(xray, o, port) {
  const config = {
    log: { loglevel: "none" },
    inbounds: [{ listen: "127.0.0.1", port, protocol: "http" }],
    outbounds: [{ ...o, tag: "test" }]
  };
  const child = spawn(xray, ["run"], { stdio: ["pipe", "ignore", "ignore"] });
  const closed = new Promise(r => { child.on("exit", r); child.on("error", r); });
  child.stdin.on("error", () => {});
  child.stdin.end(JSON.stringify(config));
  try {
    return (await waitPort(port)) ? await requestViaProxy(port) : Infinity;
  } finally {
    child.kill("SIGKILL");
    await closed;
  }
}

async function realCheck(items) {
  const xray = ensureXray();
  if (!xray) return null;
  console.log("Настоящая проверка серверов:", items.length, "(несколько минут)");
  const alive = new Map(); // сервер -> время ответа через него, мс
  let idx = 0, done = 0;
  async function worker(n) {
    while (idx < items.length) {
      const o = items[idx++];
      const ms = await checkOne(xray, o, 21000 + n);
      if (ms <= REAL_MAX_PING_CEIL) alive.set(dedupKey(o), ms);
      if (++done % 50 === 0 || done === items.length) {
        console.log(`проверено ${done}/${items.length}, живых ${alive.size}`);
      }
    }
  }
  await Promise.all(Array.from({ length: REAL_CONCURRENCY }, (_, n) => worker(n)));
  return alive;
}

function inbounds() {
  return [
    { tag: "socks", listen: "127.0.0.1", port: 10808, protocol: "socks", settings: { udp: true } },
    { tag: "http", listen: "127.0.0.1", port: 10809, protocol: "http", settings: {} }
  ];
}

async function build(lists, subConfigs) {
  const seen = new Set(), candidates = [];
  for (const list of lists) {
    for (const o of list) {
      const key = dedupKey(o);
      if (!key || seen.has(key) || isRussianServer(o) || !isValidVless(o)) continue;
      if (!extractFlag(o.tag || "")) continue;
      seen.add(key);
      candidates.push(o);
    }
  }
  if (!candidates.length) return { profiles: null, report: ["кандидатов нет"] };

  const pings = await pingInBatches(candidates, MAX_PING_CEIL + 200);
  const tlsOk = await tlsCheckInBatches(candidates);

  const trusted = new Set();
  lists.forEach((list, li) => {
    if (subConfigs[li].trusted) list.forEach(o => trusted.add(dedupKey(o)));
  });

  const passed = candidates.filter((o, i) => !trusted.has(dedupKey(o)) && Number.isFinite(pings[i]) && Number.isFinite(tlsOk[i]));
  const alive = REAL_CHECK && passed.length ? await realCheck(passed) : null;

  const keyToIdx = new Map();
  for (let i = 0; i < candidates.length; i++) {
    const k = dedupKey(candidates[i]);
    if (k) keyToIdx.set(k, i);
  }

  const picked = [];
  const pickedKeys = new Set();
  const report = [];

  for (let li = 0; li < lists.length; li++) {
    const cfg = subConfigs[li];
    const listSize = lists[li].length;
    const limit = cfg.trusted ? listSize
      : (cfg.limit !== null && cfg.limit !== undefined) ? cfg.limit
      : limitFor(listSize);

    const localPings = [];
    for (const o of lists[li]) {
      const key = dedupKey(o);
      if (!key) continue;
      const idx = keyToIdx.get(key);
      if (idx === undefined) continue;
      if (Number.isFinite(pings[idx]) && o.protocol !== "hysteria") localPings.push(pings[idx]);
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
      if (SKIP_PROTOCOLS.includes(o.protocol)) continue;
      // только на Mac: пинг из GitHub не похож на твой
      if (IS_LOCAL && ms < MIN_SERVER_PING) continue;
      if (!cfg.trusted && (!Number.isFinite(ms) || ms > maxPing)) continue;
      if (!cfg.trusted && (!Number.isFinite(tms) || tms > TLS_TIMEOUT)) continue;
      if (!cfg.trusted && (alive && !alive.has(key))) continue;
      // Hysteria без настоящей проверки не берём
      if (!cfg.trusted && !alive && o.protocol === "hysteria") continue;
      if (pickedKeys.has(key) || local.some(x => x.key === key)) continue;
      // сортируем по времени через сервер, если оно измерено
      local.push({ o, ms: alive?.get(key) ?? ms, key });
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

  const proxies = picked.map((o, i) => {
    const flag = extractFlag(o.tag || "");
    const num = String(i + 1).padStart(2, "0");
    return { ...o, tag: `${SERVER_NAME} | ${num}${flag ? " " + flag : ""}` };
  });

  const autoOutbounds = proxies.filter(o => o.protocol !== "hysteria").slice(0, AUTO_CAP).map((o, i) => ({
    ...JSON.parse(JSON.stringify(o)),
    tag: `${AUTO_PREFIX}${String(i + 1).padStart(2, "0")}`
  }));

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
      domainStrategy: "IPIfNonMatch",
      rules: [...DIRECT_RULES, { type: "field", network: "tcp,udp", balancerTag: "pool" }]
    }
  };

  const singleProfiles = proxies.map((o) => ({
    remarks: o.tag,
    log: { loglevel: "warning" },
    inbounds: inbounds(),
    outbounds: [o, { tag: "direct", protocol: "freedom" }],
    routing: { domainStrategy: "IPIfNonMatch", rules: [...DIRECT_RULES, { type: "field", network: "tcp,udp", outboundTag: o.tag }] }
  }));

  return { profiles: [autoProfile].concat(singleProfiles), report };
}

function toVlessLink(o) {
  const v = server(o);
  if (!v || !secret(o)) return null;
  const u = v.users?.[0] || {};
  const ss = o.streamSettings || {};
  if (o.protocol === "hysteria") {
    const h = new URLSearchParams({ sni: ss.tlsSettings?.serverName || v.address });
    if (ss.tlsSettings?.pinnedPeerCertSha256) h.set("pinSHA256", ss.tlsSettings.pinnedPeerCertSha256);
    const mask = ss.finalmask?.udp?.[0];
    if (mask) { h.set("obfs", "salamander"); h.set("obfs-password", mask.settings.password); }
    return `hysteria2://${encodeURIComponent(secret(o))}@${v.address}:${v.port}?${h}#${encodeURIComponent(o.tag || "")}`;
  }
  if (o.protocol === "shadowsocks") {
    const auth = Buffer.from(`${v.method}:${v.password}`).toString("base64");
    return `ss://${auth}@${v.address}:${v.port}#${encodeURIComponent(o.tag || "")}`;
  }
  if (o.protocol === "vmess") {
    const net_ = ss.wsSettings || ss.xhttpSettings || {};
    const t = ss.tlsSettings || {};
    return "vmess://" + Buffer.from(JSON.stringify({
      v: "2", ps: o.tag || "", add: v.address, port: String(v.port), id: u.id,
      aid: String(u.alterId || 0), scy: u.security || "auto", net: ss.network,
      tls: ss.security === "tls" ? "tls" : "", sni: t.serverName || "", fp: t.fingerprint || "",
      host: net_.host || "", path: ss.grpcSettings?.serviceName || net_.path || ""
    })).toString("base64");
  }
  const q = [];
  if (o.protocol === "vless") q.push(`encryption=${encodeURIComponent(u.encryption || "none")}`);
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
  return `${o.protocol}://${encodeURIComponent(secret(o))}@${v.address}:${v.port}?${q.join("&")}#${name}`;
}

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

async function loadRawProfiles() {
  const result = [];
  for (const [i, link] of RAW_LINKS.entries()) {
    try {
      const data = JSON.parse(await getUrl(link.url));
      const configs = [].concat(data).filter(c => c && c.outbounds);
      if (!configs.length) throw new Error("нет outbounds");
      configs.forEach((c, j) => {
        delete c._meta;
        const num = configs.length > 1 ? `${i + 1}.${j + 1}` : `${i + 1}`;
        c.remarks = `${RAW_NAME} ${num}`;
        c.meta = { serverDescription: link.name };
        result.push(c);
      });
      console.log("RAW OK:", link.name);
    } catch (e) {
      console.log("RAW пропущен:", link.name, e.message);
    }
  }
  return result;
}

function readOutboundsFromFile(file) {
  if (!fs.existsSync(file)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    const arr = Array.isArray(data) ? data : [data];
    return arr.flatMap(c => c.outbounds || [c])
      .filter(o => PROTOCOLS.includes(o.protocol) && !(o.tag || "").startsWith(AUTO_PREFIX));
  } catch (e) {
    console.log("Не удалось прочитать", file, e.message);
    return [];
  }
}

const decodeBase64 = (t) => Buffer.from(t.replace(/\s+/g, ""), "base64").toString("utf8");

async function main() {
  console.log("=== BerkVPN build start ===" + (IS_LOCAL ? " [LOCAL]" : ""));
  const discovered = AUTO_SEARCH ? await discoverSubs() : [];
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

  for (const [i, cfg] of allConfigs.entries()) {
    try {
      const list = parse(await getUrl(cfg.url), decodeBase64);
      if (!list.length) {
        console.log(`[${i + 1}/${allConfigs.length}] EMPTY — ${cfg.url}`);
        continue;
      }
      cleanLists.push(list);
      cleanConfigs.push(cfg);
      report.push(`Подписка ${i + 1} (${cfg.name}): ${list.length}`);
      console.log(`[${i + 1}/${allConfigs.length}] OK ${list.length} — ${cfg.url}`);
    } catch (e) {
      if (i < SUBS.length) {
        report.push(`Подписка ${i + 1} (${cfg.name}): не загрузилась (${e.message})`);
        console.log(`[${i + 1}/${allConfigs.length}] FAIL ${e.message} — ${cfg.url}`);
      }
    }
  }

  if (IS_LOCAL) {
    const existing = readOutboundsFromFile(OUT_JSON);
    if (existing.length) {
      const seen = new Set();
      for (const list of cleanLists) for (const o of list) seen.add(dedupKey(o));
      const extra = existing.filter(o => !seen.has(dedupKey(o)));
      if (extra.length) {
        console.log(`Подмешано серверов из ${OUT_JSON}: ${extra.length}`);
        cleanLists.push(extra);
        cleanConfigs.push({
          url: OUT_JSON + " (merge)",
          name: "Merge from auto.json",
          limit: null,
          minPing: null,
          maxPing: null
        });
      }
    }
  }

  if (!IS_LOCAL) {
    const extraLocal = readOutboundsFromFile(LOCAL_EXTRA);
    if (extraLocal.length) {
      const extra = extraLocal;
      if (extra.length) {
        console.log(`Подмешано серверов из ${LOCAL_EXTRA}: ${extra.length}`);
        cleanLists.unshift(extra);
        cleanConfigs.unshift({ name: "Проверено на Mac", trusted: true });
      }
    }
  }

  const { profiles, report: buildReport } = await build(cleanLists, cleanConfigs);
  report.push("Параметры отбора:");
  report.push(...buildReport);

  if (IS_LOCAL && profiles) {
    const localOutbounds = profiles.slice(1).map(p => p.outbounds[0]).filter(Boolean);
    fs.writeFileSync(LOCAL_EXTRA, JSON.stringify(localOutbounds, null, 2));
    report.push(`local-extra.json: ${localOutbounds.length} серверов`);
  }

  const rawTxt = RAW_LINKS.map(l => l.url).join("\n");
  fs.writeFileSync("raw-links.txt", rawTxt);
  const rawJson = RAW_LINKS.map(l => ({
    name: l.name,
    url: l.url
  }));
  fs.writeFileSync("raw-links.json", JSON.stringify(rawJson, null, 2));
  report.push("raw-links.txt: " + RAW_LINKS.length + " ссылок");
  report.push("raw-links.json: " + RAW_LINKS.length + " записей");

  const rawProfiles = await loadRawProfiles();
  const all = profiles
    ? [profiles[0], ...rawProfiles, ...profiles.slice(1)]
    : rawProfiles;

  if (all.length) {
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

  console.log("=== report ===");
  console.log(report.join("\n"));
}

if (require.main === module) {
  main().catch(function (e) { console.error("FATAL:", e); process.exit(1); });
} else {
  module.exports = { parse, build, loadRawProfiles, readOutboundsFromFile, tcpPing, tlsPing, ensureXray, checkOne, isValidVless, limitFor, adaptiveMaxPing, discoverSubs };
}