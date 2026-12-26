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

// Подключаем готовые инструменты Node.js: файлы (fs), интернет (http, https), проверка связи (net, tls)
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
// Как устроена строка: url = адрес списка, name = название для отчёта,
// limit = сколько самых быстрых серверов брать из этого списка.
// Чтобы отключить источник, поставь // в начале его строки.
// Порядок важен: что выше, то раньше попадает в подписку.
const SUBS = [
  // --- БЕЛЫЕ СПИСКИ: когда на мобильном интернете открываются только "разрешённые" сайты ---
  { url: "https://raw.githubusercontent.com/igareck/vpn-configs-for-russia/main/Vless-Reality-White-Lists-Rus-Mobile.txt", name: "Белые: igareck mobile", limit: 20 },
  { url: "https://raw.githubusercontent.com/igareck/vpn-configs-for-russia/main/WHITE-CIDR-RU-all.txt", name: "Белые: igareck CIDR", limit: 20 },
  { url: "https://raw.githubusercontent.com/zieng2/wl/main/vless_universal.txt", name: "Белые: zieng2 universal", limit: 20 },
  { url: "https://raw.githubusercontent.com/zieng2/wl/main/vless_lite.txt", name: "Белые: zieng2 lite", limit: 20 },
  { url: "https://raw.githubusercontent.com/kilib1k/Sabkivpnfree/main/subscription.txt", name: "Белые: Sabkivpnfree", limit: 30 },
  { url: "https://raw.githubusercontent.com/whoahaow/rjsxrd/main/githubmirror/bypass/bypass-all.txt", name: "Белые: rjsxrd", limit: 40 },
  // --- ОБЫЧНЫЕ БЛОКИРОВКИ: домашний Wi-Fi ---
  { url: "https://raw.githubusercontent.com/igareck/vpn-configs-for-russia/main/BLACK_VLESS_RUS_mobile.txt", name: "igareck BLACK mobile", limit: 30 },
  { url: "https://raw.githubusercontent.com/igareck/vpn-configs-for-russia/main/BLACK_VLESS_RUS.txt", name: "igareck BLACK", limit: 30 },
  { url: "https://raw.githubusercontent.com/indelingDanil/MyAppVPN-subs/output/reality.txt", name: "MyAppVPN reality", limit: 20 },
  // --- твои прежние источники ---
  { url: "https://raw.githubusercontent.com/splatedk-web/vless-splate-configs-country/main/subscriptions/only_vless.txt", name: "Splate", limit: 15 },
  { url: "https://raw.githack.com/luxxuria/harvester/main/ping_tested.txt", name: "Harvester", limit: 15 },
  { url: "https://pozor.bond/sub/unlisted-vpn-free", name: "Pozor Unlisted", limit: 15 },
  { url: "https://pozor.bond/sub/8ka8lwpfuf8r", name: "Pozor 8ka8", limit: 15 },
  { url: "https://pozor.bond/sub/9jbdqalc2ut9", name: "Pozor 9jbd", limit: 15 },
  { url: "https://sub.vlessfo.ru/vlessforu/working_configs.txt", name: "VlessForu", limit: 15 },
];

// ============================================================
// ГОТОВЫЕ КОНФИГИ АВТОРОВ
// ============================================================
// Ссылки на готовые профили (сейчас пусто). Формат: { name: "...", url: "..." }
const RAW_LINKS = [

];

// ============================================================
// НАСТРОЙКИ (эти числа и названия можно менять)
// ============================================================
const SERVER_NAME = "🦅BerkVPN🦅";   // имя серверов в приложении
const RAW_NAME = "🎄BerkVPN-RAW🎄";  // имя готовых конфигов авторов
const AUTO_PREFIX = "АВТО";          // служебная метка серверов авто-выбора

const TOTAL_CAP = 150;        // максимум серверов в подписке (много = телефон тормозит)
const AUTO_CAP = 60;          // сколько из них участвует в профиле АВТО
const MIN_PING_FLOOR = 600;   // порог пинга никогда не строже этого, мс
const MAX_PING_CEIL = 1000;   // и никогда не мягче этого, мс
const PING_MULTIPLIER = 2.2;  // порог = средний пинг списка * это число
const CONCURRENCY = 100;       // сколько серверов проверять одновременно
const TLS_TIMEOUT = 5000;     // сколько ждать защищённое соединение, мс

// Настоящая проверка: через каждый сервер открываем тестовую страницу.
// Сервер, который пингуется, но не пускает в интернет, выбрасывается.
const REAL_CHECK = true;            // false = выключить
const TEST_URL = process.env.TEST_URL || "http://www.gstatic.com/generate_204";
const REAL_TIMEOUT = 8000;          // сколько ждать ответа, мс
const REAL_CONCURRENCY = 20;        // сколько проверять одновременно
const XRAY_VERSION = "v26.11.9";    // версия программы Xray, которой проверяем

// Автопоиск случайных списков на GitHub. Выключен: там неизвестно чьи серверы.
// Чтобы включить, замени false на true.
const AUTO_SEARCH = false;

// Российские сайты открываются напрямую, без VPN (банки, Госуслуги и т.п.)
const DIRECT_RULES = [
  { type: "field", domain: ["domain:ru", "domain:su", "domain:xn--p1ai"], outboundTag: "direct" },
  { type: "field", ip: ["geoip:private", "geoip:ru"], outboundTag: "direct" }
];

// Что искать на GitHub и какие файлы открывать (только при AUTO_SEARCH = true)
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

// Запрос к GitHub, ответ превращается из текста в данные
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

// Автопоиск: ищет репозитории и составляет список возможных файлов с серверами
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

// Если limit не задан: сколько серверов взять из списка такого размера
function limitFor(size) {
  if (size <= 10) return Math.max(1, Math.floor(size * 0.7));
  if (size <= 30) return Math.max(3, Math.floor(size * 0.5));
  if (size <= 100) return Math.max(6, Math.floor(size * 0.3));
  if (size <= 300) return Math.max(15, Math.floor(size * 0.2));
  if (size <= 800) return Math.min(120, Math.floor(size * 0.15));
  return Math.min(150, Math.floor(size * 0.12));
}

// Подбирает порог пинга по средней скорости списка
function adaptiveMaxPing(pings, floor = MIN_PING_FLOOR, ceil = MAX_PING_CEIL) {
  const vals = pings.filter(Number.isFinite).sort((a, b) => a - b);
  if (!vals.length) return ceil;
  const median = vals[Math.floor(vals.length / 2)];
  const raw = Math.round(median * PING_MULTIPLIER);
  return Math.max(floor, Math.min(ceil, raw));
}

// Достаёт флаг страны из названия сервера
function extractFlag(name) {
  if (!name) return "";
  const m = name.match(/[\u{1F1E6}-\u{1F1FF}]{2}/u);
  return m ? m[0] : "";
}

// Сервер в России? Такие не берём: через них заблокированное не откроется
function isRussianServer(o) {
  const tag = o.tag || "";
  if (tag.includes("🇷🇺")) return true;
  if (/(^|[^a-z])(ru|rus|russia|russian|рф|россия)([^a-z]|$)/i.test(tag)) return true;
  // SNI (сайт-маскировка) НЕ проверяем: для белых списков он часто российский
  const host = (o.settings?.vnext?.[0]?.address || "").toLowerCase();
  if (host.endsWith(".ru") || host.includes(".ru.")) return true;
  return false;
}

// Проверяет, что есть адрес, порт и ключ доступа
function isValidVless(o) {
  const v = o?.settings?.vnext?.[0];
  const u = v?.users?.[0];
  if (!v || !u) return false;
  if (!v.address || !v.port) return false;
  if (!u.id) return false;
  return true;
}

// Расшифровывает символы вида %20, не падая на битых
function safe(s) {
  try { return decodeURIComponent(s); } catch (e) { return s; }
}

// Разбирает одну ссылку vless://... на части (адрес, порт, тип защиты)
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

// Читает скачанную подписку: JSON, обычные ссылки или base64
function parse(text, decode) {
  text = text.trim();
  if (!text) return [];
  if (text[0] === "[" || text[0] === "{") {
    try {
      const data = JSON.parse(text);
      const arr = Array.isArray(data) ? data : [data];
      // название сервера (с флагом) лежит в remarks — переносим его в tag
      return arr.flatMap(c => (c.outbounds || [])
        .filter(o => o.protocol === "vless")
        .map(o => c.remarks ? { ...o, tag: c.remarks } : o));
    } catch (e) {
      return [];
    }
  }
  if (!text.includes("://")) text = decode(text);
  return text.split(/\r?\n/).map(fromLink).filter(Boolean);
}

// Адрес и порт сервера
function getHostPort(o) {
  const v = o.settings?.vnext?.[0];
  if (v) return { host: v.address, port: v.port };
  return null;
}

// "Отпечаток" сервера, чтобы не брать повторы
function dedupKey(o) {
  const v = o.settings?.vnext?.[0];
  const u = v?.users?.[0];
  if (!v || !u) return null;
  return `${v.address}:${v.port}:${u.id}`;
}

// Пинг: за сколько миллисекунд открывается соединение (Infinity = никак)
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

// Проверка, что проходит защищённое (TLS) соединение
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

// Пингует много серверов сразу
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

// То же для TLS-проверки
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

// Находит программу Xray; при первом запуске скачивает её в домашнюю папку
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

// Ждёт, пока Xray откроет локальный порт
async function waitPort(port) {
  for (let i = 0; i < 30; i++) {
    if (Number.isFinite(await tcpPing("127.0.0.1", port, 200))) return true;
    await new Promise(r => setTimeout(r, 100));
  }
  return false;
}

// Открывает тестовую страницу через локальный порт Xray. true = интернет есть
function requestViaProxy(port) {
  return new Promise((resolve) => {
    const req = http.request({
      host: "127.0.0.1", port, path: TEST_URL,
      headers: { Host: new URL(TEST_URL).host }
    }, (res) => { res.resume(); finish(res.statusCode === 204); });
    const timer = setTimeout(() => finish(false), REAL_TIMEOUT);
    function finish(ok) { clearTimeout(timer); req.destroy(); resolve(ok); }
    req.on("error", () => finish(false));
    req.end();
  });
}

// Проверяет один сервер: запускает Xray с ним и пробует выйти в интернет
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
    return (await waitPort(port)) && (await requestViaProxy(port));
  } finally {
    child.kill("SIGKILL");
    await closed;
  }
}

// Проверяет все серверы и возвращает только живые.
// Если проверить нечем, возвращает null (тогда работает старый отбор по пингу).
async function realCheck(items) {
  const xray = ensureXray();
  if (!xray) return null;
  console.log("Настоящая проверка серверов:", items.length, "(несколько минут)");
  const alive = new Set();
  let idx = 0, done = 0;
  async function worker(n) {
    while (idx < items.length) {
      const o = items[idx++];
      if (await checkOne(xray, o, 21000 + n)) alive.add(dedupKey(o));
      if (++done % 50 === 0 || done === items.length) {
        console.log(`  проверено ${done}/${items.length}, живых ${alive.size}`);
      }
    }
  }
  await Promise.all(Array.from({ length: REAL_CONCURRENCY }, (_, n) => worker(n)));
  return alive;
}

// Локальные порты, через которые приложение на устройстве подключается к VPN
function inbounds() {
  return [
    { tag: "socks", listen: "127.0.0.1", port: 10808, protocol: "socks", settings: { udp: true } },
    { tag: "http", listen: "127.0.0.1", port: 10809, protocol: "http", settings: {} }
  ];
}

// ГЛАВНЫЙ ОТБОР: убрать повторы и мусор, проверить, взять быстрые, оформить профили
async function build(lists, subConfigs) {
  const seen = new Set(), candidates = [];
  for (const list of lists) {
  for (const o of list) {
    const key = dedupKey(o);
    if (!key || seen.has(key) || isRussianServer(o) || !isValidVless(o)) continue;
    if (!extractFlag(o.tag || "")) continue; // отсев серверов без флага
    seen.add(key);
    candidates.push(o);
  }
}
  if (!candidates.length) return { profiles: null, report: ["кандидатов нет"] };

  // Проверяем всех кандидатов
  const pings = await pingInBatches(candidates, MAX_PING_CEIL + 200);
  const tlsOk = await tlsCheckInBatches(candidates);

  // Серверы, проверенные на Mac (на GitHub их не перепроверяем)
  const trusted = new Set();
  lists.forEach((list, li) => {
    if (subConfigs[li].trusted) list.forEach(o => trusted.add(dedupKey(o)));
  });

  // Настоящая проверка тех, кто прошёл пинг и TLS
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

  // Из каждого списка берём самые быстрые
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
      if (!cfg.trusted && (!Number.isFinite(ms) || ms > maxPing)) continue;
      if (!cfg.trusted && (!Number.isFinite(tms) || tms > TLS_TIMEOUT)) continue;
      if (!cfg.trusted && (alive && !alive.has(key))) continue; // не пустил в интернет
      // не брать повторы, в том числе внутри одного списка
      if (pickedKeys.has(key) || local.some(x => x.key === key)) continue;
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

  // Переименовываем: BerkVPN 
  //  номер флаг
  const proxies = picked.map((o, i) => {
    const flag = extractFlag(o.tag || "");
    const num = String(i + 1).padStart(2, "0");
    return { ...o, tag: `${SERVER_NAME} | ${num}${flag ? " " + flag : ""}` };
  });

  const autoOutbounds = proxies.slice(0, AUTO_CAP).map((o, i) => ({
    ...JSON.parse(JSON.stringify(o)),
    tag: `${AUTO_PREFIX}${String(i + 1).padStart(2, "0")}`
  }));

  // Профиль АВТО: приложение само выбирает сервер с меньшим пингом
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

  // Отдельный профиль на каждый сервер (для ручного выбора)
  const singleProfiles = proxies.map((o) => ({
    remarks: o.tag,
    log: { loglevel: "warning" },
    inbounds: inbounds(),
    outbounds: [o, { tag: "direct", protocol: "freedom" }],
    routing: { domainStrategy: "IPIfNonMatch", rules: [...DIRECT_RULES, { type: "field", network: "tcp,udp", outboundTag: o.tag }] }
  }));

  return { profiles: [autoProfile].concat(singleProfiles), report };
}

// Обратно собирает ссылку vless:// для файла auto.txt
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

// Скачивает страницу по адресу (ждёт не дольше 30 секунд)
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

// Загружает готовые профили из RAW_LINKS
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

// Читает серверы из наших файлов auto.json и local-extra.json
function readOutboundsFromFile(file) {
  if (!fs.existsSync(file)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    const arr = Array.isArray(data) ? data : [data];
    return arr.flatMap(c => c.outbounds || [c])
      .filter(o => o.protocol === "vless" && !(o.tag || "").startsWith(AUTO_PREFIX));
  } catch (e) {
    console.log("Не удалось прочитать", file, e.message);
    return [];
  }
}

// Расшифровка base64
const decodeBase64 = (t) => Buffer.from(t.replace(/\s+/g, ""), "base64").toString("utf8");

// ПОРЯДОК РАБОТЫ всей сборки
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

  // Сюда складываем скачанные списки и отчёт
  const cleanLists = [];
  const cleanConfigs = [];
  const report = [];

  // Скачиваем подписки по очереди; сломанная не останавливает сборку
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

  // В локальном режиме подмешиваем текущий auto.json (GitHub-сборка).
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

  // В обычном режиме (GitHub Actions) подмешиваем local-extra.json.
  if (!IS_LOCAL) {
    const extraLocal = readOutboundsFromFile(LOCAL_EXTRA);
    if (extraLocal.length) {
      const extra = extraLocal;
      if (extra.length) {
        console.log(`Подмешано серверов из ${LOCAL_EXTRA}: ${extra.length}`);
        // unshift = поставить в начало очереди
        cleanLists.unshift(extra);
        // trusted = уже проверены на Mac: берём все и заново не проверяем
        cleanConfigs.unshift({ name: "Проверено на Mac", trusted: true });
      }
    }
  }

  // Отбор серверов
  const { profiles, report: buildReport } = await build(cleanLists, cleanConfigs);
  report.push("Параметры отбора:");
  report.push(...buildReport);

  if (IS_LOCAL && profiles) {
    const localOutbounds = profiles.slice(1).map(p => p.outbounds[0]).filter(Boolean);
    fs.writeFileSync(LOCAL_EXTRA, JSON.stringify(localOutbounds, null, 2));
    report.push(`local-extra.json: ${localOutbounds.length} серверов`);
  }

  // Записываем список RAW-ссылок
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

  // Записываем auto.json (если серверов нет, старый файл остаётся)
  if (all.length) {
    fs.writeFileSync(OUT_JSON, JSON.stringify(all));
    report.push(`Профилей в ${OUT_JSON}: ${all.length} (из них RAW: ${rawProfiles.length})`);
  } else {
    report.push("Серверы не найдены");
  }

  // Записываем auto.txt: заголовок, объявление и ссылки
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

// Запуск программы
if (require.main === module) {
  main().catch(function (e) { console.error("FATAL:", e); process.exit(1); });
} else {
  module.exports = { parse, build, loadRawProfiles, readOutboundsFromFile, tcpPing, tlsPing, ensureXray, checkOne, isValidVless, limitFor, adaptiveMaxPing, discoverSubs };
}