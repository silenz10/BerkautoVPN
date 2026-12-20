const fs = require('fs');
const https = require('https');
const http = require('http');
const net = require('net');
const tls = require('tls');

const SUBS = [
  // приоритетные (РФ / проверенные)
  "https://pozor.bond/sub/9jbdqalc2ut9",
  "https://pozor.bond/sub/unlisted-vpn-free",
  "https://sub.vlessfo.ru/vlessforu/working_configs.txt",
  "https://raw.githubusercontent.com/grisha-seleznev/free-vless-keys-russia/main/sub.txt",
  "https://raw.githubusercontent.com/igareck/vpn-configs-for-russia/refs/heads/main/BLACK_VLESS_RUS.txt",
  "https://raw.githubusercontent.com/splatedk-web/vless-splate-configs-country/refs/heads/main/subscriptions/only_vless.txt",
  // проверенные новые
  "https://raw.githubusercontent.com/0xRadikal/Free-v2ray-Configs/main/verified/configs_base64.txt",
  "https://raw.githubusercontent.com/4n0nymou3/multi-proxy-config-fetcher/refs/heads/main/configs/proxy_configs.txt",
  "https://raw.githubusercontent.com/SoliSpirit/v2ray-configs/refs/heads/main/Protocols/vless.txt",
  // старые (малый лимит)
  "https://raw.githubusercontent.com/Buffetbarko/Universal-Proxy-Config-Parser-/main/whitelist_vpn.txt",
  "https://havenvpn.vercel.app/api/sub?type=auto",
  "https://havenvpn.vercel.app/api/sub?type=manual",
  "https://raw.githack.com/luxxuria/harvester/main/ping_tested.txt",
];

const PROVIDER_PREFIX = "🦅BerkVPN🦅";
const SERVER_NAME = "🦅BerkVPN🦅";
const AUTO_PREFIX = "АВТО";
const PER_SUB = [20, 20, 20, 20, 20, 20, 10, 8, 6, 4, 4, 4, 4];
const MAX_PING = 700;
const CONCURRENCY = 60;
const TLS_TIMEOUT = 5000;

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
    const data = JSON.parse(text);
    return [].concat(data).flatMap(c => c.outbounds || [])
      .filter(o => o.protocol === "vless");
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
    const opts = {
      host,
      port,
      rejectUnauthorized: false,
      timeout
    };
    if (!isIp && sni) {
      opts.servername = sni;
    }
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
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker)
  );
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
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker)
  );
  return results;
}

function inbounds() {
  return [
    { tag: "socks", listen: "127.0.0.1", port: 10808, protocol: "socks", settings: { udp: true } },
    { tag: "http", listen: "127.0.0.1", port: 10809, protocol: "http", settings: {} }
  ];
}

async function build(lists) {
  const seen = new Set(), candidates = [];
  for (const list of lists) {
    for (const o of list) {
      const key = dedupKey(o);
      if (!key || seen.has(key) || isRussianServer(o) || !isValidVless(o)) continue;
      seen.add(key);
      candidates.push(o);
    }
  }
  if (!candidates.length) return null;

  const pings = await pingInBatches(candidates, MAX_PING + 100);
  const tlsOk = await tlsCheckInBatches(candidates);

  const picked = [];
  for (let li = 0; li < lists.length; li++) {
    const limit = PER_SUB[li] ?? 0;
    if (!limit) continue;
    const local = [];
    for (const o of lists[li]) {
      const key = dedupKey(o);
      if (!key) continue;
      const idx = candidates.findIndex(c => dedupKey(c) === key);
      if (idx < 0) continue;
      const ms = pings[idx];
      const tms = tlsOk[idx];
      if (!Number.isFinite(ms) || ms > MAX_PING) continue;
      if (!Number.isFinite(tms) || tms > TLS_TIMEOUT) continue;
      if (picked.some(p => dedupKey(p) === key)) continue;
      local.push({ o, ms });
    }
    local.sort((a, b) => a.ms - b.ms);
    for (const { o } of local.slice(0, limit)) picked.push(o);
  }

  if (!picked.length) return null;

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
        interval: "2m",
        sampling: 2,
        timeout: "5s"
      }
    },
    routing: {
      balancers: [{
        tag: "pool",
        selector: [AUTO_PREFIX],
        strategy: { type: "leastPing" }
      }],
      rules: [{ type: "field", network: "tcp,udp", balancerTag: "pool" }]
    }
  };

  const singleProfiles = proxies.map((o) => ({
    remarks: o.tag,
    log: { loglevel: "warning" },
    inbounds: inbounds(),
    outbounds: [o],
    routing: {
      rules: [{ type: "field", network: "tcp,udp", outboundTag: o.tag }]
    }
  }));

  return [autoProfile].concat(singleProfiles);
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
    const req = mod.get(
      url,
      { headers: { "User-Agent": "v2rayNG" } },
      function (res) {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) return reject(new Error("too many redirects"));
          return resolve(
            getUrl(new URL(res.headers.location, url).href, redirectsLeft - 1)
          );
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error("HTTP " + res.statusCode));
        }
        const chunks = [];
        res.on("data", function (c) { chunks.push(c); });
        res.on("end", function () {
          resolve(Buffer.concat(chunks).toString("utf8"));
        });
      }
    );
    req.setTimeout(30000, function () { req.destroy(new Error("timeout")); });
    req.on("error", reject);
  });
}

const decodeBase64 = (t) =>
  Buffer.from(t.replace(/\s+/g, ""), "base64").toString("utf8");

async function main() {
  const lists = [], report = [];
  for (const [i, url] of SUBS.entries()) {
    try {
      const list = parse(await getUrl(url), decodeBase64);
      lists.push(list);
      report.push("Подписка " + (i + 1) + ": " + list.length);
    } catch (e) {
      lists.push([]);
      report.push("Подписка " + (i + 1) + ": не загрузилась (" + e.message + ")");
    }
  }

  const profiles = await build(lists);
  if (profiles) {
    const isLocal = process.argv.includes("--local");

    let all = profiles.slice();

    if (fs.existsSync("auto-local.json")) {
      try {
        const localArr = JSON.parse(fs.readFileSync("auto-local.json", "utf8"));
        if (Array.isArray(localArr)) {
          const seenRemarks = new Set(all.map(p => p.remarks || ""));
          for (const p of localArr) {
            const t = p.remarks || "";
            if (seenRemarks.has(t)) continue;
            seenRemarks.add(t);
            all.push(p);
          }
        }
      } catch (e) {}
    }

    fs.writeFileSync("auto.json", JSON.stringify(all));

    const title = Buffer.from("🦅BerkVPN🦅", "utf8").toString("base64");
    const links = all.slice(1).map(p => toVlessLink(p.outbounds[0])).filter(Boolean);
    const txt = [
      `#profile-title: base64:${title}`,
      `#profile-update-interval: 1`,
      `#support-url: https://t.me/`,
      ...links
    ].join("\n");
    fs.writeFileSync("auto.txt", txt);

    if (isLocal) {
      fs.writeFileSync("auto-local.json", JSON.stringify(profiles));
      const localLinks = profiles.slice(1).map(p => toVlessLink(p.outbounds[0])).filter(Boolean);
      const localTxt = [
        `#profile-title: base64:${title}`,
        `#profile-update-interval: 1`,
        `#support-url: https://t.me/`,
        ...localLinks
      ].join("\n");
      fs.writeFileSync("auto-local.txt", localTxt);
    }

    report.push("Профилей: " + all.length + " (1 AUTO + " + (all.length - 1) + " серверов)");
    report.push("Файлы: auto.json, auto.txt" + (isLocal ? ", auto-local.json, auto-local.txt" : ""));
  } else {
    report.push("Серверы не найдены");
  }

  console.log(report.join("\n"));
}

if (require.main === module) {
  main().catch(function (e) { console.error(e); process.exit(1); });
} else {
  module.exports = { parse, build, tcpPing, tlsPing, isValidVless };
}