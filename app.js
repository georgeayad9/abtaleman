import { ConvexClient } from "https://esm.sh/convex@1.17.4/browser";
import { anyApi } from "https://esm.sh/convex@1.17.4/server";
import { CONVEX_URL } from "./config.js";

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
let tab = "confirm", sel = null, kq = "", loginError = "", presentIdx = -1;
let themeDraft = null, cachedTheme = null;
try { cachedTheme = JSON.parse(localStorage.getItem("lb_theme") || "null"); } catch (e) { cachedTheme = null; }
const open = new Set();
const draft = { tasks: null, prize: null, deadline: null, min: null, newCode: "", pname: "" };
let unsubRole = null, unsubCode = null, pending = false;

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
  unsubRole = unsubCode = null;
  servantCode = null;
  if (!session) { role = null; return; }
  role = undefined;
  unsubRole = client.onUpdate(api.board.role, { code: session.code }, (r) => {
    role = r;
    if (r === null) { loginError = "الكود مش صح"; session = null; saveSession(); }
    if (r === "admin" && !unsubCode) {
      unsubCode = client.onUpdate(api.admin.servantCode, { code: session.code }, (c) => { servantCode = c; scheduleRender(); }, () => {});
    }
    scheduleRender();
  }, () => {});
}

function ranked() {
  return [...data.players].sort((a, b) => b.score - a.score || a.lastAt - b.lastAt || a.name.localeCompare(b.name, "ar"));
}

/* ---------- الأجزاء المشتركة ---------- */
function header(sub, extra) {
  const th = effectiveTheme();
  return h("header", { class: "hero" }, h("div", { class: "hero-in" },
    h("img", { class: "logo", src: th.logoUrl || "logo.png", alt: "اللوجو" }),
    h("div", { class: "grow" }, h("h1", { text: th.siteTitle }), h("p", { text: sub })),
    extra));
}
function strip(d) {
  const s = d.settings;
  return h("section", { class: "strip" },
    h("div", { class: "tile prize" }, h("small", { text: "الجايزة" }), h("b", { text: s.prize })),
    h("div", { class: "tile" }, h("small", { text: "الوقت المتبقي" }), h("b", { class: "cd", "data-dl": s.deadline || "", text: cdText(s.deadline) })),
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
function boardCard(d, list, editable) {
  const total = d.total || 1, min = d.settings.minPoints;
  const card = h("section", { class: "card board-c" }, h("h2", { text: "الترتيب" }));
  if (!list.length) { card.appendChild(h("div", { class: "empty", text: "لسه مفيش متسابقين." })); return card; }
  card.appendChild(h("p", { class: "note", text: "اضغط على الاسم عشان تشوف المهام اللي خلّصها. لو نفس الدرجة، الأسبق في الوصول بيتقدّم." }));
  list.forEach((p, i) => {
    const ok = p.score >= min, isOpen = open.has(p.id), done = new Map(p.done.map((x) => [x.t, x.by]));
    const head = h("button", { class: "head", type: "button", "aria-expanded": String(isOpen), onclick: () => { isOpen ? open.delete(p.id) : open.add(p.id); render(); } },
      h("span", { class: "rank" + (i < 3 ? ` r${i + 1}` : ""), text: fmt(i + 1) }),
      h("span", {},
        h("span", { class: "name", text: p.name }),
        h("span", { class: "bar" }, h("span", { class: "fill", style: `width:${Math.min(100, (p.score / total) * 100)}%` }), h("span", { class: "mark", style: `inset-inline-start:${Math.min(100, (min / total) * 100)}%` })),
        h("span", { class: "status" + (ok ? " ok" : ""), text: ok ? "وصل للحد الأدنى وبيتنافس على الجايزة" : `ناقصه ${fmt(min - p.score)} درجة للحد الأدنى` })),
      h("span", { class: "score" }, h("b", { text: fmt(p.score) }), h("span", { text: `من ${fmt(total)}` })));
    const row = h("div", { class: "row" }, head);
    if (isOpen) {
      row.appendChild(h("div", { class: "detail" }, ...d.tasks.map((t) => {
        const by = done.get(t.id);
        return h("div", { class: "t" }, h("span", { class: "mk" + (by !== undefined ? " on" : ""), text: by !== undefined ? "✓" : "" }),
          h("span", { class: by !== undefined ? "" : "miss", text: t.title + (by ? ` (أكّدها ${by})` : "") }), h("span", { class: "pts", text: fmt(t.points) }));
      })));
    }
    card.appendChild(row);
  });
  return card;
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
function mainBoard(d) {
  const list = ranked();
  return [strip(d), winnerBanner(d, list),
    h("div", { class: "cols" }, h("div", { class: "stack" }, effectiveTheme().show.podium ? podium(list) : null, boardCard(d, list)), h("div", { class: "stack" }, tasksCard(d), effectiveTheme().show.feed ? feedCard(d) : null))];
}
function stateCard(msg) { return h("div", { class: "card" }, h("div", { class: "empty", text: msg })); }

/* ---------- الصفحة العامة ---------- */
function publicView() {
  const wrap = h("div", {});
  wrap.appendChild(header(effectiveTheme().siteSub, h("div", { class: "live" }, h("i"), "بيتحدّث مباشرة")));
  const main = h("main");
  if (loadErr && !data) main.appendChild(stateCard("مش قادر يتصل بالسيرفر. اتأكد من النت وحدّث الصفحة."));
  else if (!data) main.appendChild(stateCard("بيحمّل…"));
  else if (!data.settings) main.appendChild(stateCard("المسابقة لسه ما اتجهّزتش."));
  else mainBoard(data).forEach((x) => x && main.appendChild(x));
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
function tabsBar() {
  const tabs = [["confirm", "تأكيد المهام"]];
  if (role === "admin") tabs.push(["tasks", "المهام"], ["settings", "الإعدادات"], ["theme", "المظهر"], ["players", "المتسابقين"], ["present", "العرض والتحميل"]);
  return h("div", { class: "tabs", role: "tablist" }, ...tabs.map(([k, label]) =>
    h("button", { class: "tab", type: "button", role: "tab", "aria-selected": String(tab === k), text: label, onclick: () => { tab = k; render(); } })));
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
    return [h("div", { class: "stickybar" }, inp), h("section", { class: "card" }, hint, list)];
  }
  const done = new Map(p.done.map((x) => [x.t, x.by]));
  const bar = h("div", { class: "stickybar" }, h("div", { class: "kid" },
    h("div", { class: "grow" }, h("b", { text: p.name }), h("small", { text: `${fmt(p.score)} درجة · ${fmt(done.size)} من ${fmt(d.tasks.length)} مهمة` })),
    h("button", { class: "btn primary", type: "button", text: "ولد تاني", onclick: () => { sel = null; kq = ""; render(); const i = document.getElementById("kq"); if (i) i.focus(); } })));
  const card = h("section", { class: "card" }, h("h2", { text: "علّم المهام اللي خلّصها" }),
    ...d.tasks.map((t) => {
      const by = done.get(t.id), on = by !== undefined;
      return h("label", { class: "chk" },
        h("input", { type: "checkbox", checked: on, onchange: (e) => call(api.board.confirm, { code: session.code, by: session.name, playerId: p.id, taskId: t.id, done: e.target.checked }, e.target.checked ? "اتأكدت ✓" : "اتلغت") }),
        h("span", {}, t.title, on && by ? h("small", { text: `أكّدها ${by}` }) : null), h("span", { class: "pts", text: fmt(t.points) }));
    }));
  return [bar, card];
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
function settingsTab(d) {
  const s = d.settings || { prize: "", minPoints: 160, deadline: null };
  const prize = h("input", { id: "pz", type: "text", value: draft.prize ?? s.prize, oninput: (e) => { draft.prize = e.target.value; } });
  const dl = h("input", { id: "dl", type: "datetime-local", value: draft.deadline ?? toLocalInput(s.deadline), oninput: (e) => { draft.deadline = e.target.value; } });
  const mn = h("input", { id: "mn", type: "number", min: "0", value: String(draft.min ?? s.minPoints), oninput: (e) => { draft.min = e.target.value; } });
  const nc = h("input", { id: "nc", type: "text", value: draft.newCode, placeholder: "كود جديد للخدام", oninput: (e) => { draft.newCode = e.target.value; } });
  return [
    h("section", { class: "card" }, h("h2", { text: "الجايزة والوقت" }), h("div", { class: "form" },
      h("label", { for: "pz", text: "اسم الجايزة" }), prize,
      h("div", { class: "two" }, h("div", {}, h("label", { for: "dl", text: "الوقت النهائي" }), dl), h("div", {}, h("label", { for: "mn", text: "الحد الأدنى للفوز" }), mn)),
      h("div", {}, h("button", { class: "btn primary", type: "button", text: "حفظ الإعدادات", onclick: async () => {
        const ms = dl.value ? new Date(dl.value).getTime() : null;
        if (await call(api.admin.saveSettings, { code: session.code, prize: prize.value, minPoints: Number(mn.value) || 0, deadline: ms }, "اتحفظت الإعدادات")) { draft.prize = draft.deadline = draft.min = null; }
      } })))),
    h("section", { class: "card" }, h("h2", { text: "كود الخدام" }), h("div", { class: "form" },
      h("p", { class: "hint", text: "الخدام بيدخلوا من اللينك ده بالكود ده، وبيقدروا يأكّدوا المهام بس." }),
      h("div", {}, servantCode ? h("span", { class: "code", text: servantCode }) : h("span", { class: "hint", text: "لسه ما اتحددش. اضغط «ابدأ بالمهام الجاهزة» من تبويب المهام، أو اكتب كود تحت." })),
      nc,
      h("div", { class: "two" },
        h("button", { class: "btn primary", type: "button", text: "غيّر الكود", onclick: async () => { if (!nc.value.trim()) { toast("اكتب الكود الجديد الأول", true); return; } if (await call(api.admin.setServantCode, { code: session.code, newCode: nc.value }, "اتغيّر الكود")) draft.newCode = ""; } }),
        h("button", { class: "btn", type: "button", text: "كود عشوائي", onclick: () => call(api.admin.setServantCode, { code: session.code, newCode: "" }, "اتعمل كود جديد") })))),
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
  return [bar, presets, colors, fonts, shape, page];
}
function adminView() {
  const wrap = h("div", {});
  wrap.appendChild(header("لوحة الخدام", h("a", { class: "btn", href: "#", text: "الصفحة العامة" })));
  const main = h("main");
  if (!session) main.appendChild(loginView());
  else if (role === undefined || !data) main.appendChild(stateCard("بيتأكد من الكود…"));
  else {
    main.append(whoBar(), tabsBar());
    const d = data;
    const parts = tab === "confirm" || role !== "admin" ? (d.settings ? confirmTab(d) : [stateCard("لسه ما اتجهّزتش. المسئول يبدأ من تبويب المهام.")])
      : tab === "tasks" ? tasksTab(d) : tab === "settings" ? settingsTab(d) : tab === "theme" ? themeTab(d) : tab === "players" ? playersTab(d) : presentTab();
    parts.forEach((x) => main.appendChild(x));
  }
  wrap.appendChild(main);
  return wrap;
}

/* ---------- وضع العرض ---------- */
function presentView() {
  const d = data, list = ranked(), s = d.settings, th = effectiveTheme();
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
  const d = data, s = d.settings, list = ranked(), th = effectiveTheme();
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
  if (!shown.length) s2.addText("لسه مفيش متسابقين", { x: 1, y: 3, w: 8, h: 1, fontFace: F, fontSize: 26, color: C.cream, align: "center", rtlMode: true });
  s2.addText(`الخط الأبيض = الحد الأدنى (${s.minPoints} من ${d.total})` + (list.length > shown.length ? `  |  و${list.length - shown.length} متسابقين تانيين` : ""), { x: 0.4, y: 7.08, w: 9.2, h: 0.25, fontFace: F, fontSize: 10, color: C.cream, align: "center", rtlMode: true, margin: 0 });
  const stamp = new Date().toISOString().slice(0, 10);
  await pptx.writeFile({ fileName: `leaderboard-${stamp}.pptx` });
  toast("نزل الملف");
}

/* ---------- الرسم ---------- */
function tick() {
  document.querySelectorAll(".cd").forEach((el) => { const dl = Number(el.dataset.dl) || null; el.textContent = cdText(dl); });
}
function render() {
  applyTheme(effectiveTheme());
  root.textContent = "";
  root.appendChild(isAdminRoute() ? adminView() : publicView());
  if (presentIdx >= 0 && data && data.settings) root.appendChild(presentView());
  tick();
}
function scheduleRender() {
  const a = document.activeElement;
  if (a && root.contains(a) && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT")) { pending = true; return; }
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
  client.onUpdate(api.board.get, {}, (d) => { data = d; loadErr = false; try { localStorage.setItem("lb_theme", JSON.stringify(d.theme || null)); } catch (e) { /* مش مشكلة */ } scheduleRender(); }, () => { loadErr = true; scheduleRender(); });
  watchRole();
  window.addEventListener("hashchange", render);
  setInterval(tick, 30000);
  render();
}
