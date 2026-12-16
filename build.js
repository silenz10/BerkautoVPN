// build.js — собирает "Авто"-конфиг (Xray JSON) из бесплатных подписок.
// Двухступенчатый фильтр: TCP ≤300 мс → проверка через локальный Xray ≤800 мс.

const fs = require('fs');
const https = require('https');
const http = require('http');
const net = require('net');
const { spawn, execFileSync } = require('child_process');
const os = require('os');
const path = require('path');

const SUBS = [
  "https://raw.githubusercontent.com/rvvg/proxy-subs/main/subs/top100.json",
  "https://pozor.bond/sub/unlisted-vpn-free",
  "https://sub.vlessfo.ru/vlessforu/working_configs.txt",
];
const PER_SUB = 5;         // серверов из каждой подписки после всех проверок
const TCP_MAX = 300;       // мс, грубый TCP-фильтр
const XRAY_MAX = 800;      // мс, реальный пинг через прокси
const MAX_XRAY_TESTS = 40; // максимум кандидатов на Xray-проверку
const TEST_URL = "https://www.gstatic.com/generate_204";

function fromLink(link) {
  const m = link.trim().match(/^vless:\/\/([^@]+)@(\[[^\]]+\]|[^:\/?#]+):(\d+)\/?(?:\?([^#]*))?(?:#(.*))?$/);
  if (!m) return null;
  const [, id, host, port, query = "", name = ""] = m;
  const q = {};
  for (const pair of query.split("&")) {
    const [k, ...v] = pair.split("=");
    q[k] = safe(v.join("="));
  }
  const netw = q.type || "tcp", sec = q.security || "none";
  const user = { id, encryption: q.encryption || "none" };
  if (q.flow) user.flow = q.flow;
  const ss = { network: netw, security: sec };
  if (sec === "tls" || sec === "reality") {
    const t = { serverName: q.sni || host, fingerprint: q.fp || "chrome" };
    if (sec === "reality") Object.assign(t, { publicKey: q.pbk || "", shortId: q.sid || "" });
    else if (q.alpn) t.alpn = q.alpn.split(",");
    ss[sec + "Settings"] = t;
  }
  if (netw === "grpc") ss.grpcSettings = { serviceName: q.serviceName || "" };
  if (netw === "ws" || netw === "xhttp") {
    ss[netw + "Settings"] = { path: q.path || "/", host: q.host || "" };
    if (netw === "xhttp" && q.mode) ss.xhttpSettings.mode = q.mode;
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
  if (text[0] === "[" || text[0] === "{") {
    const data = JSON.parse(text);
    return [].concat(data).flatMap(c => c.outbounds || [])
      .filter(o => ["vless", "vmess", "trojan", "shadowsocks"].includes(o.protocol));
  }
  if (!text.includes("://")) text = decode(text);
  return text.split(/\r?\n/).map(fromLink).filter(Boolean);
}

function getHostPort(o) {
  const s = o.settings || {};
  const v = s.vnext?.[0];
  const sv = s.servers?.[0];
  if (v) return { host: v.address, port: v.port };
  if (sv) return { host: sv.address, port: sv.port };
  return null;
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

async function pingInBatches(items, limit, concurrency) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      const hp = getHostPort(items[i]);
      if (!hp) {
        results[i] = Infinity;
        continue;
      }
      results[i] = await tcpPing(hp.host, hp.port, limit);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, worker)
  );
  return results;
}

// --- Xray-проверка одного outbound ---

function runXrayTest(outbound, port, timeoutMs) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "xray-"));
  const cfgPath = path.join(tmpDir, "config.json");
  const cfg = {
    log: { loglevel: "error" },
    inbounds: [{
      listen: "127.0.0.1",
      port,
      protocol: "socks",
      tag: "socks",
      settings: { udp: false }
    }],
    outbounds: [outbound]
  };
  fs.writeFileSync(cfgPath, JSON.stringify(cfg));

  return new Promise((resolve) => {
    const child = spawn("xray", ["run", "-c", cfgPath], { stdio: "ignore" });
    const start = Date.now();
    let finished = false;

    const cleanup = (ms) => {
      if (finished) return;
      finished = true;
      try { child.kill("SIGKILL"); } catch {}
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
      resolve(ms);
    };

    const killer = setTimeout(() => cleanup(Infinity), timeoutMs + 1500);

    // ждём, пока socks-порт начнёт принимать соединения
    const waitPort = setInterval(async () => {
      if (finished) return clearInterval(waitPort);
      try {
        const ms = await new Promise((res) => {
          const s = net.connect({ host: "127.0.0.1", port }, () => {
            try { s.destroy(); } catch {}
            res(Date.now() - start);
          });
          s.setTimeout(200);
          s.on("timeout", () => { try { s.destroy(); } catch {} res(Infinity); });
          s.on("error", () => { try { s.destroy(); } catch {} res(Infinity); });
        });
        if (ms === Infinity) return;
        clearInterval(waitPort);
        try {
          const t = execFileSync("curl", [
            "-s", "-o", "/dev/null",
            "-w", "%{time_total}",
            "--socks5-hostname", `127.0.0.1:${port}`,
            "--max-time", String(Math.ceil(timeoutMs / 1000)),
            TEST_URL
          ], { encoding: "utf8", timeout: timeoutMs + 1000 }).trim();
          const sec = parseFloat(t);
          const total = isNaN(sec) ? Infinity : Date.now() - start;
          clearTimeout(killer);
          cleanup(total);
        } catch {
          clearTimeout(killer);
          cleanup(Infinity);
        }
      } catch {}
    }, 150);
  });
}

async function xrayCheck(items, maxTests) {
  const out = new Array(items.length).fill(Infinity);
  const limit = Math.min(items.length, maxTests);
  let basePort = 20000;
  for (let i = 0; i < limit; i++) {
    const ms = await runXrayTest(items[i], basePort++, XRAY_MAX + 700);
    out[i] = ms;
  }
  return out;
}

async function build(lists) {
  const seen = new Set(), candidates = [];
  for (const list of lists) {
    for (const o of list) {
      const key = JSON.stringify({ ...o, tag: undefined });
      if (seen.has(key) || /🇷🇺/.test(o.tag || "")) continue;
      seen.add(key);
      candidates.push(o);
    }
  }
  if (!candidates.length) return null;

  // 1) грубый TCP-фильтр
  const tcp = await pingInBatches(candidates, TCP_MAX + 50, 30);
  const tcpPass = [];
  for (let i = 0; i < candidates.length; i++) {
    if (tcp[i] <= TCP_MAX) tcpPass.push(candidates[i]);
  }
  if (!tcpPass.length) return null;

  // 2) реальная проверка через Xray (первые MAX_XRAY_TESTS)
  const xrayMs = await xrayCheck(tcpPass, MAX_XRAY_TESTS);

  // 3) отбираем ≤ XRAY_MAX, по PER_SUB на подписку
  const perSubCount = new Array(lists.length).fill(0);
  const picked = [];
  for (let li = 0; li < lists.length; li++) {
    for (const o of lists[li]) {
      const key = JSON.stringify({ ...o, tag: undefined });
      const idx = tcpPass.findIndex(
        c => JSON.stringify({ ...c, tag: undefined }) === key
      );
      if (idx < 0) continue;
      if (perSubCount[li] >= PER_SUB) break;
      if (xrayMs[idx] > XRAY_MAX) continue;
      if (picked.some(p => JSON.stringify({ ...p, tag: undefined }) === key)) continue;
      picked.push(o);
      perSubCount[li]++;
    }
  }

  if (!picked.length) return null;

  const proxies = picked.map((o, i) => ({
    ...o,
    tag: "Авто-" + String(i + 1).padStart(2, "0")
  }));

  return {
    remarks: "ZZZZZZALUPA 🦅 сосал раз " + proxies.length,
    log: { loglevel: "warning" },
    inbounds: [{
      listen: "127.0.0.1",
      port: 10808,
      protocol: "socks",
      tag: "socks",
      settings: { udp: true },
      sniffing: { enabled: true, destOverride: ["http", "tls"] }
    }],
    outbounds: proxies.concat({ protocol: "freedom", tag: "direct" }),
    burstObservatory: {
      subjectSelector: ["Авто-"],
      pingConfig: {
        destination: TEST_URL,
        interval: "2m",
        sampling: 2,
        timeout: "5s"
      }
    },
    routing: {
      balancers: [{
        tag: "pool",
        selector: ["Авто-"],
        strategy: { type: "leastPing" }
      }],
      rules: [
        { type: "field", outboundTag: "direct", domain: ["regexp:\\.(ru|su|xn--p1ai)$"] },
        { type: "field", balancerTag: "pool", network: "tcp,udp" }
      ]
    }
  };
}

// ==== Node.js-обвязка ====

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
  const config = await build(lists);
  if (config) {
    fs.writeFileSync("auto.json", JSON.stringify(config));
    report.push("Записано серверов: " + (config.outbounds.length - 2));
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
