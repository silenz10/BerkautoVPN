const fs = require('fs');
const https = require('https');
const http = require('http');
const net = require('net');

const SUBS = [
  "https://pozor.bond/sub/unlisted-vpn-free",
  "https://sub.vlessfo.ru/vlessforu/working_configs.txt",
  "https://raw.githubusercontent.com/s0ulcoil/HavenVPN/refs/heads/main/Haven",
  "https://raw.githubusercontent.com/Buffetbarko/Universal-Proxy-Config-Parser-/main/whitelist_vpn.txt",
  "https://raw.githubusercontent.com/grisha-seleznev/free-vless-keys-russia/main/sub.txt",
];

const PROVIDER_PREFIX = "🦅Какал стоя раз";
const SERVER_NAME = "🦅BerkVPN🦅";
const AUTO_PREFIX = "АВТО";
const PER_SUB = [6, 6, 8, 15, 5]; // 6 + 6 + 8 + 15 + 5 = до 40 серверов
const MAX_PING = 1500;
const CONCURRENCY = 80;

// Вытаскиваем первый флаг-эмодзи (пару региональных индикаторов) из имени
function extractFlag(name) {
  if (!name) return "";
  const m = name.match(/[\u{1F1E6}-\u{1F1FF}]{2}/u);
  return m ? m[0] : "";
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
  const user = { id, encryption: q.encryption || "none" };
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

function safe(s) {
  try { return decodeURIComponent(s); } catch (e) { return s; }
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
      if (!key || seen.has(key) || /🇷🇺/.test(o.tag || "")) continue;
      seen.add(key);
      candidates.push(o);
    }
  }
  if (!candidates.length) return null;

  const pings = await pingInBatches(candidates, MAX_PING + 100);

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
      // Жёсткий отсев для ВСЕХ подписок: только живые и в пределах MAX_PING
      if (!Number.isFinite(ms) || ms > MAX_PING) continue;
      if (picked.some(p => dedupKey(p) === key)) continue;
      local.push({ o, ms });
    }
    local.sort((a, b) => a.ms - b.ms);
    for (const { o } of local.slice(0, limit)) {
      picked.push(o);
    }
  }

  if (!picked.length) return null;

  const proxies = picked.map((o, i) => {
    const flag = extractFlag(o.tag || "");
    const num = String(i + 1).padStart(2, "0");
    return {
      ...o,
      tag: `${SERVER_NAME} | ${num}${flag ? " " + flag : ""}`
    };
  });

  const autoOutbounds = proxies.map((o, i) => ({
    ...JSON.parse(JSON.stringify(o)),
    tag: `${AUTO_PREFIX}${String(i + 1).padStart(2, "0")}`
  }));

  const autoProfile = {
    remarks: `🤖АВТОКончил ${proxies.length} какашек`,
    meta: { serverDescription: `Самый секс для бездарного из ${proxies.length} какашек` },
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
    fs.writeFileSync("auto.json", JSON.stringify(profiles));
    report.push("Профилей: " + profiles.length + " (1 AUTO + " + (profiles.length - 1) + " серверов)");
  } else {
    report.push("Серверы не найдены");
  }

  console.log(report.join("\n"));
}

if (require.main === module) {
  main().catch(function (e) { console.error(e); process.exit(1); });
} else {
  module.exports = { parse, build, tcpPing };
}
