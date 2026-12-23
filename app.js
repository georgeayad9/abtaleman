import { ConvexClient } from "https://esm.sh/convex@1.17.4/browser";
import { anyApi } from "https://esm.sh/convex@1.17.4/server";
import { CONVEX_URL } from "./config.js";
import { SEASONS, seasonFor, setFx, ornamentEl } from "./seasons.js";

const api = anyApi;
const root = document.getElementById("app");
const fmt = (n) => Number(n).toLocaleString("ar-EG", { useGrouping: false });

/* ---------- أدوات صغيرة ---------- */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const k in attrs) {
      const v = attrs[k];
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "checked" || k === "value" || k === "hidden" || k === "selected") el[k] = v;
      else if (v === true) el.setAttribute(k, "");
      else if (v !== false && v != null) el.setAttribute(k, v);
    }
  }
  for (const c of kids) {
    if (c == null || c === false) continue;
    el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  }
  return el;
}
const norm = (s) => s.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
function parseTasks(text) {
  const ok = [], bad = [];
  text.split(/\r?\n/).forEach((line) => {
    const raw = line.trim();
    if (!raw) return;
    const m = norm(raw).match(/^(.*?)[\s\-–—:،,|=]*(\d{1,4})\s*(?:درجة|درجات|نقطة|نقاط|نقط)?\s*$/);
    if (!m || !raw.slice(0, m[1].length).trim()) bad.push(raw);
    else ok.push({ title: raw.slice(0, m[1].length).trim(), points: parseInt(m[2], 10) });
  });
  return { ok, bad };
}
function toLocalInput(ms) {
  if (!ms) return "";
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}
function cdText(dl) {
  if (!dl) return "لسه ما اتحددش";
  const ms = dl - Date.now();
  if (ms <= 0) return "المسابقة خلصت";
  const d = Math.floor(ms / 864e5), hh = Math.floor((ms % 864e5) / 36e5), m = Math.floor((ms % 36e5) / 6e4);
  return `${fmt(d)} يوم و${fmt(hh)} ساعة و${fmt(m)} دقيقة`;
}
function ago(at) {
  const s = Math.max(0, (Date.now() - at) / 1000);
  if (s < 90) return "دلوقتي";
  const m = Math.round(s / 60);
  if (m < 60) return `من ${fmt(m)} دقيقة`;
  const hr = Math.round(m / 60);
  if (hr < 24) return `من ${fmt(hr)} ساعة`;
  return `من ${fmt(Math.round(hr / 24))} يوم`;
}
const todayAr = () => new Date().toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric" });
function errMsg(e) {
  return e && typeof e.data === "string" ? e.data : "حصلت مشكلة، جرّب تاني";
}
function toast(msg, bad) {
  const t = h("div", { class: "toast" + (bad ? " bad" : ""), role: "status", text: msg });
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

/* ---------- الحالة ---------- */
let client = null, data = null, loadErr = false;
let session = null;
try { session = JSON.parse(localStorage.getItem("lb_session") || "null"); } catch (e) { session = null; }
let role, servantCode = null;
let hsel = null, hq = "", sheetScroll = 0;
const dayOfMs = (ms) => new Date(ms - 4 * 36e5).toLocaleDateString("en-CA"); // اليوم بيبدأ ٤ الفجر
let tab = "home", sel = null, kq = "", loginError = "", presentIdx = -1;
let themeDraft = null, cachedTheme = null;
try { cachedTheme = JSON.parse(localStorage.getItem("lb_theme") || "null"); } catch (e) { cachedTheme = null; }
const open = new Set();
const draft = { maxd: null, lname: null, lprize: null, lplan: null, tasks: null, prize: null, deadline: null, min: null, newCode: "", pname: "", cname: null, a1: "", a2: "" };
let unsubRole = null, unsubCode = null, unsubLog = null, unsubArch = null, pending = false;
let logData = null, archData = null, logQ = "", logOnlyRemoved = false, meQ = "";
let lastUndo = null, undoTimer = null, confirmNew = false, confirmTimer = null, backupBusy = false;
let confirmUndo = false, undoTimer2 = null, confirmEnd = false, endTimer = null, pubTab = "now", seenQ = null, seenMin = null, codeSwitch = false;

const saveSession = () => {
  try {
    if (session) localStorage.setItem("lb_session", JSON.stringify(session));
    else localStorage.removeItem("lb_session");
  } catch (e) { /* مش مشكلة */ }
};
const isAdminRoute = () => location.hash.startsWith("#/admin");

/* ---------- المظهر (الثيم) ---------- */
const FONTS = [
  { name: "IBM Plex Sans Arabic", w: "400;500;600;700" },
  { name: "Readex Pro", w: "400..700" },
  { name: "Vazirmatn", w: "400..700" },
  { name: "Tajawal", w: "400;500;700" },
  { name: "Almarai", w: "400;700" },
  { name: "Cairo", w: "400..700" },
  { name: "Noto Kufi Arabic", w: "400..700" },
  { name: "Reem Kufi", w: "400..700" },
  { name: "El Messiri", w: "400..700" },
  { name: "Amiri", w: "400;700" },
  { name: "Lemonada", w: "400..700" },
  { name: "Aref Ruqaa", w: "400;700" },
];
const DEFAULT_THEME = {
  colors: { primary: "#900000", header: "#6d0000", accent: "#f0c048", accent2: "#c07830", bg: "#f8efd6", surface: "#fffaf0", ink: "#2b0d0a", muted: "#6e5646", line: "#e3cf9f", tint: "#fbe7aa" },
  titleFont: "Reem Kufi", bodyFont: "IBM Plex Sans Arabic", scale: 1, radius: 12,
  siteTitle: "أسرة أبطال الإيمان", siteSub: "لوحة الصدارة",
  show: { podium: true, feed: true, note: true },
};
const PRESETS = [
  { name: "الأصلي (أحمر وذهبي)", colors: { ...DEFAULT_THEME.colors } },
  { name: "أزرق وذهبي", colors: { primary: "#1f4e8c", header: "#13325e", accent: "#f0c048", accent2: "#c9962b", bg: "#eef3fa", surface: "#ffffff", ink: "#10213a", muted: "#51627d", line: "#cfdbec", tint: "#fdeeb8" } },
  { name: "أخضر وذهبي", colors: { primary: "#1f6b4a", header: "#124231", accent: "#e9c46a", accent2: "#b8872b", bg: "#f1f6ef", surface: "#ffffff", ink: "#112a20", muted: "#4f6a5d", line: "#d3e2d2", tint: "#f6e7b0" } },
  { name: "بنفسجي", colors: { primary: "#5b2a86", header: "#3b1760", accent: "#f2c14e", accent2: "#b98a2e", bg: "#f5f0fa", surface: "#ffffff", ink: "#221233", muted: "#66587a", line: "#ddd0ec", tint: "#f9e6a8" } },
  { name: "داكن", colors: { primary: "#e0a526", header: "#14110f", accent: "#f0c048", accent2: "#c07830", bg: "#1c1814", surface: "#27221c", ink: "#f6ead2", muted: "#bda98a", line: "#40372c", tint: "#3a2f1a" } },
];
const mergeTheme = (t) => ({ ...DEFAULT_THEME, ...(t || {}), colors: { ...DEFAULT_THEME.colors, ...((t && t.colors) || {}) }, show: { ...DEFAULT_THEME.show, ...((t && t.show) || {}) } });
const lum = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
};
const onColor = (hex, dark, light) => (lum(hex) > 0.4 ? dark : light);
function mixHex(a, b, t) {
  const pa = parseInt(a.replace("#", ""), 16), pb = parseInt(b.replace("#", ""), 16);
  const ch = (sh) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
  return [16, 8, 0].map((sh) => ch(sh).toString(16).padStart(2, "0")).join("").toUpperCase();
}
const num = (v, lo, hi, def) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
let fontStyleEl = null, fontLinkEl = null;
function applyTheme(t) {
  const c = {};
  for (const k in DEFAULT_THEME.colors) c[k] = /^#[0-9a-f]{6}$/i.test((t.colors || {})[k] || "") ? t.colors[k] : DEFAULT_THEME.colors[k];
  const st = document.documentElement.style, set = (k, v) => st.setProperty(k, v);
  set("--red", c.primary); set("--red-deep", c.header); set("--gold", c.accent); set("--gold-deep", c.accent2);
  set("--bg", c.bg); set("--surface", c.surface); set("--ink", c.ink); set("--muted", c.muted); set("--line", c.line); set("--gold-tint", c.tint);
  set("--on-primary", onColor(c.primary, "#2b0d0a", "#ffffff"));
  set("--on-header", onColor(c.header, "#2b0d0a", "#fbf3dd"));
  set("--on-accent", onColor(c.accent, "#2b1600", "#ffffff"));
  set("--on-accent2", onColor(c.accent2, "#2b1600", "#ffffff"));
  set("--r", num(t.radius, 0, 28, 12) + "px");
  set("--scale", String(num(t.scale, 0.8, 1.3, 1)));
  const httpsOnly = (u) => (typeof u === "string" && /^https:\/\//.test(u) ? u : "");
  const tUrl = t.titleFont === "__custom" ? httpsOnly(t.titleFontUrl) : "";
  const bUrl = t.bodyFont === "__custom" ? httpsOnly(t.bodyFontUrl) : "";
  let css = "";
  if (tUrl) css += `@font-face{font-family:"ThemeTitle";src:url("${tUrl}");font-weight:100 900;font-display:swap}`;
  if (bUrl) css += `@font-face{font-family:"ThemeBody";src:url("${bUrl}");font-weight:100 900;font-display:swap}`;
  if (!fontStyleEl) { fontStyleEl = document.createElement("style"); document.head.appendChild(fontStyleEl); }
  if (fontStyleEl.textContent !== css) fontStyleEl.textContent = css;
  const safe = (n) => String(n).replace(/[^\w\s؀-ۿ-]/g, "");
  const tName = t.titleFont === "__custom" ? DEFAULT_THEME.titleFont : t.titleFont;
  const bName = t.bodyFont === "__custom" ? DEFAULT_THEME.bodyFont : t.bodyFont;
  set("--display", `${tUrl ? '"ThemeTitle"' : `"${safe(tName)}"`}, "IBM Plex Sans Arabic", sans-serif`);
  set("--body", `${bUrl ? '"ThemeBody"' : `"${safe(bName)}"`}, "IBM Plex Sans Arabic", system-ui, sans-serif`);
  const want = [...new Set([tName, bName].filter((n) => FONTS.some((f) => f.name === n)))];
  const href = want.length ? "https://fonts.googleapis.com/css2?" + want.map((n) => `family=${n.replace(/ /g, "+")}:wght@${FONTS.find((f) => f.name === n).w}`).join("&") + "&display=swap" : "";
  if (!fontLinkEl) { fontLinkEl = document.createElement("link"); fontLinkEl.rel = "stylesheet"; document.head.appendChild(fontLinkEl); }
  if (href && fontLinkEl.getAttribute("href") !== href) fontLinkEl.setAttribute("href", href);
}
const currentTheme = () => mergeTheme(data ? data.theme : cachedTheme);
const editableOf = (t) => ({ colors: { ...t.colors }, titleFont: t.titleFont, bodyFont: t.bodyFont, scale: t.scale, radius: t.radius, siteTitle: t.siteTitle, siteSub: t.siteSub, show: { ...t.show } });
function effectiveTheme() {
  const base = currentTheme();
  if (themeDraft && isAdminRoute() && role === "admin" && tab === "theme") {
    return { ...base, ...themeDraft, colors: { ...base.colors, ...themeDraft.colors }, show: { ...base.show, ...themeDraft.show } };
  }
  return base;
}


async function call(fn, args, okMsg) {
  try {
    await client.mutation(fn, args);
    if (okMsg) toast(okMsg);
    return true;
  } catch (e) {
    toast(errMsg(e), true);
    return false;
  }
}

function watchRole() {
  if (unsubRole) unsubRole();
  if (unsubCode) unsubCode();
  if (unsubLog) unsubLog();
  if (unsubArch) unsubArch();
  unsubRole = unsubCode = unsubLog = unsubArch = null;
  servantCode = null; logData = null; archData = null;
  if (!session) { role = null; return; }
  role = undefined;
  unsubRole = client.onUpdate(api.board.role, { code: session.code }, (r) => {
    if (r === null && codeSwitch) return; // المسئول بيغيّر كوده دلوقتي
    role = r;
    if (r === null) { loginError = "الكود مش صح"; session = null; saveSession(); }
    if (r === "admin" && !unsubCode) {
      unsubCode = client.onUpdate(api.admin.servantCode, { code: session.code }, (c) => { servantCode = c; scheduleRender(); }, () => {});
      unsubLog = client.onUpdate(api.admin.activityLog, { code: session.code }, (l) => { logData = l; scheduleRender(); }, () => {});
      unsubArch = client.onUpdate(api.admin.archivesList, { code: session.code }, (l) => { archData = l; scheduleRender(); }, () => {});
    }
    scheduleRender();
  }, () => {});
}

function ranked() {
  return [...data.players].sort((a, b) => b.score - a.score || a.lastAt - b.lastAt || a.name.localeCompare(b.name, "ar"));
}

const activeRanked = () => ranked().filter((p) => p.score > 0);

/* ---------- مواسم السنة القبطية (الصفحة العامة بس) ---------- */
const previewKey = () => { try { return sessionStorage.getItem("lb_season_preview"); } catch (e) { return null; } };
function activeSeason() {
  if (isAdminRoute()) return null;
  const st = data && data.settings;
  const key = previewKey() || (st && st.season) || seasonFor(new Date());
  return SEASONS.find((x) => x.key === key) || SEASONS.find((x) => x.key === "annual");
}
function withSeason(t) {
  const sn = activeSeason();
  return sn && sn.colors ? { ...t, colors: { ...t.colors, ...sn.colors } } : t;
}
function syncSeason() {
  const sn = activeSeason(), cl = document.documentElement.classList;
  [...cl].filter((c) => c.startsWith("season-")).forEach((c) => cl.remove(c));
  if (sn) cl.add("season-" + sn.key);
  const fxOn = !!(sn && sn.fx && presentIdx < 0 && !(data && data.settings && data.settings.seasonFx === false));
  setFx(fxOn ? sn.fx : null, fxOn ? sn.fxc : "");
  const old = document.querySelector(".season-chip");
  if (old) old.remove();
  if (sn && previewKey()) document.body.appendChild(h("button", { class: "season-chip", type: "button", text: `معاينة موسم «${sn.name}» · اضغط للإلغاء`, onclick: () => { try { sessionStorage.removeItem("lb_season_preview"); } catch (e) { /* عادي */ } render(); } }));
}
function seasonBanner() {
  const sn = activeSeason();
  if (!sn) return null;
  return h("section", { class: "season-verse", "aria-label": "آية الموسم" }, h("p", { text: sn.verse }), sn.ref ? h("small", { text: sn.ref }) : null);
}

/* ---------- الأجزاء المشتركة ---------- */
function header(sub, extra) {
  const th = effectiveTheme();
  const sn = activeSeason(), logo = h("img", { class: "logo", src: th.logoUrl || "logo.png", alt: "اللوجو" });
  return h("header", { class: "hero" + (sn && (sn.d || sn.hat) ? " has-orn" : "") }, h("div", { class: "hero-in" },
    sn && (sn.d || sn.hat) ? h("div", { class: "logo-wrap" }, ornamentEl(sn), logo) : logo,
    h("div", { class: "grow" }, h("h1", { text: th.siteTitle }), h("p", { text: sub })),
    extra));
}
function strip(d) {
  const s = d.settings;
  return h("section", { class: "strip" },
    h("div", { class: "tile prize" }, h("small", { text: "الجايزة" }), h("b", { text: s.prize })),
    h("div", { class: "tile" }, h("small", { text: "الوقت المتبقي" }), h("b", { class: "cd", "data-dl": s.deadline || "", text: !s.deadline && resultsShown(d) ? "المسابقة الجديدة قريب" : cdText(s.deadline) })),
    h("div", { class: "tile" }, h("small", { text: "الحد الأدنى للفوز" }), h("b", { text: `${fmt(s.minPoints)} من ${fmt(d.total)}` })));
}
function winnerBanner(d, list) {
  const s = d.settings;
  if (!s.deadline || Date.now() < s.deadline || !list.length) return null;
  if (list[0].score >= s.minPoints) return h("div", { class: "winner", text: `الفايز بالجايزة: ${list[0].name} 🎉` });
  return h("div", { class: "winner", text: "المسابقة خلصت ومحدش وصل للحد الأدنى" });
}
function podium(list) {
  const top = list.slice(0, 3);
  if (!top.length) return null;
  const order = [1, 0, 2].filter((i) => top[i]);
  return h("div", { class: "card podium-c" }, h("h2", { text: "المراكز الأولى" }),
    h("div", { class: "podium" }, ...order.map((i) =>
      h("div", { class: `pod p${i + 1}` },
        h("div", { class: "m", text: fmt(i + 1) }),
        h("div", { class: "n", text: top[i].name }),
        h("div", { class: "s", text: fmt(top[i].score) }),
        h("div", { class: "b" })))));
}
function taskChecks(d, p) {
  const done = new Map(p.done.map((x) => [x.t, x.by]));
  return h("div", { class: "detail" }, ...d.tasks.map((t) => {
    const by = done.get(t.id);
    return h("div", { class: "t" }, h("span", { class: "mk" + (by !== undefined ? " on" : ""), text: by !== undefined ? "✓" : "" }),
      h("span", { class: by !== undefined ? "" : "miss", text: t.title + (by ? ` (أكّدها ${by})` : "") }), h("span", { class: "pts", text: fmt(t.points) }));
  }));
}
function boardCard(d, list) {
  const total = d.total || 1, min = d.settings.minPoints;
  const card = h("section", { class: "card board-c" }, h("h2", { text: "الترتيب" }));
  const waiting = d.players.length - list.length;
  if (!list.length) {
    const first = d.tasks.length ? Math.min(...d.tasks.map((t) => t.points)) : 0;
    card.appendChild(h("div", { class: "empty", text: first ? `مستنيين أول واحد ياخد ${fmt(first)} درجات 🏁` : "لسه مفيش متسابقين." }));
    if (waiting > 0) card.appendChild(h("p", { class: "note", text: `${fmt(waiting)} متسابق لسه ما أخدوش درجات. دوّر على اسمك فوق عشان تشوف مهامك.` }));
    return card;
  }
  card.appendChild(h("p", { class: "note", text: "اضغط على الاسم عشان تشوف المهام اللي خلّصها. لو نفس الدرجة، الأسبق في الوصول بيتقدّم." }));
  list.forEach((p, i) => {
    const ok = p.score >= min, isOpen = open.has(p.id);
    const head = h("button", { class: "head", type: "button", "aria-expanded": String(isOpen), onclick: () => { isOpen ? open.delete(p.id) : open.add(p.id); render(); } },
      h("span", { class: "rank" + (i < 3 ? ` r${i + 1}` : ""), text: fmt(i + 1) }),
      h("span", {},
        h("span", { class: "name", text: p.name }),
        h("span", { class: "bar" }, h("span", { class: "fill", style: `width:${Math.min(100, (p.score / total) * 100)}%` }), h("span", { class: "mark", style: `inset-inline-start:${Math.min(100, (min / total) * 100)}%` })),
        h("span", { class: "status" + (ok ? " ok" : ""), text: ok ? "وصل للحد الأدنى وبيتنافس على الجايزة" : `ناقصه ${fmt(min - p.score)} درجة للحد الأدنى` })),
      h("span", { class: "score" }, h("b", { text: fmt(p.score) }), h("span", { text: `من ${fmt(total)}` })));
    const row = h("div", { class: "row" }, head);
    if (isOpen) row.appendChild(taskChecks(d, p));
    card.appendChild(row);
  });
  if (waiting > 0) card.appendChild(h("p", { class: "note", text: `و${fmt(waiting)} متسابق لسه ما أخدوش درجات. دوّر على اسمك فوق عشان تشوف مهامك.` }));
  return card;
}
// المخدوم يدوّر على اسمه ويشوف خلّص كام مهمة (حتى لو لسه صفر)
function leagueLine(d, p) {
  if (!d.league) return "";
  const r = d.league.ranking.find((x) => x.id === p.id);
  return r ? ` · في الدوري الكبير: ${fmt(r.total)} درجة (محفوظة)` : "";
}
function selfCard(d) {
  const players = [...d.players].sort((a, b) => a.name.localeCompare(b.name, "ar"));
  const rank = new Map(activeRanked().map((p, i) => [p.id, i + 1]));
  const min = d.settings.minPoints, out = h("div", { class: "plist" });
  const paint = () => {
    const q = arNorm(meQ);
    out.textContent = "";
    if (q.length < 2) { out.appendChild(h("p", { class: "hint", text: "اكتب أول حرفين من اسمك" })); return; }
    const hits = players.filter((x) => arNorm(x.name).includes(q));
    if (!hits.length) { out.appendChild(h("p", { class: "hint", text: "مفيش اسم بالشكل ده، جرّب تكتبه بطريقة تانية" })); return; }
    hits.slice(0, 5).forEach((p) => {
      const key = "me:" + p.id, isOpen = open.has(key) || hits.length === 1;
      const n = p.done.length;
      const line = `خلّص ${fmt(n)} من ${fmt(d.tasks.length)} مهمة · ${fmt(p.score)} درجة · ` +
        (p.score <= 0 ? "لسه ما أخدش درجات" : `المركز ${fmt(rank.get(p.id))}`) + (p.score >= min ? " · وصل للحد الأدنى ✓" : ` · ناقصه ${fmt(min - p.score)} للحد الأدنى`) + leagueLine(d, p);
      const det = h("div", { hidden: !isOpen }, taskChecks(d, p));
      const chev = h("span", { class: "chev", text: isOpen ? "▲" : "▼" });
      out.appendChild(h("div", { class: "merow" },
        h("button", { class: "pbtn", type: "button", "aria-expanded": String(isOpen), onclick: () => { const o = det.hidden; det.hidden = !o; chev.textContent = o ? "▲" : "▼"; o ? open.add(key) : open.delete(key); } },
          h("span", {}, h("b", { text: p.name }), h("small", { text: line })), chev), det));
    });
    if (hits.length > 5) out.appendChild(h("p", { class: "hint", text: `و${fmt(hits.length - 5)} أسماء تانية، اكتب أكتر عشان تضيّق` }));
  };
  const inp = h("input", { type: "search", value: meQ, placeholder: "اكتب اسمك وشوف خلّصت كام مهمة", autocomplete: "off", "aria-label": "دوّر على اسمك", oninput: (e) => { meQ = e.target.value; paint(); } });
  paint();
  return h("section", { class: "card me-c" }, h("h2", { text: "شوف تقدّمك" }), h("div", { class: "form" }, inp), out);
}
// الأسرع صعوداً: أكتر درجات اتكسبت في آخر ٧ أيام
function risersCard(d) {
  const rs = d.players.filter((p) => p.week > 0).sort((a, b) => b.week - a.week || b.score - a.score || a.lastAt - b.lastAt).slice(0, 3);
  if (!rs.length) return null;
  return h("section", { class: "card risers-c" }, h("h2", { text: "الأسرع صعوداً 🔥" }),
    h("p", { class: "note", text: "أكتر درجات اتكسبت في آخر ٧ أيام." }),
    ...rs.map((p, i) => h("div", { class: "riser" }, h("span", { class: "rn", text: fmt(i + 1) }), h("span", { class: "grow", text: p.name }), h("b", { text: `+${fmt(p.week)}` }))));
}
// تنبيه قبل الموعد النهائي
function deadlineWarn(d) {
  const dl = d.settings.deadline;
  if (!dl) return null;
  const ms = dl - Date.now();
  if (ms <= 0) return null;
  const days = Math.ceil(ms / 864e5);
  if (days > 3) return null;
  const hrs = Math.max(1, Math.floor(ms / 36e5));
  const text = ms < 864e5 ? `⏰ النهارده آخر يوم! باقي حوالي ${fmt(hrs)} ساعة` : days === 2 ? "⏳ باقي يومين على نهاية المسابقة!" : `⏳ باقي ${fmt(days)} أيام على نهاية المسابقة`;
  return h("div", { class: "warn" + (ms < 864e5 ? " urgent" : ""), role: "status", text });
}
function tasksCard(d) {
  const ol = h("ol", { class: "tasks" }, ...d.tasks.map((t) =>
    h("li", {}, h("span", { class: "tt" }, t.title, h("small", { text: `خلّصها ${fmt(t.doneCount)} من ${fmt(d.players.length)}` })), h("span", { class: "pill", text: fmt(t.points) }))));
  return h("section", { class: "card tasks-c" }, h("h2", { text: "المهام المطلوبة" }),
    d.tasks.length && effectiveTheme().show.note ? h("p", { class: "note", text: "نفّذ المهام وابعت الإثبات للخادم المسئول عنك، وهو اللي هيأكّدها لك وتتحسب درجتها." }) : null,
    d.tasks.length ? ol : h("div", { class: "empty", text: "لسه مفيش مهام." }));
}
function feedCard(d) {
  const c = h("section", { class: "card feed-c" }, h("h2", { text: "آخر الأخبار" }));
  if (!d.feed.length) c.appendChild(h("div", { class: "empty", text: "لسه مفيش أخبار." }));
  d.feed.forEach((f) => c.appendChild(h("div", { class: "feed" }, h("b", { text: f.who }), ` خلّص «${f.task}»`, h("small", { text: `أكّدها ${f.by} · ${ago(f.at)}` }))));
  return c;
}
function resultsShown(d) { return !!(d.settings && d.settings.waiting); }
function resultsCard(d) {
  const r = d.settings.results;
  if (!r) return h("section", { class: "card results" }, h("h2", { text: "المسابقة الجديدة قريب" }), h("div", { class: "form" }, h("p", { class: "hint", text: "المسابقة الجديدة لسه ما بدأتش. انتظروها قريب!" })));
  const q = r.qualified;
  return h("section", { class: "card results" },
    h("h2", { text: `انتهت ${r.name} 🎉` }),
    h("div", { class: "form" },
      ...(q.length ? [
        h("p", { class: "hint", text: `الأبطال اللي وصلوا للحد الأدنى (${fmt(r.minPoints)} درجة) وتأهلوا للهدية:` }),
        ...q.map((x, i) => h("div", { class: "lgrow" }, h("span", { class: "rank", text: i === 0 ? "🏆" : "✓" }), h("b", { class: "grow", text: x.name }), h("span", { class: "pts", text: `${fmt(x.score)} درجة` }))),
        h("div", { class: "winner", text: `🎁 الهدية: ${r.prize}` }),
      ] : [h("p", { class: "hint", text: `محدش وصل للحد الأدنى (${fmt(r.minPoints)} درجة) المرة دي.` })]),
      h("p", { class: "hint", text: "العدّاد اتصفّر ودرجاتكم محفوظة للدوري الكبير. " + (q.length ? "استنوا توزيع الهدية في الاجتماع الجاي. " : "") + "وانتظروا المسابقة الجديدة قريب!" })));
}
const PRIZE_NOTE = "استنوا توزيع الهدية في الاجتماع الجاي.";
function lockBanner(d) {
  const k = d.settings.lock;
  if (!k) return null;
  return h("div", { class: "winner" }, `وقفت المسابقة 🎉 ${k.name} وصل لـ ${fmt(k.score)} درجة وكسب الجايزة. درجات الكل محفوظة للدوري الكبير. ${PRIZE_NOTE}`);
}
const stampDay = (at) => new Date(at).toLocaleDateString("ar-EG", { day: "numeric", month: "long" });
function leagueView(d) {
  const L = d.league, out = [];
  if (L) {
    const done = L.contests.length, pct = Math.min(100, Math.round(done / Math.max(1, L.planned) * 100));
    out.push(h("section", { class: "strip" },
      h("div", { class: "tile prize" }, h("small", { text: "الهدية الكبرى" }), h("b", { text: L.prize || "—" })),
      h("div", { class: "tile" }, h("small", { text: L.name }), h("b", { text: `${fmt(done)} من ${fmt(L.planned)} مسابقات` })),
      h("div", { class: "tile" }, h("small", { text: "درجاتك محفوظة" }), h("b", { text: "حتى لو ما كسبتش" }))));
    out.push(h("section", { class: "card" }, h("h2", { text: "رحلة الدوري" }),
      h("div", { class: "form" }, h("div", { class: "bar" }, h("i", { style: `width:${pct}%` })),
        ...L.contests.map((c) => {
          const key = "lc:" + c.no, isOpen = open.has(key);
          return h("div", { class: "row" },
            h("button", { class: "pbtn", type: "button", "aria-expanded": String(isOpen), onclick: () => { isOpen ? open.delete(key) : open.add(key); render(); } },
              h("span", {}, h("b", { text: `${fmt(c.no)}. ${c.name}` }), h("small", { text: `${stampDay(c.endedAt)} · الفايز: ${c.winner || "محدش وصل للحد الأدنى"}` })), h("span", { class: "chev", text: isOpen ? "▲" : "▼" })),
            isOpen ? h("div", { class: "detail" },
              ...(c.top || []).map((x, i) => h("div", { class: "t" }, h("span", { class: "mk on", text: fmt(i + 1) }), h("span", { text: x.name }), h("span", { class: "pts", text: `${fmt(x.score)} من ${fmt(c.total)}` }))),
              h("p", { class: "hint", text: PRIZE_NOTE })) : null);
        }),
        done ? h("p", { class: "hint", text: "اضغط على أي مسابقة تشوف نتيجتها. " + PRIZE_NOTE }) : null,
        done ? null : h("p", { class: "hint", text: "لسه مفيش مسابقة خلصت. أول ما تخلص درجات كل واحد بتتحفظ هنا." }))));
    const max = Math.max(1, d.total);
    out.push(h("section", { class: "card" }, h("h2", { text: "ترتيب الدوري الكبير" }),
      h("div", { class: "form" }, h("p", { class: "hint", text: "الإجمالي = مجموع درجاتك في كل المسابقات. الأعمدة الصغيرة هي درجتك في كل مسابقة." }),
        ...(L.ranking.length ? L.ranking.slice(0, 60).map((r, i) => h("div", { class: "lgrow" },
          h("span", { class: "rank", text: fmt(i + 1) }), h("b", { class: "grow", text: r.name }),
          h("span", { class: "mini", "aria-hidden": "true" }, ...r.per.map((v) => h("i", { style: `height:${Math.max(3, Math.round(v / max * 32))}px`, title: String(v) }))),
          h("span", { class: "pts", text: `${fmt(r.total)} درجة` }))) : [h("div", { class: "empty", text: "لسه مفيش درجات في الدوري." })]),
        L.ranking.length > 60 ? h("p", { class: "hint", text: `و${fmt(L.ranking.length - 60)} متسابق تانيين` }) : null)));
  }
  if (d.pastLeagues && d.pastLeagues.length) {
    out.push(h("section", { class: "card" }, h("h2", { text: "دوريات قديمة" }), h("div", { class: "form" },
      ...d.pastLeagues.map((l) => h("div", { class: "lgrow" }, h("b", { text: l.name }), h("span", { text: `${fmt(l.contests)} مسابقات · الفايز: ${l.winner || "—"} · ${l.prize}` }))))));
  }
  if (!out.length) out.push(stateCard("الدوري الكبير لسه ما بدأش."));
  return out;
}
function mainBoard(d) {
  const list = activeRanked();
  if (resultsShown(d)) return [resultsCard(d)];
  return [strip(d), lockBanner(d), deadlineWarn(d), winnerBanner(d, list), selfCard(d),
    h("div", { class: "cols" }, h("div", { class: "stack" }, effectiveTheme().show.podium ? podium(list) : null, risersCard(d), boardCard(d, list)), h("div", { class: "stack" }, tasksCard(d), effectiveTheme().show.feed ? feedCard(d) : null))];
}
function stateCard(msg) { return h("div", { class: "card" }, h("div", { class: "empty", text: msg })); }

/* ---------- الصفحة العامة ---------- */
function publicView() {
  const wrap = h("div", {});
  wrap.appendChild(header(effectiveTheme().siteSub, h("div", { class: "live" }, h("i"), "بيتحدّث مباشرة")));
  const main = h("main");
  const vb = seasonBanner();
  if (vb) main.appendChild(vb);
  if (loadErr && !data) main.appendChild(stateCard("مش قادر يتصل بالسيرفر. اتأكد من النت وحدّث الصفحة."));
  else if (!data) main.appendChild(stateCard("بيحمّل…"));
  else if (!data.settings) main.appendChild(stateCard("المسابقة لسه ما اتجهّزتش."));
  else {
    if (data.league || (data.pastLeagues && data.pastLeagues.length)) {
      main.appendChild(h("div", { class: "tabs", role: "tablist" }, ...[["now", "المسابقة الحالية"], ["league", "الدوري الكبير"]].map(([k, label]) =>
        h("button", { class: "tab", type: "button", role: "tab", "aria-selected": String(pubTab === k), text: label, onclick: () => { pubTab = k; render(); } }))));
    } else pubTab = "now";
    (pubTab === "league" ? leagueView(data) : mainBoard(data)).forEach((x) => x && main.appendChild(x));
  }
  wrap.appendChild(main);
  return wrap;
}

/* ---------- الخدام والمسئول ---------- */
function loginView() {
  const nm = h("input", { id: "nm", type: "text", autocomplete: "name", required: true, placeholder: "مثلاً: مستر مراد" });
  const cd = h("input", { id: "cd", type: "password", autocomplete: "off", required: true });
  const form = h("form", { class: "form", onsubmit: (e) => {
    e.preventDefault();
    session = { name: nm.value.trim(), code: cd.value.trim() };
    if (!session.name || !session.code) return;
    loginError = ""; saveSession(); watchRole(); render();
  } },
    h("label", { for: "nm", text: "اسمك" }), nm,
    h("label", { for: "cd", text: "الكود" }), cd,
    loginError ? h("p", { class: "err", role: "alert", text: loginError }) : null,
    h("button", { class: "btn primary", type: "submit", text: "دخول" }));
  return h("div", { class: "card narrow" }, h("h2", { text: "دخول الخدام" }), form);
}
function whoBar() {
  return h("div", { class: "who-bar" },
    h("div", { class: "grow" }, h("b", { text: session.name }), ` · ${role === "admin" ? "مسئول" : "خادم"}`),
    h("button", { class: "btn small", type: "button", text: "خروج", onclick: () => { session = null; saveSession(); watchRole(); render(); } }));
}
// بحث بيتجاهل الفرق بين أ/إ/آ وى/ي وة/ه والتشكيل
const arNorm = (x) => String(x).toLowerCase().replace(/[ً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();
function confirmTab(d) {
  const players = [...d.players].sort((a, b) => a.name.localeCompare(b.name, "ar"));
  if (sel && !players.find((p) => p.id === sel)) sel = null;
  const p = players.find((x) => x.id === sel);
  if (!p) {
    const list = h("div", { class: "plist" });
    const hint = h("p", { class: "note" });
    const pick = (x) => { sel = x.id; kq = ""; render(); };
    const paint = () => {
      const q = arNorm(kq);
      list.textContent = "";
      if (!q) { hint.textContent = players.length ? `اكتب أول حرفين من اسم المخدوم (${fmt(players.length)} متسابق)` : "لسه مفيش متسابقين. المسئول بيضيفهم."; return []; }
      const hits = players.filter((x) => arNorm(x.name).includes(q));
      hint.textContent = hits.length ? (hits.length > 12 ? `و${fmt(hits.length - 12)} أسماء تانية، اكتب أكتر عشان تضيّق` : "") : "مفيش اسم بالشكل ده";
      hits.slice(0, 12).forEach((x) => list.appendChild(h("button", { class: "pbtn", type: "button", onclick: () => pick(x) }, h("span", { text: x.name }), h("span", { text: `${fmt(x.score)} درجة` }))));
      return hits;
    };
    const inp = h("input", { id: "kq", type: "search", value: kq, placeholder: "دوّر على اسم المخدوم", autocomplete: "off", "aria-label": "بحث عن مخدوم",
      oninput: (e) => { kq = e.target.value; paint(); },
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); const hits = paint(); if (hits.length) pick(hits[0]); } } });
    paint();
    return [d.settings && d.settings.waiting ? waitWarn() : null, d.settings && d.settings.lock ? lockWarn(d) : null, undoBar(), h("div", { class: "stickybar" }, inp), h("section", { class: "card" }, hint, list)];
  }
  const done = new Map(p.done.map((x) => [x.t, x.by]));
  const lk = d.settings && d.settings.lock;
  const lim = d.settings && d.settings.maxPerDay !== undefined ? d.settings.maxPerDay : 2;
  const dayOf = (ms) => new Date(ms - 4 * 36e5).toLocaleDateString("en-CA"); // اليوم بيبدأ ٤ الفجر
  const today = dayOf(Date.now());
  const todayN = p.done.filter((x) => dayOf(x.at) === today).length;
  const capped = role !== "admin" && lim > 0 && todayN >= lim;
  const bar = h("div", { class: "stickybar" }, h("div", { class: "kid" },
    h("div", { class: "grow" }, h("b", { text: p.name }), h("small", { text: `${fmt(p.score)} درجة · ${fmt(done.size)} من ${fmt(d.tasks.length)} مهمة` + (role !== "admin" && lim > 0 ? ` · النهاردة ${fmt(todayN)} من ${fmt(lim)}` : "") })),
    h("button", { class: "btn primary", type: "button", text: "ولد تاني", onclick: () => { sel = null; kq = ""; render(); const i = document.getElementById("kq"); if (i) i.focus(); } })));
  const card = h("section", { class: "card" }, h("h2", { text: "علّم المهام اللي خلّصها" }),
    ...d.tasks.map((t) => {
      const by = done.get(t.id), on = by !== undefined;
      return h("label", { class: "chk" },
        h("input", { type: "checkbox", checked: on, disabled: (!on && capped) || !!(d.settings && d.settings.waiting), onchange: async (e) => {
          const want = e.target.checked, box = e.target;
          if (await call(api.board.confirm, { code: session.code, by: session.name, playerId: p.id, taskId: t.id, done: want }, want ? "اتأكدت ✓" : "اتلغت")) setUndo({ pid: p.id, tid: t.id, want, name: p.name, task: t.title });
          else box.checked = !want;
        } }),
        h("span", {}, t.title, on && by ? h("small", { text: `أكّدها ${by}` }) : null), h("span", { class: "pts", text: fmt(t.points) }));
    }));
  return [d.settings && d.settings.waiting ? waitWarn() : null, lk ? lockWarn(d) : null, capped ? h("div", { class: "warn", role: "alert", text: `الولد ده اتأكّدله ${fmt(todayN)} مهمة النهاردة، وهو الحد الأقصى. كمّل بكرة (اليوم بيبدأ ٤ الفجر).` }) : null, undoBar(), bar, card];
}
function waitWarn() {
  return h("div", { class: "warn", role: "alert", text: "المسابقة الجديدة لسه ما بدأتش. المسئول هو اللي بيدوس «ابدأ المسابقة» بعد ما يكتب المهام." });
}
function lockWarn(d) {
  return h("div", { class: "warn", role: "alert", text: `المسابقة وقفت: ${d.settings.lock.name} وصل لـ ${fmt(d.settings.lock.score)} درجة. مفيش تأكيدات جديدة لحد ما المسئول يبدأ المسابقة التالية.` });
}
function setUndo(u) {
  lastUndo = u;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { lastUndo = null; scheduleRender(); }, 12000);
  scheduleRender();
}
function undoBar() {
  if (!lastUndo) return null;
  const u = lastUndo;
  return h("div", { class: "undo", role: "status" },
    h("span", { class: "grow", text: `${u.name}: ${u.want ? "اتأكدت" : "اتلغت"} «${u.task}»` }),
    h("button", { class: "btn small", type: "button", text: "تراجع", onclick: async () => {
      lastUndo = null; clearTimeout(undoTimer);
      await call(api.board.confirm, { code: session.code, by: session.name, playerId: u.pid, taskId: u.tid, done: !u.want, via: "undo" }, "اتراجعت");
      render();
    } }));
}
function tasksTab(d) {
  const text = draft.tasks ?? d.tasks.map((t) => `${t.title} - ${fmt(t.points)}`).join("\n");
  const ta = h("textarea", { id: "tl", dir: "rtl", value: text, oninput: (e) => { draft.tasks = e.target.value; } });
  const warn = h("p", { class: "err", role: "status" });
  const form = h("div", { class: "form" },
    h("label", { for: "tl", text: "كل مهمة في سطر والدرجة في آخره" }), ta,
    h("p", { class: "hint", text: "مثال: قداس ٣٠ هاتور - ١٥. المهمة اللي بنفس العنوان بتفضل بتأكيداتها، والمهمة اللي تتشال بتتمسح تأكيداتها." }), warn,
    h("div", {}, h("button", { class: "btn primary", type: "button", text: "حفظ المهام", onclick: async () => {
      const res = parseTasks(ta.value);
      if (res.bad.length) warn.textContent = "السطور دي مفيهاش درجة في آخرها واتتجاهلت: " + res.bad.join(" | ");
      if (!res.ok.length) { warn.textContent = "اكتب مهمة واحدة على الأقل ودرجتها في آخر السطر."; return; }
      if (await call(api.admin.saveTasks, { code: session.code, items: res.ok }, "اتحفظت المهام")) draft.tasks = null;
    } })),
    d.tasks.length ? null : h("div", {}, h("button", { class: "btn gold", type: "button", text: "ابدأ بالمهام الـ ١٢ الجاهزة", onclick: () => call(api.admin.seedDefaults, { code: session.code }, "اتجهّزت المهام") })));
  return [h("section", { class: "card" }, h("h2", { text: "المهام والدرجات" }), form)];
}
function contestSettingsCard(d) {
  const s = d.settings || { prize: "", minPoints: 160, deadline: null };
  const prize = h("input", { id: "pz", type: "text", value: draft.prize ?? s.prize, oninput: (e) => { draft.prize = e.target.value; } });
  const dl = h("input", { id: "dl", type: "datetime-local", value: draft.deadline ?? toLocalInput(s.deadline), oninput: (e) => { draft.deadline = e.target.value; } });
  const mn = h("input", { id: "mn", type: "number", min: "0", value: String(draft.min ?? s.minPoints), oninput: (e) => { draft.min = e.target.value; } });
  const md = h("input", { id: "md", type: "number", min: "0", max: "12", value: String(draft.maxd ?? (s.maxPerDay !== undefined ? s.maxPerDay : 2)), oninput: (e) => { draft.maxd = e.target.value; } });
  return h("section", { class: "card" }, h("h2", { text: "الجايزة والحد والموعد" }), h("div", { class: "form" },
    h("label", { for: "pz", text: "اسم الجايزة" }), prize,
    h("div", { class: "two" }, h("div", {}, h("label", { for: "dl", text: "الموعد النهائي" }), dl), h("div", {}, h("label", { for: "mn", text: "الحد الأدنى للفوز" }), mn)),
    h("label", { for: "md", text: "أقصى عدد مهام يأكّدها الخادم للولد في اليوم (٠ = من غير حد)" }), md,
    h("p", { class: "hint", text: "اليوم بيبدأ ٤ الفجر. المسئول معفي من الحد عشان يصلّح الغلط." }),
    h("div", {}, h("button", { class: "btn primary", type: "button", text: "حفظ", onclick: async () => {
      const ms = dl.value ? new Date(dl.value).getTime() : null;
      if (await call(api.admin.saveSettings, { code: session.code, prize: prize.value, minPoints: Number(mn.value) || 0, deadline: ms, maxPerDay: Math.max(0, Math.round(Number(md.value) || 0)) }, "اتحفظت الإعدادات")) { draft.prize = draft.deadline = draft.min = draft.maxd = null; }
    } }))));
}
function settingsTab(d) {
  const nc = h("input", { id: "nc", type: "text", value: draft.newCode, placeholder: "كود جديد للخدام", oninput: (e) => { draft.newCode = e.target.value; } });
  return [
    h("section", { class: "card" }, h("h2", { text: "كود الخدام" }), h("div", { class: "form" },
      h("p", { class: "hint", text: "الخدام بيدخلوا من اللينك ده بالكود ده، وبيقدروا يأكّدوا المهام بس." }),
      h("div", {}, servantCode ? h("span", { class: "code", text: servantCode }) : h("span", { class: "hint", text: "لسه ما اتحددش. اضغط «ابدأ بالمهام الجاهزة» من تبويب المهام، أو اكتب كود تحت." })),
      nc,
      h("div", { class: "two" },
        h("button", { class: "btn primary", type: "button", text: "غيّر الكود", onclick: async () => { if (!nc.value.trim()) { toast("اكتب الكود الجديد الأول", true); return; } if (await call(api.admin.setServantCode, { code: session.code, newCode: nc.value }, "اتغيّر الكود")) draft.newCode = ""; } }),
        h("button", { class: "btn", type: "button", text: "كود عشوائي", onclick: () => call(api.admin.setServantCode, { code: session.code, newCode: "" }, "اتعمل كود جديد") })))),
    adminCodeCard(),
  ];
}
const nk = (x) => String(x).replace(/\s+/g, " ").trim().toLowerCase();
async function importNames(file, existing) {
  if (!window.XLSX) { toast("مكتبة الإكسيل ما اتحمّلتش. اتأكد من النت وحدّث الصفحة.", true); return; }
  let rows;
  try {
    const wb = window.XLSX.read(await file.arrayBuffer(), { type: "array" });
    rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, blankrows: false, defval: "" });
  } catch (e) { toast("مش قادر يقرا الملف. اتأكد إنه Excel أو CSV.", true); return; }
  const isHead = (v) => /^(الاسم|اسم|الأسماء|الاسماء|المخدوم|المخدومين|name|names)(\s|$)/i.test(String(v).trim());
  let col = 0, start = 0;
  if (rows.length) { const hc = rows[0].findIndex(isHead); if (hc >= 0) { col = hc; start = 1; } }
  const seen = new Set(existing.map(nk)), names = [];
  let dup = 0;
  for (let i = start; i < rows.length; i++) {
    const nm = String(rows[i][col] ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (!nm) continue;
    const k = nk(nm);
    if (seen.has(k)) { dup++; continue; }
    seen.add(k); names.push(nm);
  }
  if (!names.length) { toast(dup ? "كل الأسماء موجودة قبل كده" : "مش لاقي أسماء. حط الأسماء في العمود الأول.", true); return; }
  if (!confirm(`هتضيف ${fmt(names.length)} اسم جديد${dup ? ` (وتخطّيت ${fmt(dup)} مكرر)` : ""}. نكمل؟`)) return;
  let ok = 0;
  for (const nm of names) {
    try { await client.mutation(api.admin.addPlayer, { code: session.code, name: nm }); ok++; }
    catch (e) { toast(errMsg(e), true); break; }
  }
  toast(`اتضاف ${fmt(ok)} اسم`);
}
function adminCodeCard() {
  const a1 = h("input", { id: "a1", type: "password", autocomplete: "new-password", value: draft.a1, placeholder: "الكود الجديد (٦ على الأقل)", oninput: (e) => { draft.a1 = e.target.value; } });
  const a2 = h("input", { id: "a2", type: "password", autocomplete: "new-password", value: draft.a2, placeholder: "اكتبه تاني للتأكيد", oninput: (e) => { draft.a2 = e.target.value; } });
  const save = async () => {
    const n = a1.value.trim();
    if (n.length < 6) { toast("الكود لازم يكون ٦ حروف أو أرقام على الأقل", true); return; }
    if (n !== a2.value.trim()) { toast("الكودين مش زي بعض", true); return; }
    codeSwitch = true;
    try {
      await client.mutation(api.admin.changeAdminCode, { code: session.code, newCode: n });
      session = { name: session.name, code: n };
      saveSession();
      draft.a1 = draft.a2 = "";
      toast("اتغيّر كود المسئول. الكود الجديد هو اللي هتدخل بيه من دلوقتي");
    } catch (e) { toast(errMsg(e), true); codeSwitch = false; return; }
    codeSwitch = false;
    watchRole();
    render();
  };
  return h("section", { class: "card" }, h("h2", { text: "كود المسئول" }), h("form", { class: "form", onsubmit: (e) => { e.preventDefault(); save(); } },
    h("p", { class: "hint", text: "ده الكود بتاعك انت بس، مختلف عن كود الخدام. بعد ما تغيّره الكود القديم بيقف يشتغل. اكتب كود قوي (حروف وأرقام) ومتشاركوش مع حد." }),
    h("label", { for: "a1", text: "الكود الجديد" }), a1, a2,
    h("div", {}, h("button", { class: "btn primary", type: "submit", text: "غيّر كود المسئول" }))));
}
function playersTab(d) {
  const inp = h("input", { id: "pn", type: "text", value: draft.pname, placeholder: "اسم المتسابق", oninput: (e) => { draft.pname = e.target.value; } });
  const add = async () => { if (!inp.value.trim()) return; if (await call(api.admin.addPlayer, { code: session.code, name: inp.value }, "اتضاف")) { draft.pname = ""; inp.value = ""; } };
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } });
  const names = [...d.players].sort((a, b) => a.name.localeCompare(b.name, "ar"));
  const xl = h("input", { id: "xl", type: "file", accept: ".xlsx,.xls,.csv", onchange: async (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) { await importNames(f, d.players.map((p) => p.name)); e.target.value = ""; }
  } });
  return [
    h("section", { class: "card" }, h("h2", { text: "إضافة من ملف إكسيل" }), h("div", { class: "form" },
      h("label", { for: "xl", text: "اختار ملف الأسماء (Excel أو CSV)" }), xl,
      h("p", { class: "hint", text: "الأسماء في العمود الأول، والصف الأول ممكن يكون عنوان مكتوب فيه «الاسم». الأسماء المكررة بتتخطّى، وهتشوف العدد قبل ما يتضاف." }))),
    h("section", { class: "card" }, h("h2", { text: "المتسابقين" }),
      h("div", { class: "form" }, h("label", { for: "pn", text: "إضافة اسم واحد" }), inp, h("div", {}, h("button", { class: "btn primary", type: "button", text: "إضافة", onclick: add }))),
      ...names.map((p) => h("div", { class: "srow" }, h("span", { class: "grow", text: p.name }), h("span", { class: "hint", text: `${fmt(p.score)} درجة` }),
        h("button", { class: "btn danger small", type: "button", text: "حذف", onclick: async () => { if (confirm(`تحذف ${p.name} وكل تأكيداته؟`)) { open.delete(p.id); await call(api.admin.removePlayer, { code: session.code, playerId: p.id }, "اتحذف"); } } })))),
  ];
}

/* ---------- سجل النشاط (للمسئول) ---------- */
const stamp = (at) => new Date(at).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" });
function logTab() {
  if (!logData) return [stateCard("بيحمّل السجل…")];
  const per = new Map();
  logData.forEach((l) => per.set(l.by, (per.get(l.by) || 0) + 1));
  const chips = h("div", { class: "chips" },
    h("button", { class: "btn small" + (logOnlyRemoved ? " gold" : ""), type: "button", text: "اللي اتشالت بس", onclick: () => { logOnlyRemoved = !logOnlyRemoved; render(); } }),
    ...[...per.entries()].map(([name, n]) => h("button", { class: "btn small" + (arNorm(logQ) === arNorm(name) ? " gold" : ""), type: "button", text: `${name} (${fmt(n)})`, onclick: () => { logQ = arNorm(logQ) === arNorm(name) ? "" : name; render(); } })));
  const list = h("div", {});
  const paint = () => {
    const q = arNorm(logQ);
    list.textContent = "";
    const rows = logData.filter((l) => (!logOnlyRemoved || l.action === "remove") && (!q || arNorm(`${l.by} ${l.player} ${l.task}`).includes(q)));
    if (!rows.length) { list.appendChild(h("div", { class: "empty", text: logData.length ? "مفيش نتايج بالفلتر ده." : "لسه مفيش نشاط." })); return; }
    rows.forEach((l) => {
      const add = l.action === "add";
      const act = l.via === "undo" ? " (تراجع)" : l.via === "restore" ? " (استرجاع من المسئول)" : "";
      let side;
      if (l.current === null) side = h("span", { class: "hint", text: "اتمسح المتسابق أو المهمة" });
      else if ((add && l.current === false) || (!add && l.current === true)) side = h("span", { class: "hint", text: add ? "اتلغت بعد كده" : "متأكدة دلوقتي" });
      else side = h("button", { class: "btn small" + (add ? "" : " gold"), type: "button", text: add ? "إلغاء التأكيد" : "رجّعها", onclick: () => call(api.admin.restoreLog, { code: session.code, logId: l.id, by: session.name }, add ? "اتلغى" : "اترجعت") });
      list.appendChild(h("div", { class: "logrow " + (add ? "ad" : "rm") },
        h("div", { class: "grow" },
          h("div", {}, h("b", { text: l.by }), ` ${add ? "أكّد" : "شال"} «${l.task}» ${add ? "لـ" : "من"} `, h("b", { text: l.player }), ` (${add ? "+" : "−"}${fmt(l.points)})${act}`),
          h("small", { class: "hint", text: `${stamp(l.at)} · ${ago(l.at)}` })),
        side));
    });
  };
  const inp = h("input", { type: "search", value: logQ, placeholder: "دوّر باسم خادم أو مخدوم أو مهمة", autocomplete: "off", "aria-label": "بحث في السجل", oninput: (e) => { logQ = e.target.value; paint(); } });
  paint();
  return [h("section", { class: "card" }, h("h2", { text: "سجل النشاط" }), h("div", { class: "form" },
    h("p", { class: "hint", text: "كل تأكيد أو إلغاء بيتسجّل هنا بالخادم والوقت. لو خادم شال حاجة بالغلط تقدر ترجّعها بضغطة. السجل ده للمسئول بس. آخر ٣٠٠ حركة." }),
    inp, chips), list)];
}

/* ---------- النسخ الاحتياطي والأرشيف ---------- */
function downloadBlob(name, blob) {
  const a = h("a", { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
async function exportBackup(kind) {
  if (backupBusy) return;
  backupBusy = true;
  try {
    const d = await client.query(api.admin.exportAll, { code: session.code });
    const day = new Date().toISOString().slice(0, 10);
    if (kind === "json") {
      downloadBlob(`leaderboard-backup-${day}.json`, new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }));
    } else {
      if (!window.XLSX) { toast("مكتبة الإكسل ما اتحمّلتش. اتأكد من النت وحدّث الصفحة.", true); return; }
      const X = window.XLSX, sc = new Map(d.players.map((n) => [n, { n: 0, s: 0 }]));
      d.completions.forEach((c) => { const r = sc.get(c.player) || { n: 0, s: 0 }; r.n += 1; r.s += c.points; sc.set(c.player, r); });
      const rank = [...sc.entries()].sort((a, b) => b[1].s - a[1].s || a[0].localeCompare(b[0], "ar")).map(([name, r], i) => ({ "الترتيب": i + 1, "الاسم": name, "الدرجة": r.s, "عدد المهام": r.n }));
      const wb = X.utils.book_new();
      const add = (name, rows) => X.utils.book_append_sheet(wb, X.utils.json_to_sheet(rows.length ? rows : [{ "—": "فاضي" }]), name);
      add("الترتيب", rank);
      add("الإنجازات", d.completions.map((c) => ({ "المتسابق": c.player, "المهمة": c.task, "الدرجة": c.points, "أكّدها": c.by, "الوقت": stamp(c.at) })));
      add("السجل", d.logs.map((l) => ({ "الوقت": stamp(l.at), "الخادم": l.by, "المتسابق": l.player, "المهمة": l.task, "الإجراء": l.action === "add" ? "تأكيد" : "إلغاء", "الدرجة": l.points })));
      add("الأرشيف", d.archives.map((r) => ({ "المسابقة": r.name, "التاريخ": stamp(r.endedAt), "الجايزة": r.prize, "الفايز": r.winner || "—", "عدد المتسابقين": r.playersCount })));
      wb.Workbook = { Views: [{ RTL: true }] };
      X.writeFile(wb, `leaderboard-${day}.xlsx`);
    }
    toast("نزلت النسخة");
  } catch (e) { toast(errMsg(e), true); }
  finally { backupBusy = false; }
}
function startBox() {
  const upd = () => { const n = Math.round(Number(draft.sdays ?? "14") || 0); return n > 0 ? `العدّاد هيشتغل دلوقتي وهيخلص ${stamp(Date.now() + n * 864e5)}` : "من غير مدة: هيمشي بالموعد اللي ظبطته في الإعدادات (لو فيه)."; };
  const note = h("p", { class: "hint", text: upd() });
  const inp = h("input", { id: "sd", type: "number", inputmode: "numeric", min: "0", max: "120", value: draft.sdays ?? "14", "aria-label": "مدة المسابقة بالأيام", oninput: (e) => { draft.sdays = e.target.value; note.textContent = upd(); } });
  return h("div", { class: "sbox" }, h("label", { class: "sb-l", for: "sd" }, "مدة المسابقة بالأيام"), h("div", { class: "sb-r" }, inp, h("span", { text: "يوم" })), note,
    h("button", { class: "btn primary", type: "button", text: "ابدأ المسابقة وشغّل العدّاد", onclick: async () => {
      const n = Math.round(Number(inp.value) || 0);
      const args = { code: session.code }; if (n > 0) args.deadline = Date.now() + n * 864e5;
      if (await call(api.admin.startContest, args, "بدأت المسابقة الجديدة والعدّاد اشتغل")) draft.sdays = null;
      render();
    } }));
}
function endContestCard(d) {
  const L = d.league, lk = d.settings && d.settings.lock;
  const no = L ? L.contests.length + 1 : null;
  const minP = d.settings ? d.settings.minPoints : 0;
  const qualNow = minP > 0 ? [...d.players].filter((p) => p.score >= minP).sort((a, b) => b.score - a.score) : [];
  if (d.settings && d.settings.waiting) {
    const st = d.settings;
    return h("section", { class: "card" }, h("h2", { text: no ? `المسابقة الجديدة (رقم ${fmt(no)}) لسه ما بدأتش` : "المسابقة الجديدة لسه ما بدأتش" }), h("div", { class: "form" },
      h("p", { class: "hint", text: "الجمهور شايف دلوقتي شاشة نتيجة المسابقة اللي فاتت. اكتب المهام الجديدة من «المهام» تحت، وظبّط الجايزة والموعد فوق، وبعدين ابدأ." }),
      h("ul", {}, h("li", { text: `المهام: ${fmt(d.tasks.length)} مهمة، مجموعها ${fmt(d.total)} درجة` }), h("li", { text: `الحد الأدنى للفوز: ${fmt(st.minPoints)} · الجايزة: ${st.prize || "—"}` }),
        h("li", { text: st.deadline ? `موعد نهائي متظبط: ${stamp(st.deadline)} (بيتغيّر لو حطّيت مدة تحت)` : "مفيش موعد نهائي لسه، حط مدة بالأيام تحت." })),
      startBox(),
      archData && archData[0] && archData[0].undo ? h("div", {}, h("button", { class: "btn" + (confirmUndo ? " danger" : ""), type: "button", text: confirmUndo ? "أيوه، رجّع المسابقة اللي فاتت" : "تراجع عن إنهاء المسابقة (بالغلط)", onclick: async () => {
        if (!confirmUndo) { confirmUndo = true; clearTimeout(undoTimer2); undoTimer2 = setTimeout(() => { confirmUndo = false; render(); }, 8000); render(); return; }
        confirmUndo = false; clearTimeout(undoTimer2);
        await call(api.admin.undoLastContest, { code: session.code }, "اتراجعنا: الدرجات رجعت زي ما كانت");
        render();
      } })) : null));
  }
  const go = h("button", { class: "btn" + (confirmNew ? " danger" : " primary"), type: "button", text: confirmNew ? "أيوه، رحّل الدرجات وابدأ المسابقة التالية" : "إنهاء المسابقة وترحيل الدرجات", onclick: async () => {
    if (!confirmNew) { confirmNew = true; clearTimeout(confirmTimer); confirmTimer = setTimeout(() => { confirmNew = false; render(); }, 12000); render(); return; }
    confirmNew = false; clearTimeout(confirmTimer);
    if (await call(api.admin.startNewContest, { code: session.code, name: "" }, "اتأرشفت المسابقة واتصفّر العدّاد")) open.clear();
    render();
  } });
  return h("section", { class: "card" }, h("h2", { text: no ? `المسابقة الحالية (رقم ${fmt(no)} من ${fmt(L.planned)})` : "المسابقة الحالية" }), h("div", { class: "form" },
    h("p", { class: "hint", text: lk ? `وقفت أوتوماتيك: ${lk.name} وصل لـ ${fmt(lk.score)} درجة، ومفيش خادم يقدر يضيف درجات.` : "شغّالة. هتقفل لوحدها مع أول واحد يوصل للحد الأدنى للفوز." }),
    h("div", { class: "two" }, go, lk ? h("button", { class: "btn", type: "button", text: "فتح المسابقة تاني (لو القفل بالغلط)", onclick: () => call(api.admin.unlockContest, { code: session.code }, "اتفتحت المسابقة") }) : null),
    (() => {
      const last = archData && archData[0], fresh = d.players.every((x) => x.score <= 0);
      if (!last || !last.undo || !fresh) return null;
      return h("div", { class: "form" }, h("p", { class: "hint", text: `اتأرشفت «${last.name}» من شوية.` }),
        h("button", { class: "btn" + (confirmUndo ? " danger" : ""), type: "button", text: confirmUndo ? "أيوه، رجّع المسابقة" : "تراجع عن إنهاء المسابقة (بالغلط)", onclick: async () => {
          if (!confirmUndo) { confirmUndo = true; clearTimeout(undoTimer2); undoTimer2 = setTimeout(() => { confirmUndo = false; render(); }, 8000); render(); return; }
          confirmUndo = false; clearTimeout(undoTimer2);
          await call(api.admin.undoLastContest, { code: session.code }, "اتراجعنا: الدرجات رجعت زي ما كانت");
          render();
        } }),
        confirmUndo ? h("p", { class: "err", text: "الدرجات والقفل والموعد هيرجعوا، والمسابقة دي هتتمسح من الأرشيف والدوري. اضغط تاني للتأكيد." }) : null);
    })(),
    confirmNew ? h("div", { class: "warn", role: "alert" },
      h("b", { text: "تأكيد الترحيل" }),
      h("ul", {}, h("li", { text: "الجمهور هيشوف شاشة النتيجة: " + (qualNow.length ? `المتأهلين (${qualNow.map((x) => x.name).join("، ")}) والهدية تحتهم، ومكتوب «استنوا توزيع الهدية في الاجتماع الجاي» و«انتظروا المسابقة الجديدة».` : "محدش وصل للحد الأدنى، ومكتوب «انتظروا المسابقة الجديدة».") }),
        h("li", { text: "المسابقة بنتايجها بتتحفظ في الأرشيف." }),
        h("li", { text: L ? "درجات كل متسابق بتتضاف لرصيده في الدوري الكبير، حتى اللي ما كسبش." : "لسه مفيش دوري كبير شغّال، فالدرجات هتتحفظ في الأرشيف بس." }),
        h("li", { text: "درجات المسابقة الحالية بتتصفّر، والمهام والأسماء والجايزة زي ما هي، والوقت النهائي بيتمسح." }),
        h("li", { text: "اضغط الزرار تاني للتأكيد، أو استنى وهيتلغى." }))) : null));
}
function leagueTab(d) {
  const L = d.league;
  const nm = h("input", { id: "ln", type: "text", value: draft.lname ?? (L ? L.name : "الدوري الكبير"), oninput: (e) => { draft.lname = e.target.value; } });
  const pz = h("input", { id: "lp", type: "text", value: draft.lprize ?? (L ? L.prize : ""), placeholder: "اسم الهدية الكبرى", oninput: (e) => { draft.lprize = e.target.value; } });
  const pl = h("input", { id: "lc", type: "number", min: "1", max: "100", value: String(draft.lplan ?? (L ? L.planned : 10)), oninput: (e) => { draft.lplan = e.target.value; } });
  const end = h("button", { class: "btn danger", type: "button", text: confirmEnd ? "أيوه، أنهي الدوري وأعلن الفايز" : "إنهاء الدوري وإعلان الفايز", onclick: async () => {
    if (!confirmEnd) { confirmEnd = true; clearTimeout(endTimer); endTimer = setTimeout(() => { confirmEnd = false; render(); }, 10000); render(); return; }
    confirmEnd = false; clearTimeout(endTimer);
    if (await call(api.admin.endLeague, { code: session.code }, "اتحفظ الدوري وخلص")) draft.lname = draft.lprize = draft.lplan = null;
    render();
  } });
  const top = L ? L.ranking.slice(0, 5) : [];
  return [
    h("section", { class: "card" }, h("h2", { text: "إعدادات الدوري الكبير" }), h("div", { class: "form" },
      h("p", { class: "hint", text: L ? "الدوري بيجمع درجات المسابقات اللي بتتأرشف، وكل واحد بيحتفظ بدرجاته حتى لو ما كسبش." : "لسه ما بدأش دوري. اكتب الاسم والهدية وعدد المسابقات واضغط حفظ، وكل مسابقة بعد كده بتتجمع درجاتها." }),
      h("label", { for: "ln", text: "اسم الدوري" }), nm,
      h("div", { class: "two" }, h("div", {}, h("label", { for: "lp", text: "الهدية الكبرى" }), pz), h("div", {}, h("label", { for: "lc", text: "عدد المسابقات المخطط" }), pl)),
      h("div", {}, h("button", { class: "btn primary", type: "button", text: L ? "حفظ" : "ابدأ الدوري الكبير", onclick: async () => {
        if (await call(api.admin.saveLeague, { code: session.code, name: nm.value, prize: pz.value, planned: Number(pl.value) || 10 }, "اتحفظ الدوري")) draft.lname = draft.lprize = draft.lplan = null;
      } })))),
    L ? h("section", { class: "card" }, h("h2", { text: `المسابقات اللي خلصت (${fmt(L.contests.length)} من ${fmt(L.planned)})` }), h("div", { class: "form" },
      ...L.contests.map((c) => h("div", { class: "lgrow" }, h("b", { text: `${fmt(c.no)}. ${c.name}` }), h("span", { text: `الفايز: ${c.winner || "محدش"}` }))),
      L.contests.length ? null : h("p", { class: "hint", text: "لسه مفيش." }),
      top.length ? h("p", { class: "hint", text: "المتصدرين: " + top.map((r) => `${r.name} (${fmt(r.total)})`).join("، ") }) : null,
      h("div", {}, end),
      confirmEnd ? h("p", { class: "err", text: "الدوري هيتحفظ في الدوريات القديمة، ولازم تبدأ دوري جديد بعده. اضغط تاني للتأكيد." }) : null)) : null,
  ];
}
function backupTab(d) {
  const arch = (archData || []).map((r) => {
    const key = "ar:" + r.id, isOpen = open.has(key);
    return h("div", { class: "row" },
      h("button", { class: "head arch", type: "button", "aria-expanded": String(isOpen), onclick: () => { isOpen ? open.delete(key) : open.add(key); render(); } },
        h("span", { class: "rank", text: "🏆" }),
        h("span", {}, h("span", { class: "name", text: r.name }), h("span", { class: "status", text: `${stamp(r.endedAt)} · الجايزة: ${r.prize} · الفايز: ${r.winner || "محدش وصل للحد الأدنى"}` })),
        h("span", { class: "score" }, h("b", { text: fmt(r.rankedCount) }), h("span", { text: "أخدوا درجات" }))),
      isOpen ? h("div", { class: "detail" }, ...r.top.map((x, i) => h("div", { class: "t" }, h("span", { class: "mk on", text: fmt(i + 1) }), h("span", { text: x.name }), h("span", { class: "pts", text: `${fmt(x.score)} من ${fmt(r.total)}` }))),
        r.rankedCount > r.top.length ? h("p", { class: "hint", text: `ده أعلى ${fmt(r.top.length)}. الترتيب الكامل في ملف النسخة الاحتياطية.` }) : null) : null);
  });
  return [
    h("section", { class: "card" }, h("h2", { text: "نسخة احتياطية" }), h("div", { class: "form" },
      h("p", { class: "hint", text: "نزّل كل البيانات (المتسابقين والمهام والتأكيدات والسجل والأرشيف). خلّي نسخة عندك قبل أي تعديل كبير." }),
      h("div", { class: "two" },
        h("button", { class: "btn gold", type: "button", text: "نزّل نسخة كاملة (JSON)", onclick: () => exportBackup("json") }),
        h("button", { class: "btn primary", type: "button", text: "نزّل إكسل", onclick: () => exportBackup("xlsx") })))),
    h("section", { class: "card" }, h("h2", { text: "إنهاء المسابقة" }), h("div", { class: "form" }, h("p", { class: "hint", text: "إنهاء المسابقة وترحيل الدرجات للدوري الكبير بقى من تبويب «الدوري الكبير». نزّل نسخة احتياطية قبلها." }))),
    h("section", { class: "card" }, h("h2", { text: "الأرشيف" }),
      archData === null ? h("div", { class: "empty", text: "بيحمّل…" }) : archData.length ? null : h("div", { class: "empty", text: "لسه مفيش مسابقات في الأرشيف." }), ...arch),
  ];
}
function presentTab() {
  return [h("section", { class: "card" }, h("h2", { text: "العرض والتحميل" }), h("div", { class: "form" },
    h("p", { class: "hint", text: "سلايدين: المهام، ولوحة الصدارة بآخر تحديث. نزّل الملف كل أسبوع قبل ما تعرضه." }),
    h("button", { class: "btn gold", type: "button", text: "عرض شاشة كاملة", onclick: () => { presentIdx = 0; render(); } }),
    h("button", { class: "btn primary", type: "button", text: "تنزيل ملف PowerPoint", onclick: () => makePptx() })))];
}

async function uploadFile(file) {
  const url = await client.mutation(api.admin.generateUploadUrl, { code: session.code });
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
  if (!r.ok) throw new Error("upload failed");
  return (await r.json()).storageId;
}
function themeTab() {
  if (!themeDraft) themeDraft = editableOf(currentTheme());
  const dr = themeDraft, saved = currentTheme();
  const live = () => applyTheme(effectiveTheme());
  const COLORS = [["primary", "اللون الأساسي (أزرار وعناوين)"], ["header", "الهيدر والشاشات الغامقة"], ["accent", "الذهبي (التمييز)"], ["accent2", "الحدود والتفاصيل"], ["bg", "خلفية الصفحة"], ["surface", "خلفية الكروت"], ["ink", "لون الكلام"], ["muted", "لون الكلام الخفيف"], ["line", "لون الخطوط"], ["tint", "التظليل الخفيف"]];
  const bar = h("div", { class: "stickybar" }, h("div", { class: "kid" },
    h("div", { class: "grow" }, h("b", { text: "المظهر" }), h("small", { text: "التغيير بيظهر قدامك على طول. اضغط حفظ عشان يظهر للكل." })),
    h("button", { class: "btn primary", type: "button", text: "حفظ المظهر", onclick: async () => {
      if (await call(api.admin.saveTheme, { code: session.code, theme: dr }, "اتحفظ المظهر")) {
        data = { ...data, theme: { ...saved, ...dr, colors: { ...dr.colors }, show: { ...dr.show } } };
        themeDraft = null; render();
      }
    } }),
    h("button", { class: "btn", type: "button", text: "تراجع", onclick: () => { themeDraft = null; render(); } })));

  const presets = h("section", { class: "card" }, h("h2", { text: "قوالب جاهزة" }), h("div", { class: "form" },
    h("div", { class: "chips" }, ...PRESETS.map((p) => h("button", { class: "btn", type: "button", text: p.name, onclick: () => { dr.colors = { ...p.colors }; render(); } }))),
    h("p", { class: "hint", text: "اختار قالب كبداية وبعدها عدّل أي لون براحتك." }),
    h("div", {}, h("button", { class: "btn danger small", type: "button", text: "رجّع المظهر الأصلي كله", onclick: () => { themeDraft = editableOf(DEFAULT_THEME); render(); } }))));

  const colors = h("section", { class: "card" }, h("h2", { text: "الألوان" }), h("div", { class: "form" },
    h("div", { class: "colors" }, ...COLORS.map(([k, label]) => h("label", { class: "f" }, label, h("input", { type: "color", value: dr.colors[k], oninput: (e) => { dr.colors[k] = e.target.value; live(); } }))))));

  const fontField = (key, label) => {
    const hasFile = !!saved[key + "Url"];
    const sel = h("select", { "aria-label": label, onchange: (e) => { dr[key] = e.target.value; live(); } },
      ...FONTS.map((f) => h("option", { value: f.name, text: f.name })),
      hasFile ? h("option", { value: "__custom", text: "الخط اللي رفعته" }) : null);
    sel.value = dr[key];
    const file = h("input", { type: "file", accept: ".woff2,.woff,.ttf,.otf", onchange: async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      if (f.size > 2e6) { toast("الخط كبير، أقصى حجم ٢ ميجا", true); e.target.value = ""; return; }
      try {
        toast("بيرفع الخط…");
        const id = await uploadFile(f);
        await client.mutation(api.admin.setThemeFile, { code: session.code, kind: key, storageId: id });
        dr[key] = "__custom"; toast("اترفع الخط"); render();
      } catch (err) { toast(errMsg(err), true); }
      e.target.value = "";
    } });
    return h("div", { class: "f" }, label, sel,
      h("label", { class: "f" }, "أو ارفع ملف خط (woff2 / ttf / otf)", file),
      hasFile ? h("div", {}, h("button", { class: "btn small danger", type: "button", text: "امسح الخط اللي رفعته", onclick: async () => {
        await call(api.admin.clearThemeFile, { code: session.code, kind: key }, "اتمسح");
        if (dr[key] === "__custom") dr[key] = DEFAULT_THEME[key];
        render();
      } })) : null);
  };
  const fonts = h("section", { class: "card" }, h("h2", { text: "الخطوط" }), h("div", { class: "form" },
    fontField("titleFont", "خط العناوين"), fontField("bodyFont", "خط الكلام"),
    h("p", { class: "hint", text: "الخط اللي ترفعه بيظهر لكل اللي بيفتحوا الصفحة. لازم يدعم العربي، والأحسن woff2 لأنه أخف." })));

  const scaleOut = h("span", { class: "hint", text: `${fmt(Math.round(dr.scale * 100))}٪` });
  const radiusOut = h("span", { class: "hint", text: `${fmt(dr.radius)} بكسل` });
  const shape = h("section", { class: "card" }, h("h2", { text: "الحجم والشكل" }), h("div", { class: "form" },
    h("label", { class: "f" }, "حجم الخط والصفحة ", scaleOut, h("input", { type: "range", min: "85", max: "125", step: "5", value: String(Math.round(dr.scale * 100)), oninput: (e) => { dr.scale = Number(e.target.value) / 100; scaleOut.textContent = `${fmt(e.target.value)}٪`; live(); } })),
    h("label", { class: "f" }, "استدارة الزوايا ", radiusOut, h("input", { type: "range", min: "0", max: "28", step: "2", value: String(dr.radius), oninput: (e) => { dr.radius = Number(e.target.value); radiusOut.textContent = `${fmt(e.target.value)} بكسل`; live(); } }))));

  const logoInput = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/svg+xml", onchange: async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    if (f.size > 1e6) { toast("اللوجو كبير، أقصى حجم ١ ميجا", true); e.target.value = ""; return; }
    try {
      toast("بيرفع اللوجو…");
      const id = await uploadFile(f);
      await client.mutation(api.admin.setThemeFile, { code: session.code, kind: "logo", storageId: id });
      toast("اترفع اللوجو");
    } catch (err) { toast(errMsg(err), true); }
    e.target.value = "";
  } });
  const toggle = (key, label) => h("label", { class: "tog" }, h("input", { type: "checkbox", checked: !!dr.show[key], onchange: (e) => { dr.show[key] = e.target.checked; } }), label);
  const page = h("section", { class: "card" }, h("h2", { text: "الصفحة" }), h("div", { class: "form" },
    h("label", { class: "f" }, "اسم الأسرة (العنوان فوق)", h("input", { type: "text", value: dr.siteTitle, oninput: (e) => { dr.siteTitle = e.target.value; } })),
    h("label", { class: "f" }, "العنوان الفرعي", h("input", { type: "text", value: dr.siteSub, oninput: (e) => { dr.siteSub = e.target.value; } })),
    h("label", { class: "f" }, "اللوجو (صورة)", logoInput),
    saved.logoUrl ? h("div", {}, h("button", { class: "btn small danger", type: "button", text: "رجّع اللوجو الأصلي", onclick: () => call(api.admin.clearThemeFile, { code: session.code, kind: "logo" }, "رجع اللوجو الأصلي") })) : null,
    h("p", { class: "hint", text: "الأجزاء اللي تظهر في الصفحة العامة:" }),
    toggle("podium", "منصة المراكز الأولى"), toggle("feed", "آخر الأخبار"), toggle("note", "جملة «نفّذ المهام وابعت الإثبات» تحت المهام")));
  return [bar, seasonCard(), presets, colors, fonts, shape, page];
}
function seasonCard() {
  const st = (data && data.settings) || {};
  const auto = SEASONS.find((x) => x.key === seasonFor(new Date()));
  const cur = draft.sn ?? (st.season || "auto"), fx = draft.sfx ?? (st.seasonFx !== false);
  const sel = h("select", { id: "sn", onchange: (e) => { draft.sn = e.target.value; } },
    h("option", { value: "auto", selected: cur === "auto", text: `تلقائي حسب التاريخ (دلوقتي: ${auto.name})` }),
    ...SEASONS.map((x) => h("option", { value: x.key, selected: cur === x.key, text: x.key === "annual" ? "سنوي (من غير موسم)" : `${x.name} (${x.dates})` })));
  const cb = h("input", { type: "checkbox", checked: fx, onchange: (e) => { draft.sfx = e.target.checked; } });
  return h("section", { class: "card" }, h("h2", { text: "موسم الصفحة العامة" }), h("div", { class: "form" },
    h("p", { class: "hint", text: "الصفحة العامة بتغيّر لونها وزينة اللوجو والآية حسب موسم السنة القبطية لوحدها. تقدر تثبّت موسم معيّن أو تقفل التأثيرات." }),
    h("label", { class: "f", for: "sn", text: "الموسم" }), sel,
    h("label", { class: "tog" }, cb, "تأثيرات الحركة (تلج، نجوم، شرارات، بتلات)"),
    h("div", {}, h("button", { class: "btn primary", type: "button", text: "حفظ الموسم", onclick: async () => {
      if (await call(api.admin.saveSeason, { code: session.code, season: sel.value === "auto" ? null : sel.value, fx: cb.checked }, "اتحفظ الموسم")) { draft.sn = draft.sfx = null; }
    } })),
    h("b", { text: "جرّب موسم من غير ما تحفظه" }),
    h("p", { class: "hint", text: "بيفتح الصفحة العامة بالموسم ده عندك إنت بس، وفيه زرار صغير تلغي بيه المعاينة." }),
    h("div", { class: "chips" }, ...SEASONS.map((x) => h("button", { class: "btn small", type: "button", text: x.name, onclick: () => { try { sessionStorage.setItem("lb_season_preview", x.key); } catch (e) { /* عادي */ } location.hash = ""; } })))));
}
const ico = (paths) => { const e = h("span", { class: "ico", "aria-hidden": "true" }); e.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`; return e; };
const ICONS = {
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.5c2 .8 3 2.5 3 5.5"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  clock: '<path d="M12 8v4l3 2M21 12a9 9 0 1 1-3-6.7M21 3v5h-5"/>',
  screen: '<rect x="3" y="3" width="18" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  dots: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  home: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  menu: '<path d="M3 7h18M3 12h18M3 17h18"/>',
  brush: '<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2-.6-1.2.3-2.5 1.7-2.5H17a4 4 0 0 0 4-4c0-5-4-9.5-9-9.5z"/>',
  save: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
};
const go = (t) => { tab = t; window.scrollTo(0, 0); render(); };
const PARENT = { confirm: "home", contest: "home", tasks: "home", players: "home", results: "home", log: "home", present: "home", more: "home", theme: "home", backup: "home", codes: "home" };
// ٥ أقسام بس: كل قسم فيه صفحات فرعية بتتبدّل بشريط فوق
const GROUPS = { items: ["tasks", "players"], setup: ["contest", "theme", "codes", "present"], archive: ["results", "log", "backup"] };
const GTITLE = { items: "المهام والمتسابقين", setup: "الإعداد", archive: "الأرشيف والنتايج" };
const SEG = { tasks: "المهام", players: "المتسابقين", contest: "المسابقة", theme: "المظهر", codes: "الأكواد", present: "العرض", results: "النتايج والدوري", log: "سجل النشاط", backup: "النسخ والأرشيف" };
const groupOf = (t) => Object.keys(GROUPS).find((g) => GROUPS[g].includes(t));
function segBar() {
  const g = groupOf(tab);
  if (!g) return null;
  return h("div", { class: "seg", role: "tablist", "aria-label": GTITLE[g] }, ...GROUPS[g].map((k) => h("button", { class: k === tab ? "on" : "", type: "button", role: "tab", "aria-selected": k === tab ? "true" : "false", text: SEG[k], onclick: () => go(k) })));
}
const TITLE = { confirm: "تأكيد المهام", contest: "المسابقة", tasks: "المهام", players: "المتسابقين", results: "النتايج والدوري", log: "سجل النشاط", present: "العرض والتحميل", more: "القائمة", theme: "المظهر", backup: "النسخ الاحتياطية والأرشيف", codes: "الأكواد" };
function shortLeft(dl) {
  if (!dl) return "من غير موعد نهائي";
  const ms = dl - Date.now();
  if (ms <= 0) return "الموعد عدّى";
  const days = Math.floor(ms / 864e5);
  return days >= 1 ? `باقي ${fmt(days)} يوم` : `باقي ${fmt(Math.max(1, Math.floor(ms / 36e5)))} ساعة`;
}
function stepper(wt, lk) {
  const cur = wt ? 1 : lk ? 3 : 2;
  const st = (n, label) => h("span", { class: "stp" + (n < cur ? " done" : n === cur ? " cur" : "") }, h("i", { text: n < cur ? "✓" : fmt(n) }), label);
  return h("div", { class: "stepper", "aria-label": "مراحل المسابقة" }, st(1, "جهّز"), h("span", { class: "ln" }), st(2, "شغّالة"), h("span", { class: "ln" }), st(3, "انتهت"));
}
function liveBoard(d) {
  const s = d.settings, minP = s.minPoints || 0, lim = s.maxPerDay !== undefined ? s.maxPerDay : 2, today = dayOfMs(Date.now());
  const ranked = [...d.players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "ar"));
  const rankOf = new Map(ranked.map((p, i) => [p.id, i + 1]));
  if (hsel && !rankOf.has(hsel)) hsel = null;
  const list = h("div", { class: "krows" });
  const paint = () => {
    const q = arNorm(hq); list.textContent = "";
    const rows = ranked.filter((p) => !q || arNorm(p.name).includes(q));
    if (!rows.length) { list.appendChild(h("div", { class: "empty", text: ranked.length ? "مفيش اسم بالشكل ده." : "لسه مفيش متسابقين." })); return; }
    rows.forEach((p) => {
      const n = p.done.filter((x) => dayOfMs(x.at) === today).length;
      const pct = minP > 0 ? Math.min(100, Math.round(p.score / minP * 100)) : 0;
      list.appendChild(h("button", { class: "krow" + (hsel === p.id ? " on" : ""), type: "button", onclick: () => { hsel = hsel === p.id ? null : p.id; sheetScroll = 0; render(); } },
        h("span", { class: "rk", text: fmt(rankOf.get(p.id)) }), h("span", { class: "nm", text: p.name }),
        lim > 0 ? h("span", { class: "tchip" + (n >= lim ? " full" : ""), text: `${fmt(n)}/${fmt(lim)}` }) : h("span", {}),
        h("span", { class: "sc", text: fmt(p.score) }), h("div", { class: "bar" }, h("i", { style: `width:${pct}%` }))));
    });
  };
  const inp = h("input", { type: "search", value: hq, placeholder: "دوّر على اسم", autocomplete: "off", "aria-label": "بحث عن متسابق", oninput: (e) => { hq = e.target.value; paint(); } });
  paint();
  const rank = h("section", { class: "card lv-rank" }, h("h2", { text: "الترتيب اللايف" }), h("div", { class: "form" }, inp, list,
    h("p", { class: "hint", text: "اضغط على أي اسم تفتح ورقته وتعلّم أو تشيل أي مهمة. الرقم الصغير هو مهام النهاردة." })));
  const hp = hsel && d.players.find((x) => x.id === hsel);
  const side = h("div", { class: "lv-side" }, hp ? h("div", { class: "scrim", onclick: () => { hsel = null; render(); } }) : null, hp ? kidSheet(d, hp, rankOf.get(hsel)) : null, adminFeed());
  return h("div", { class: "lvg" }, rank, side, previewCard(d));
}
function kidSheet(d, p, rk) {
  const s = d.settings, minP = s.minPoints || 0, lim = s.maxPerDay !== undefined ? s.maxPerDay : 2;
  const todayN = p.done.filter((x) => dayOfMs(x.at) === dayOfMs(Date.now())).length;
  const locked = !!(s.waiting || s.lock);
  const done = new Map(p.done.map((x) => [x.t, x]));
  const pct = minP > 0 ? Math.min(100, Math.round(p.score / minP * 100)) : 0;
  const el = h("section", { class: "sheet", role: "dialog", "aria-label": `ورقة ${p.name}`, onscroll: (e) => { sheetScroll = e.target.scrollTop; } },
    h("div", { class: "grip" }),
    h("div", { class: "sh-top" }, h("div", { class: "grow" }, h("b", { text: p.name }), h("small", { text: `المركز ${fmt(rk)}` })), h("div", { class: "sh-sc" }, h("b", { text: fmt(p.score) }), h("small", { text: minP > 0 ? `من ${fmt(minP)}` : "درجة" }))),
    h("div", { class: "bar" }, h("i", { style: `width:${pct}%` })),
    h("p", { class: "hint", text: locked ? "المسابقة مقفولة دلوقتي، مفيش تعديل." : lim > 0 ? `النهاردة ${fmt(todayN)} من ${fmt(lim)}. المسئول معفي من الحد.` : "من غير حد يومي." }),
    h("b", { text: "المهام" }),
    ...d.tasks.map((t) => {
      const x = done.get(t.id), on = x !== undefined;
      return h("label", { class: "chk" },
        h("input", { type: "checkbox", checked: on, disabled: locked, onchange: async (e) => {
          const want = e.target.checked, box = e.target;
          if (!(await call(api.board.confirm, { code: session.code, by: session.name, playerId: p.id, taskId: t.id, done: want }, want ? "اتأكدت ✓" : "اتلغت"))) box.checked = !want;
        } }),
        h("span", {}, t.title, on ? h("small", { text: `أكّدها ${x.by} · ${ago(x.at)}` }) : null), h("span", { class: "pts", text: fmt(t.points) }));
    }),
    h("button", { class: "btn primary", type: "button", text: "تمام", onclick: () => { hsel = null; render(); } }));
  requestAnimationFrame(() => { el.scrollTop = sheetScroll; });
  return el;
}
function adminFeed() {
  const rows = (logData || []).slice(0, 5);
  return h("section", { class: "card feed" }, h("h2", { text: "آخر ما حصل" }), h("div", { class: "form" },
    logData === null ? h("div", { class: "empty", text: "بيحمّل…" }) : rows.length ? null : h("div", { class: "empty", text: "لسه مفيش نشاط." }),
    ...rows.map((l) => {
      const add = l.action === "add";
      let side;
      if (l.current === null) side = h("span", { class: "hint", text: "اتمسح" });
      else if ((add && l.current === false) || (!add && l.current === true)) side = h("span", { class: "hint", text: add ? "اتلغت" : "متأكدة" });
      else side = h("button", { class: "btn small" + (add ? "" : " gold"), type: "button", text: add ? "تراجع" : "رجّعها", onclick: () => call(api.admin.restoreLog, { code: session.code, logId: l.id, by: session.name }, add ? "اتلغى" : "اترجعت") });
      return h("div", { class: "logrow " + (add ? "ad" : "rm") }, h("div", { class: "grow" },
        h("div", {}, h("b", { text: l.by }), ` ${add ? "أكّد" : "شال"} «${l.task}» ${add ? "لـ" : "من"} `, h("b", { text: l.player })), h("small", { class: "hint", text: ago(l.at) })), side);
    }),
    h("button", { class: "adm-row", type: "button", onclick: () => go("log") }, h("span", { class: "grow", text: "كل السجل" }), h("span", { class: "chev", text: "‹" }))));
}
function previewCard(d) {
  const s = d.settings, th = effectiveTheme();
  const top = [...d.players].filter((p) => p.score > 0).sort((a, b) => b.score - a.score).slice(0, 5);
  return h("aside", { class: "lv-prev", "aria-label": "معاينة الصفحة العامة" },
    h("div", { class: "pv-h" }, h("b", { text: "معاينة الصفحة العامة" }), h("span", { class: "pv-live", text: "لايف" })),
    h("div", { class: "pv" }, h("div", { class: "pv-top" }, h("b", { text: th.siteTitle || "لوحة الصدارة" }), h("small", { text: s.lock ? `${s.lock.name} وصل 🎉` : `${s.prize || ""} · ${cdText(s.deadline)}` })),
      ...(top.length ? top.map((p, i) => h("div", { class: "pv-r" }, h("span", { class: "rk", text: fmt(i + 1) }), h("span", { class: "nm", text: p.name }), h("b", { text: fmt(p.score) }))) : [h("p", { class: "note", text: "لسه مفيش درجات." })])));
}
function homeTab(d) {
  const s = d.settings;
  if (!s) return [stateCard("لسه ما اتجهّزتش. افتح «المسابقة» ← «المهام» وابدأ بالمهام الجاهزة."), h("button", { class: "btn primary", type: "button", text: "افتح المهام", onclick: () => go("tasks") })];
  const L = d.league, lk = s.lock, wt = s.waiting;
  const top = d.players.reduce((m, p) => Math.max(m, p.score), 0), withScore = d.players.filter((p) => p.score > 0).length;
  const no = L ? L.contests.length + 1 : null;
  const label = no ? `الدوري الكبير · المسابقة ${fmt(no)} من ${fmt(L.planned)}` : "المسابقة الحالية";
  let badge, big, body, action;
  if (wt) {
    badge = "مستنية البداية"; big = "المسابقة الجديدة لسه ما بدأتش";
    body = h("p", { class: "sub", text: `اكتب المهام الجديدة (${fmt(d.tasks.length)} مهمة دلوقتي) وظبّط الجايزة، وحط مدة المسابقة تحت وابدأ.` });
    action = h("div", { class: "grid1" }, startBox(),
      h("button", { class: "btn ghost", type: "button", text: "جهّز المهام", onclick: () => go("tasks") }));
  } else if (lk) {
    badge = "اتقفلت"; big = `${lk.name} وصل 🎉`;
    body = h("p", { class: "sub", text: `وصل لـ ${fmt(lk.score)} درجة وكسب الجايزة. مفيش تأكيدات جديدة.` });
    action = h("button", { class: "btn gold", type: "button", text: "إنهاء المسابقة وترحيل الدرجات", onclick: () => go("contest") });
  } else {
    badge = "شغّالة"; big = shortLeft(s.deadline);
    const pct = s.minPoints > 0 ? Math.min(100, Math.round(top / s.minPoints * 100)) : 0;
    body = h("div", { class: "prog" },
      h("div", { class: "pl" }, h("span", { text: `أعلى واحد وصل ${fmt(top)}` }), h("span", { text: `الحد ${fmt(s.minPoints)}` })),
      h("div", { class: "bar" }, h("i", { style: `width:${pct}%` })),
      h("div", { class: "sub", text: `${fmt(withScore)} متسابق أخدوا درجات` + (top >= s.minPoints && s.minPoints > 0 ? "" : " · مفيش حد وصل لسه") }));
    action = h("button", { class: "btn gold", type: "button", text: "إنهاء المسابقة وترحيل الدرجات", onclick: () => go("contest") });
  }
  const tile = (key, icon, title, cap) => h("button", { class: "adm-tile", type: "button", onclick: () => go(key) }, ico(ICONS[icon]), h("span", {}, h("b", { text: title }), h("small", { text: cap })));
  return [
    h("section", { class: "adm-hero" }, h("div", { class: "top" }, h("span", { text: label }), h("span", { class: "badge", text: badge })),
      h("div", { class: "big", text: big }), body, action),
    wt ? null : liveBoard(d),
    h("div", { class: "tiles" },
      tile("contest", "trophy", "المسابقة", "مهام · جايزة · حد يومي"),
      tile("players", "people", "المتسابقين", `${fmt(d.players.length)} اسم · إضافة واستيراد`),
      tile("results", "chart", "النتايج والدوري", "أرشيف وترتيب كل المسابقات"),
      tile("log", "clock", "سجل النشاط", "مين أكّد إيه، واسترجاع"),
      tile("present", "screen", "العرض", "شاشة العرض وتحميل PowerPoint"),
      tile("more", "dots", "المزيد", "المظهر · النسخ الاحتياطية · الأكواد")),
  ];
}
function contestTab(d) {
  const tasksLink = h("button", { class: "adm-row", type: "button", onclick: () => go("tasks") }, h("span", { class: "grow" }, h("b", { text: "المهام" }), h("small", { text: `${fmt(d.tasks.length)} مهمة · مجموعها ${fmt(d.total)} درجة` })), h("span", { class: "chev", text: "‹" }));
  const L = d.league;
  const leagueBrief = L ? h("section", { class: "card" }, h("h2", { text: "الدوري الكبير" }), h("div", { class: "form" },
    h("div", { class: "pl" }, h("b", { text: L.name }), h("span", { class: "hint", text: `${fmt(L.contests.length)} من ${fmt(L.planned)} خلصوا` })),
    h("div", { class: "bar" }, h("i", { style: `width:${Math.min(100, Math.round(L.contests.length / Math.max(1, L.planned) * 100))}%` })),
    L.prize ? h("p", { class: "hint", text: `الهدية الكبرى: ${L.prize}` }) : null,
    h("button", { class: "adm-row", type: "button", onclick: () => go("results") }, h("span", { class: "grow", text: "ترتيب الدوري ونتايج المسابقات اللي فاتت وإعداداته" }), h("span", { class: "chev", text: "‹" })))) : h("button", { class: "adm-row", type: "button", onclick: () => go("results") }, h("span", { class: "grow" }, h("b", { text: "الدوري الكبير" }), h("small", { text: "لسه ما بدأش. اضغط عشان تبدأه." })), h("span", { class: "chev", text: "‹" }));
  const s = d.settings;
  return [stepper(!!(s && s.waiting), !!(s && s.lock)), contestSettingsCard(d), tasksLink, leagueBrief, endContestCard(d)];
}
function moreTab() {
  const row = (key, icon, title, cap) => h("button", { class: "adm-row", type: "button", onclick: () => go(key) }, ico(ICONS[icon]), h("span", { class: "grow" }, h("b", { text: title }), h("small", { text: cap })), h("span", { class: "chev", text: "‹" }));
  return [
    row("tasks", "people", "المهام والمتسابقين", "مهام المسابقة وأسماء المتسابقين"),
    row("contest", "trophy", "الإعداد", "المسابقة · المظهر · الأكواد · العرض"),
    row("results", "chart", "الأرشيف والنتايج", "الدوري · سجل النشاط · النسخ الاحتياطية"),
    h("a", { class: "adm-row", href: "#" }, h("span", { class: "grow" }, h("b", { text: "الصفحة العامة" }), h("small", { text: "اللي بيشوفه المخدومين" })), h("span", { class: "chev", text: "‹" })),
    h("button", { class: "btn danger", type: "button", text: "خروج", onclick: () => { session = null; tab = "home"; saveSession(); watchRole(); render(); } }),
  ];
}
function admBar() {
  const isHome = role === "admin" && tab === "home";
  if (isHome) {
    const th = effectiveTheme();
    return h("div", { class: "adm-bar" }, h("img", { class: "logo-s", src: th.logoUrl || "logo.png", alt: "" }),
      h("h1", { text: `أهلاً يا ${session.name}` }), h("a", { class: "adm-link", href: "#", text: "الصفحة العامة" }));
  }
  const parent = role === "admin" ? PARENT[tab] : null;
  return h("div", { class: "adm-bar" },
    parent ? h("button", { class: "adm-back", type: "button", "aria-label": "رجوع", text: "›", onclick: () => go(parent) }) : null,
    h("h1", { text: role === "admin" ? (GTITLE[groupOf(tab)] || TITLE[tab] || "") : "تأكيد المهام" }),
    role !== "admin" ? h("button", { class: "btn small", type: "button", text: "خروج", onclick: () => { session = null; saveSession(); watchRole(); render(); } }) : null);
}
function admNav() {
  const active = tab === "confirm" ? "confirm" : tab === "home" ? "home" : "more";
  const item = (key, icon, label) => h("button", { class: "nv" + (active === key ? " on" : ""), type: "button", onclick: () => go(key) }, ico(ICONS[icon]), label);
  return h("nav", { class: "adm-nav", "aria-label": "التنقل" }, item("home", "home", "الرئيسية"),
    h("button", { class: "nv-main", type: "button", onclick: () => go("confirm") }, ico(ICONS.check), "تأكيد المهام"), item("more", "menu", "القائمة"));
}
function admSide() {
  const th = effectiveTheme();
  const g = groupOf(tab);
  const it = (on, key, icon, label, cls) => h("button", { class: "sd" + (on ? " on" : "") + (cls ? " " + cls : ""), type: "button", onclick: () => go(key) }, ico(ICONS[icon]), label);
  return h("aside", { class: "adm-side", "aria-label": "القائمة الجانبية" },
    h("div", { class: "sd-head" }, h("img", { class: "logo-s", src: th.logoUrl || "logo.png", alt: "" }), h("b", { text: "لوحة الخدام" })),
    it(tab === "home", "home", "home", "الآن"), it(tab === "confirm", "confirm", "check", "تأكيد المهام", "main"),
    it(g === "items", g === "items" ? tab : "tasks", "people", "المهام والمتسابقين"),
    it(g === "setup", g === "setup" ? tab : "contest", "brush", "الإعداد"),
    it(g === "archive", g === "archive" ? tab : "results", "save", "الأرشيف والنتايج"),
    h("a", { class: "sd link", href: "#", text: "الصفحة العامة" }),
    h("button", { class: "sd", type: "button", text: "خروج", onclick: () => { session = null; tab = "home"; saveSession(); watchRole(); render(); } }));
}
function adminView() {
  const wrap = h("div", {});
  if (!session) {
    wrap.appendChild(header("لوحة الخدام", h("a", { class: "btn", href: "#", text: "الصفحة العامة" })));
    const main = h("main"); main.appendChild(loginView()); wrap.appendChild(main);
    return wrap;
  }
  if (role === undefined || !data) {
    const main = h("main"); main.appendChild(stateCard("بيتأكد من الكود…")); wrap.appendChild(main);
    return wrap;
  }
  if (role !== "admin") tab = "confirm";
  const d = data;
  const page = h("div", { class: "adm" + (role === "admin" ? " has-side" : "") });
  if (role === "admin") page.appendChild(admSide());
  const col = h("div", { class: "adm-col" + (tab === "home" ? " home" : "") });
  col.appendChild(admBar());
  const main = h("main", { class: "adm-main" + (tab === "contest" ? " wide2" : "") });
  const noSetup = () => [stateCard("لسه ما اتجهّزتش. المسئول يبدأ من «المسابقة» ← المهام.")];
  const parts = role !== "admin" || tab === "confirm" ? (d.settings ? confirmTab(d) : noSetup())
    : tab === "home" ? homeTab(d) : tab === "contest" ? contestTab(d) : tab === "tasks" ? tasksTab(d) : tab === "players" ? playersTab(d)
    : tab === "results" ? leagueTab(d) : tab === "log" ? logTab(d) : tab === "present" ? presentTab() : tab === "more" ? moreTab()
    : tab === "theme" ? themeTab(d) : tab === "backup" ? backupTab(d) : tab === "codes" ? settingsTab(d) : homeTab(d);
  const sg = role === "admin" ? segBar() : null;
  if (sg) main.appendChild(sg);
  parts.forEach((x) => x && main.appendChild(x));
  col.appendChild(main);
  page.appendChild(col);
  if (role === "admin") page.appendChild(admNav());
  wrap.appendChild(page);
  return wrap;
}

/* ---------- وضع العرض ---------- */
function presentView() {
  const d = data, list = activeRanked(), s = d.settings, th = effectiveTheme();
  const tasksSlide = presentIdx === 0;
  const MAXR = 12;
  const items = tasksSlide ? d.tasks.map((t, i) => ({ n: fmt(i + 1), t: t.title, v: fmt(t.points) })) : list.slice(0, 10).map((p, i) => ({ n: fmt(i + 1), t: p.name, v: `${fmt(p.score)} / ${fmt(d.total)}` }));
  const rows = items.length ? items : [{ n: "", t: "لسه مفيش بيانات", v: "" }];
  const more = !tasksSlide && list.length > 10 ? list.length - 10 : 0;
  const sub = tasksSlide ? "المهام والدرجات" : `لوحة الصدارة · ${todayAr()} · ${s.prize} · ${cdText(s.deadline)}`;
  // الشريحة 4:3: الوحدة cqw = ١٪ من عرضها. المتاح للصفوف ≈ ٥٢ وحدة ارتفاع
  const gap = 0.9, avail = 55 - (more ? 4 : 0), rowH = Math.min(7.2, (avail - gap * (rows.length - 1)) / rows.length);
  const textW = 70;
  let fs = 3.2;
  for (; fs > 1.1; fs -= 0.1) {
    const cw = fs * 0.5;
    if (rows.every((r) => Math.ceil((String(r.t).length * cw) / textW) * fs * 1.4 <= rowH - 0.8)) break;
  }
  const body = h("div", { class: "body", style: `--rh:${rowH}cqw;--fs:${fs.toFixed(2)}cqw;--gap:${gap}cqw` },
    ...rows.map((it) => h("div", { class: "it" }, h("span", { class: "n", text: it.n }), h("span", { class: "t", text: it.t }), h("span", { class: "v", text: it.v }))),
    more ? h("div", { class: "more", text: `و${fmt(more)} متسابقين تانيين` }) : null);
  const go = () => { presentIdx = presentIdx === 0 ? 1 : 0; render(); };
  return h("div", { class: "present", role: "dialog", "aria-label": "وضع العرض" },
    h("div", { class: "stage" },
      h("div", { class: "ph" }, h("img", { src: th.logoUrl || "logo.png", alt: "" }), h("div", { class: "pt" }, h("h2", { text: `${th.siteTitle} | ${th.siteSub}` }), h("div", { class: "sub", text: sub }))),
      body,
      h("div", { class: "foot" }, h("span", { text: `الشريحة ${fmt(presentIdx + 1)} من ٢` }),
        h("span", { class: "ctl" }, h("button", { type: "button", text: "السابقة", onclick: go }), h("button", { type: "button", text: "التالية", onclick: go }), h("button", { type: "button", text: "إغلاق", onclick: () => { presentIdx = -1; render(); } })))));
}
document.addEventListener("keydown", (e) => {
  if (presentIdx < 0) return;
  if (e.key === "Escape") presentIdx = -1;
  else if (["ArrowLeft", "ArrowRight", " ", "Enter"].includes(e.key)) { e.preventDefault(); presentIdx = presentIdx === 0 ? 1 : 0; }
  else return;
  render();
});

/* ---------- ملف PowerPoint ---------- */
async function logoData() {
  const th = effectiveTheme();
  for (const u of [th.logoUrl, "logo.png"]) {
    if (!u) continue;
    try {
      const r = await fetch(u);
      if (!r.ok) continue;
      const b = await r.blob();
      return await new Promise((res) => { const f = new FileReader(); f.onload = () => res(String(f.result).replace(/^data:/, "")); f.readAsDataURL(b); });
    } catch (e) { /* جرّب اللي بعده */ }
  }
  return null;
}
// بيختار أكبر خط يخلّي أطول نص يتحط في الصندوق من غير ما يطلع بره
function fitFont(texts, w, h, max, min) {
  for (let fs = max; fs >= min; fs--) {
    const cw = fs * 0.0075, lh = (fs / 72) * 1.3;
    let ok = true;
    for (const t of texts) {
      const lines = Math.max(1, Math.ceil((String(t).length * cw) / w));
      if (lines * lh > h) { ok = false; break; }
    }
    if (ok) return fs;
  }
  return min;
}
async function makePptx() {
  if (!window.PptxGenJS) { toast("مكتبة التصدير ما اتحمّلتش. اتأكد من النت وحدّث الصفحة.", true); return; }
  if (!data || !data.settings) { toast("المسابقة لسه ما اتجهّزتش", true); return; }
  const d = data, s = d.settings, list = activeRanked(), th = effectiveTheme();
  const pptx = new window.PptxGenJS();
  pptx.layout = "LAYOUT_4x3"; // 10 × 7.5 بوصة، مناسب للبروجكتور
  pptx.rtlMode = true;
  const logo = await logoData();
  const W = 10, H = 7.5, TOP = 1.65, BOT = 7.05, AREA = BOT - TOP;
  const hdr = th.colors.header, headerDark = lum(hdr) < 0.4;
  const C = { red: hdr.slice(1).toUpperCase(), gold: th.colors.accent.slice(1).toUpperCase(), cream: headerDark ? "FBF3DD" : "2B0D0A", row: mixHex(hdr, headerDark ? "#ffffff" : "#000000", 0.14), deep: mixHex(hdr, "#000000", 0.35) };
  const F = th.bodyFont === "__custom" ? "Arial" : th.bodyFont;
  const base = (slide, sub) => {
    slide.background = { color: C.red };
    slide.addShape(pptx.ShapeType.rect, { x: 0.12, y: 0.12, w: W - 0.24, h: H - 0.24, fill: { color: C.red, transparency: 100 }, line: { color: C.gold, width: 3 } });
    if (logo) slide.addImage({ data: logo, x: 8.45, y: 0.3, w: 1.15, h: 1.15 });
    slide.addText(`${th.siteTitle}  |  ${th.siteSub}`, { x: 0.4, y: 0.3, w: 7.95, h: 0.7, fontFace: F, fontSize: 26, bold: true, color: C.gold, align: "right", valign: "middle", rtlMode: true, fit: "shrink" });
    slide.addText(sub, { x: 0.4, y: 0.98, w: 7.95, h: 0.5, fontFace: F, fontSize: 15, color: C.cream, align: "right", valign: "middle", rtlMode: true, fit: "shrink" });
  };

  // سلايد ١: المهام (كلها في صفحة واحدة)
  const s1 = pptx.addSlide();
  base(s1, "المهام والدرجات");
  const n = d.tasks.length, cols = n > 8 ? 2 : 1, per = Math.ceil(n / cols) || 1, gap = 0.07;
  const rowH = Math.min(0.9, (AREA - gap * (per - 1)) / per), colW = cols === 1 ? 9.2 : 4.5, textW = colW - 1.45;
  const fs = fitFont(d.tasks.map((t) => t.title), textW, rowH - 0.08, 18, 8);
  d.tasks.forEach((t, i) => {
    const c = Math.floor(i / per), r = i % per;
    const right = 9.6 - c * (colW + 0.2), x = right - colW, y = TOP + r * (rowH + gap);
    s1.addShape(pptx.ShapeType.roundRect, { x, y, w: colW, h: rowH, fill: { color: C.row }, line: { color: C.gold, width: 0.75 }, rectRadius: 0.1 });
    s1.addText(String(i + 1), { x: right - 0.55, y, w: 0.5, h: rowH, fontFace: F, fontSize: Math.min(20, fs + 2), bold: true, color: C.gold, align: "center", valign: "middle" });
    s1.addText(t.title, { x: x + 0.9, y, w: textW, h: rowH, fontFace: F, fontSize: fs, color: C.cream, align: "right", valign: "middle", rtlMode: true, margin: 0 });
    s1.addText(String(t.points), { x: x + 0.08, y, w: 0.75, h: rowH, fontFace: F, fontSize: Math.min(22, fs + 4), bold: true, color: C.gold, align: "left", valign: "middle" });
  });

  // سلايد ٢: لوحة الصدارة (كلها في صفحة واحدة)
  const s2 = pptx.addSlide();
  base(s2, `${todayAr()}  |  الجايزة: ${s.prize}  |  ${cdText(s.deadline)}`);
  const shown = list.slice(0, 24), m = shown.length, cols2 = m > 8 ? 2 : 1, per2 = Math.ceil(m / cols2) || 1, gap2 = 0.07;
  const rh = Math.min(0.72, (AREA - gap2 * (per2 - 1)) / per2), w2 = cols2 === 1 ? 9.2 : 4.5, total = d.total || 1;
  const dia0 = Math.min(0.42, rh - 0.1), nameW = w2 * 0.46 - dia0 - 0.15;
  const fs2 = fitFont(shown.map((p) => p.name), nameW, rh - 0.06, 18, 8);
  shown.forEach((p, i) => {
    const c = Math.floor(i / per2), r = i % per2;
    const right = 9.6 - c * (w2 + 0.2), x = right - w2, y = TOP + r * (rh + gap2);
    s2.addShape(pptx.ShapeType.roundRect, { x, y, w: w2, h: rh, fill: { color: C.row }, line: { color: C.gold, width: 0.75 }, rectRadius: 0.1 });
    s2.addShape(pptx.ShapeType.ellipse, { x: right - dia0 - 0.08, y: y + (rh - dia0) / 2, w: dia0, h: dia0, fill: { color: i === 0 ? C.gold : C.red }, line: { color: C.gold, width: 1.5 } });
    s2.addText(String(i + 1), { x: right - dia0 - 0.08, y: y + (rh - dia0) / 2, w: dia0, h: dia0, fontFace: F, fontSize: Math.max(8, Math.min(14, Math.floor(dia0 * 30))), bold: true, color: i === 0 ? C.deep : C.gold, align: "center", valign: "middle", margin: 0 });
    s2.addText(p.name, { x: x + w2 * 0.54, y, w: nameW, h: rh, fontFace: F, fontSize: fs2, bold: true, color: C.cream, align: "right", valign: "middle", rtlMode: true, margin: 0 });
    const bx = x + w2 * 0.19, bw = w2 * 0.33, by = y + rh / 2 - 0.08;
    s2.addShape(pptx.ShapeType.roundRect, { x: bx, y: by, w: bw, h: 0.16, fill: { color: C.deep }, rectRadius: 0.07 });
    if (p.score > 0) s2.addShape(pptx.ShapeType.roundRect, { x: bx, y: by, w: Math.max(0.12, bw * Math.min(1, p.score / total)), h: 0.16, fill: { color: C.gold }, rectRadius: 0.07 });
    s2.addShape(pptx.ShapeType.rect, { x: bx + bw * Math.min(1, s.minPoints / total), y: by - 0.05, w: 0.03, h: 0.26, fill: { color: "FFFFFF" } });
    s2.addText(String(p.score), { x: x + 0.08, y, w: w2 * 0.17, h: rh, fontFace: F, fontSize: Math.min(22, fs2 + 4), bold: true, color: C.gold, align: "left", valign: "middle", margin: 0 });
  });
  if (!shown.length) s2.addText("مستنيين أول واحد ياخد درجات", { x: 1, y: 3, w: 8, h: 1, fontFace: F, fontSize: 26, color: C.cream, align: "center", rtlMode: true });
  s2.addText(`الخط الأبيض = الحد الأدنى (${s.minPoints} من ${d.total})` + (list.length > shown.length ? `  |  و${list.length - shown.length} متسابقين تانيين` : "") + (d.players.length > list.length ? `  |  ${d.players.length - list.length} لسه ما أخدوش درجات` : ""), { x: 0.4, y: 7.08, w: 9.2, h: 0.25, fontFace: F, fontSize: 10, color: C.cream, align: "center", rtlMode: true, margin: 0 });
  const stamp = new Date().toISOString().slice(0, 10);
  await pptx.writeFile({ fileName: `leaderboard-${stamp}.pptx` });
  toast("نزل الملف");
}


/* ---------- احتفال لما حد يتأهل ---------- */
function celebrate(names) {
  const shown = names.slice(0, 3).join(" و") + (names.length > 3 ? ` و${fmt(names.length - 3)} كمان` : "");
  const msg = h("div", { class: "cele", role: "status" }, h("b", { text: "🎉 مبروك!" }), ` ${shown} وصل للحد الأدنى للجايزة`);
  document.body.appendChild(msg);
  setTimeout(() => msg.remove(), 8000);
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const cv = h("canvas", { class: "confetti", "aria-hidden": "true" });
  document.body.appendChild(cv);
  const W = (cv.width = innerWidth), H = (cv.height = innerHeight), cx = cv.getContext("2d");
  const cs = getComputedStyle(document.documentElement);
  const cols = ["--gold", "--red", "--gold-deep", "--gold-tint"].map((k) => cs.getPropertyValue(k).trim() || "#f0c048").concat(["#ffffff"]);
  const ps = Array.from({ length: 150 }, () => ({ x: Math.random() * W, y: -20 - Math.random() * H * 0.5, w: 6 + Math.random() * 7, h: 9 + Math.random() * 8, vy: 2 + Math.random() * 4, vx: -1.5 + Math.random() * 3, r: Math.random() * 6, vr: -0.2 + Math.random() * 0.4, c: cols[(Math.random() * cols.length) | 0] }));
  const t0 = performance.now();
  (function frame(t) {
    cx.clearRect(0, 0, W, H);
    ps.forEach((p) => { p.x += p.vx; p.y += p.vy; p.r += p.vr; cx.save(); cx.translate(p.x, p.y); cx.rotate(p.r); cx.fillStyle = p.c; cx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); cx.restore(); });
    if (t - t0 < 4500) requestAnimationFrame(frame); else cv.remove();
  })(t0);
}
// بنقارن اللي وصلوا للحد الأدنى قبل التحديث وبعده (من غير ما نحتفل لما المسئول يغيّر الحد نفسه)
function checkQualified(d) {
  if (!d.settings) return;
  const min = d.settings.minPoints;
  const now = new Set(min > 0 ? d.players.filter((p) => p.score >= min).map((p) => p.id) : []);
  if (seenQ && seenMin === min) {
    const fresh = d.players.filter((p) => now.has(p.id) && !seenQ.has(p.id));
    if (fresh.length) celebrate(fresh.map((p) => p.name));
  }
  seenQ = now; seenMin = min;
}

/* ---------- الرسم ---------- */
function tick() {
  document.querySelectorAll(".cd").forEach((el) => { const dl = Number(el.dataset.dl) || null; el.textContent = cdText(dl); });
}
function render() {
  applyTheme(withSeason(effectiveTheme()));
  root.textContent = "";
  root.appendChild(isAdminRoute() ? adminView() : publicView());
  if (presentIdx >= 0 && data && data.settings) root.appendChild(presentView());
  syncSeason();
  tick();
}
function scheduleRender() {
  const a = document.activeElement;
  if (a && root.contains(a) && ((a.tagName === "INPUT" && a.type !== "checkbox") || a.tagName === "TEXTAREA" || a.tagName === "SELECT")) { pending = true; return; }
  render();
}
root.addEventListener("focusout", () => { if (pending) { pending = false; setTimeout(render, 0); } });

function setupView() {
  root.appendChild(header("لوحة الصدارة"));
  root.appendChild(h("main", {}, stateCard("لسه ما اتحطش لينك Convex. افتح ملف config.js وحط اللينك، وبعدها حدّث الصفحة.")));
}

if (!CONVEX_URL) {
  setupView();
} else {
  client = new ConvexClient(CONVEX_URL);
  client.onUpdate(api.board.get, {}, (d) => { data = d; loadErr = false; checkQualified(d); try { localStorage.setItem("lb_theme", JSON.stringify(d.theme || null)); } catch (e) { /* مش مشكلة */ } scheduleRender(); }, () => { loadErr = true; scheduleRender(); });
  watchRole();
  window.addEventListener("hashchange", render);
  setInterval(tick, 30000);
  render();
}
