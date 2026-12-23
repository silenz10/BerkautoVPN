const fs = require('fs');
const https = require('https');
const http = require('http');
const net = require('net');
const tls = require('tls');

// ============================================================
// ПОДПИСКИ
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
  // --- RAW JSON (не раскрываем, сохраняем как отдельные файлы) ---
  {
    url: "https://raw.githubusercontent.com/novavpnfree/Nova-vpn/refs/heads/main/%F0%9F%8E%84NOVA%20VPN%20BS%20AUTO%F0%9F%8E%84",
    name: "NOVA VPN BS AUTO",
    raw: true,
  },
  {
    url: "https://raw.githack.com/igareck/vpn-configs-for-russia/main/Export/Happ/RU_DIRECT/BLACK_SS%2BAll_RUS_Happ_rudirect.json",
    name: "Igarack Black SS+All",
    raw: true,
  },
  {
    url: "https://raw.githack.com/igareck/vpn-configs-for-russia/main/Export/Happ/RU_DIRECT/BLACK_VLESS_RUS_Happ_rudirect.json",
    name: "Igarack Black VLESS",
    raw: true,
  },
  {
    url: "https://raw.githack.com/igareck/vpn-configs-for-russia/main/Export/Happ/RU_DIRECT/BLACK_VLESS_RUS_mobile_Happ_rudirect.json",
    name: "Igarack Black VLESS Mobile",
    raw: true,
  },
  {
    url: "https://bitbucket.org/igareck/vpn-configs-for-russia/raw/main/Export/Happ/GLOBAL/WHITE-CIDR-RU-all-Happ-global.json",
    name: "Igarack White CIDR",
    raw: true,
  },
];

const SERVER_NAME = "🦅BerkVPN🦅";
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

function extractFlag(name) {
  if (!name) return "";
  const m = name.match(/[\u{1F1E6}-\u{1F1FF}]{2}/u);
  return m ? m[0] : "";
}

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

function isValidVless(o) {
  const v = o?.settings?.vnext?.[0];
  const u = v?.users?.[0];
  if (!v || !u) return false;
  if (!v.address || !v.port) return false;
  if (!u.id) return false;
  return true;
}

function safe(s) {
  try { return decodeURIComponent(s); } catch (e) { return s; }
}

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
        address: host.replace(/[\[\]]/g, ""),
        port: Number(port),
        users: [user]
      }]
    }
  };
}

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

function dedupKey(o) {
  const v = o.settings?.vnext?.[0];
  const u = v?.users?.[0];
  if (!v || !u) return null;
  return `${v.address}:${v.port}:${u.id}`;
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
      seen.add(key);
      candidates.push(o);
    }
  }
  if (!candidates.length) return { profiles: null, report: ["кандидатов нет"] };

  const pings = await pingInBatches(candidates, MAX_PING_CEIL + 200);
  const tlsOk = await tlsCheckInBatches(candidates);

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

  const proxies = picked.map((o, i) => {
    const flag = extractFlag(o.tag || "");
    const num = String(i + 1).padStart(2, "0");
    return { ...o, tag: `${SERVER_NAME} | ${num}${flag ? " " + flag : ""}` };
  });

  const autoOutbounds = proxies.map((o, i) => ({
    ...JSON.parse(JSON.stringify(o)),
    tag: `${AUTO_PREFIX}${String(i + 1).padStart(2, "0")}`
  }));

  const autoProfile = {
    remarks: "💻BerkVPN - АВТО💻",
    meta: { serverDescription: `Поцелуй в щёчку ${proxies.length} раз💕` },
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

const decodeBase64 = (t) => Buffer.from(t.replace(/\s+/g, ""), "base64").toString("utf8");

async function main() {
  console.log("=== BerkVPN build start ===");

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
  let rawIndex = 0;

  for (const [i, cfg] of allConfigs.entries()) {
    try {
      const text = await getUrl(cfg.url);

      if (cfg.raw) {
        rawIndex++;
        const icon = "🎄";
        const safeName = cfg.name.replace(/[^\wа-яА-ЯёЁ\-]+/g, "-").slice(0, 40);
        const fileName = `${icon}RAW-${rawIndex}-${safeName}.json`;
        let out = text;
        try {
          const obj = JSON.parse(text);
          obj.remarks = `${icon}BerkVPN - АВТО${icon}`;
          out = JSON.stringify(obj, null, 2);
        } catch {}
        fs.writeFileSync(fileName, out);
        report.push(`Подписка ${i + 1} (${cfg.name}): сохранено как ${fileName}`);
        console.log(`  [${i + 1}/${allConfigs.length}] RAW -> ${fileName}`);
        continue;
      }

      const list = parse(text, decodeBase64);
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

  if (profiles) {
    fs.writeFileSync("auto.json", JSON.stringify(profiles));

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

    report.push("auto.txt строк: " + txt.split("\n").length + ", первые 4:");
    report.push(txt.split("\n").slice(0, 4).join("\n"));
    report.push("Профилей: " + profiles.length + " (1 AUTO + " + (profiles.length - 1) + " серверов)");
  } else {
    report.push("Серверы не найдены");
  }

  console.log("=== report ===");
  console.log(report.join("\n"));
}

if (require.main === module) {
  main().catch(function (e) { console.error("FATAL:", e); process.exit(1); });
} else {
  module.exports = { parse, build, tcpPing, tlsPing, isValidVless, limitFor, adaptiveMaxPing, discoverSubs };
}
