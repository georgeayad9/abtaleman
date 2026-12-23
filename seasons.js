/* مواسم السنة القبطية: لون وزينة وتأثير وآية لكل موسم، والموقع بيختار الموسم من تاريخ النهاردة */
const DAY = 864e5;

// عيد القيامة (الأرثوذكسي) بالتاريخ الميلادي: Meeus، مع إضافة ١٣ يوم للتقويم الغريغوري (صح من ١٩٠٠ لـ ٢٠٩٩)
function orthodoxEaster(y) {
  const a = y % 4, b = y % 7, c = y % 19, d = (19 * c + 15) % 30, e = (2 * a + 4 * b - d + 34) % 7;
  const m = Math.floor((d + e + 114) / 31), dd = ((d + e + 114) % 31) + 1;
  return Date.UTC(y, m - 1, dd + 13);
}

export function seasonFor(date = new Date()) {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(date).split("-").map(Number);
  const t = Date.UTC(y, m - 1, d), E = orthodoxEaster(y), md = m * 100 + d;
  if (t >= E - 7 * DAY && t < E) return "passion";
  if (t >= E - 55 * DAY && t < E - 7 * DAY) return "lent";
  if (t >= E && t <= E + 49 * DAY) return "easter";
  if (t >= E + 50 * DAY && t <= Date.UTC(y, 6, 11)) return "apostles";
  if (md >= 807 && md <= 822) return "virgin";
  if (md >= ((y + 1) % 4 === 0 ? 912 : 911) && md <= 929) return "nayrouz";
  if (md >= 1225 || md <= 107) return "christmas";
  if (md >= 1125 && md <= 1224) return "nativityFast";
  return "annual";
}

const P = {
  star: "M20 2L24.7 14.3L38 15L27.6 23.4L31.2 36L20 28.8L8.8 36L12.4 23.4L2 15L15.3 14.3Z",
  lamp: "M20 3c3 4 4 8 0 11c-4-3-3-7 0-11zM7 22h26l-4 11H11zM10 36h20v2H10z",
  cross: "M17 3h6v11h11v6H23v17h-6V20H6v-6h11z",
  palm: "M20 36h2V16h-2zM21 15C13 15 8 11 5 5c8 0 14 3 16 10zM21 15c8 0 13-4 16-10-8 0-14 3-16 10zM21 24c-6 0-11-3-14-8 7 0 12 2 14 8zM21 24c6 0 11-3 14-8-7 0-12 2-14 8z",
  lily: "M20 4c3 5 3 9 0 14c-3-5-3-9 0-14zM34 14c-6 0-10 2-13 6 4 3 9 3 13-6zM6 14c6 0 10 2 13 6-4 3-9 3-13-6zM28 34c-5-3-7-7-7-12 6 2 9 6 7 12zM12 34c5-3 7-7 7-12-6 2-9 6-7 12z",
};
const C = (primary, header, accent, accent2, bg, surface, ink, muted, line, tint) => ({ primary, header, accent, accent2, bg, surface, ink, muted, line, tint });

export const SEASONS = [
  { key: "nativityFast", name: "صوم الميلاد والتسبحة", dates: "٢٥ نوفمبر – ٢٤ ديسمبر", d: P.lamp, orn: "#f0c04a", fx: "stars", fxc: "#f6e3a0",
    verse: "الشَّعْبُ السَّالِكُ فِي الظُّلْمَةِ أَبْصَرَ نُورًا عَظِيمًا", ref: "إشعياء ٩: ٢",
    colors: C("#f0c04a", "#0b1330", "#f0c04a", "#c9962b", "#141f3d", "#1d2c58", "#fbeec6", "#c6cde6", "#34478a", "#2a3a6e") },
  { key: "christmas", name: "الكريسماس والميلاد", dates: "٢٥ ديسمبر – ٧ يناير", hat: true, d: P.star, orn: "#f6c744", fx: "snow", fxc: "#ffffff",
    verse: "أَنَّهُ وُلِدَ لَكُمُ الْيَوْمَ فِي مَدِينَةِ دَاوُدَ مُخَلِّصٌ هُوَ الْمَسِيحُ الرَّبُّ", ref: "لوقا ٢: ١١",
    colors: C("#f6c744", "#7e1717", "#f6c744", "#d89b2b", "#143d2c", "#1d5239", "#ffffff", "#cfe6d8", "#2f7552", "#2a6a49") },
  { key: "lent", name: "الصوم الكبير", dates: "٥٥ يوم قبل القيامة", d: "", orn: "", fx: "", fxc: "",
    verse: "لَيْسَ بِالْخُبْزِ وَحْدَهُ يَحْيَا الإِنْسَانُ، بَلْ بِكُلِّ كَلِمَةٍ تَخْرُجُ مِنْ فَمِ اللهِ", ref: "متى ٤: ٤",
    colors: C("#5a4a6a", "#3f3a45", "#e0d2a8", "#8a7448", "#e7e2d9", "#f6f2ea", "#2b2622", "#5e554c", "#cfc7b8", "#ddd5c4") },
  { key: "passion", name: "أسبوع الآلام", dates: "من أحد الشعانين لسبت النور", d: P.cross, orn: "#ffffff", fx: "", fxc: "",
    verse: "وَهُوَ مَجْرُوحٌ لأَجْلِ مَعَاصِينَا، مَسْحُوقٌ لأَجْلِ آثَامِنَا", ref: "إشعياء ٥٣: ٥",
    colors: C("#222222", "#111111", "#d9d9d9", "#777777", "#f1f1f1", "#ffffff", "#111111", "#555555", "#bdbdbd", "#e2e2e2") },
  { key: "easter", name: "القيامة وأفراحها", dates: "٥٠ يوم من عيد القيامة", d: "", orn: "", fx: "sparkle", fxc: "#e6a800",
    verse: "المسيح قام… بالحقيقة قام", ref: "",
    colors: C("#9a6200", "#fbe7a1", "#8a5a00", "#b27a00", "#fff8e4", "#ffffff", "#2a1a00", "#6b5320", "#ecd28a", "#fbe7aa") },
  { key: "apostles", name: "صوم الرسل", dates: "من اتنين العنصرة لـ ١١ يوليو", d: "", orn: "", fx: "", fxc: "",
    verse: "فَاذْهَبُوا وَتَلْمِذُوا جَمِيعَ الأُمَمِ", ref: "متى ٢٨: ١٩",
    colors: C("#3d5a36", "#3d5a36", "#e3d98a", "#7a8f3a", "#edf1e4", "#fbfcf6", "#1f2b1a", "#4d5f44", "#cfdcbf", "#dfe8cf") },
  { key: "annual", name: "سنوي", dates: "باقي أيام السنة", d: "", orn: "", fx: "", fxc: "",
    verse: "وَلْنُلاَحِظْ بَعْضُنَا بَعْضًا لِلتَّحْرِيضِ عَلَى الْمَحَبَّةِ وَالأَعْمَالِ الْحَسَنَةِ", ref: "عبرانيين ١٠: ٢٤", colors: null },
  { key: "virgin", name: "صوم العذراء", dates: "٧ – ٢٢ أغسطس", d: P.lily, orn: "#ffffff", fx: "petal", fxc: "#f1a9bf",
    verse: "تُعَظِّمُ نَفْسِي الرَّبَّ، وَتَبْتَهِجُ رُوحِي بِاللهِ مُخَلِّصِي", ref: "لوقا ١: ٤٦–٤٧",
    colors: C("#2d6aa3", "#2d6aa3", "#f8e7a1", "#b8872b", "#e8f3fb", "#ffffff", "#12304a", "#4a6680", "#bcdcf2", "#d6eaf8") },
  { key: "nayrouz", name: "النيروز والشهداء", dates: "من ١١ سبتمبر (وعيد الصليب ٢٧ سبتمبر)", d: P.palm, orn: "#f0c04a", fx: "", fxc: "",
    verse: "كُنْ أَمِينًا إِلَى الْمَوْتِ فَسَأُعْطِيكَ إِكْلِيلَ الْحَيَاةِ", ref: "رؤيا ٢: ١٠",
    colors: C("#8a0000", "#6e0000", "#f0c04a", "#c07830", "#f5e8de", "#ffffff", "#2a1210", "#6e5646", "#e4c9b4", "#f6d9b8") },
];

const HAT = '<svg viewBox="0 0 100 80" width="84" height="67" focusable="false"><path d="M12 58C16 30 38 10 66 14c10 2 18 8 20 16-6 4-6 18 2 28z" fill="#d32f2f"/><rect x="4" y="54" width="92" height="18" rx="9" fill="#ffffff"/><circle cx="86" cy="30" r="9" fill="#ffffff"/></svg>';
export function ornamentEl(sn) {
  const f = document.createDocumentFragment();
  if (sn.d) {
    const w = document.createElement("span");
    w.className = "orn" + (sn.hat ? " corner" : "");
    w.setAttribute("aria-hidden", "true");
    w.innerHTML = `<svg width="38" height="38" viewBox="0 0 40 40" focusable="false"><path d="${sn.d}" fill="${sn.orn}"/></svg>`;
    f.appendChild(w);
  }
  if (sn.hat) {
    const t = document.createElement("span");
    t.className = "hat";
    t.setAttribute("aria-hidden", "true");
    t.innerHTML = HAT;
    f.appendChild(t);
  }
  return f;
}

/* التأثيرات: canvas خفيف، بيقف لو التبويب مخفي أو الجهاز عامل «تقليل الحركة» */
let cv = null, raf = 0, curFx = "", onSize = null;
function stopFx() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  if (cv) cv.remove();
  cv = null;
  if (onSize) removeEventListener("resize", onSize);
  onSize = null;
}
export function setFx(kind, color) {
  const key = kind ? kind + color : "";
  if (key === curFx) return;
  curFx = key;
  stopFx();
  if (!kind) return;
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  cv = document.createElement("canvas");
  cv.className = "season-fx";
  cv.setAttribute("aria-hidden", "true");
  document.body.appendChild(cv);
  const cx = cv.getContext("2d");
  let W = 0, H = 0;
  onSize = () => { W = cv.width = innerWidth; H = cv.height = innerHeight; };
  onSize();
  addEventListener("resize", onSize);
  const n = (kind === "snow" ? 55 : kind === "petal" ? 16 : 28) * (innerWidth < 600 ? 0.6 : 1);
  const mk = (init) => ({
    x: Math.random() * W, y: init ? Math.random() * H : -14,
    r: kind === "snow" ? 1.5 + Math.random() * 2.6 : kind === "petal" ? 5 + Math.random() * 3 : 1 + Math.random() * 2.2,
    vy: kind === "snow" ? 0.5 + Math.random() * 0.9 : kind === "petal" ? 0.4 + Math.random() * 0.5 : -0.15 - Math.random() * 0.25,
    ph: Math.random() * 6.28, rot: Math.random() * 6.28,
  });
  const ps = Array.from({ length: Math.round(n) }, () => mk(true));
  let last = performance.now();
  const frame = (t) => {
    raf = requestAnimationFrame(frame);
    if (document.hidden) { last = t; return; }
    const dt = Math.min(50, t - last) / 16.7; last = t;
    cx.clearRect(0, 0, W, H);
    cx.fillStyle = color;
    for (const p of ps) {
      if (kind === "snow") {
        p.y += p.vy * dt; p.x += Math.sin(t / 1400 + p.ph) * 0.35 * dt;
        cx.globalAlpha = 0.9; cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, 6.283); cx.fill();
        if (p.y > H + 6) Object.assign(p, mk(false));
      } else if (kind === "petal") {
        p.y += p.vy * dt; p.x += Math.sin(t / 1800 + p.ph) * 0.5 * dt; p.rot += 0.01 * dt;
        cx.globalAlpha = 0.85; cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.beginPath(); cx.ellipse(0, 0, p.r * 0.6, p.r, 0, 0, 6.283); cx.fill(); cx.restore();
        if (p.y > H + 10) Object.assign(p, mk(false));
      } else if (kind === "stars") {
        cx.globalAlpha = 0.25 + 0.75 * Math.abs(Math.sin(t / 900 + p.ph));
        cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, 6.283); cx.fill();
      } else {
        p.y += p.vy * dt;
        cx.globalAlpha = 0.2 + 0.7 * Math.abs(Math.sin(t / 700 + p.ph));
        cx.save(); cx.translate(p.x, p.y); cx.rotate(0.785); cx.fillRect(-p.r * 1.4, -p.r * 1.4, p.r * 2.8, p.r * 2.8); cx.restore();
        if (p.y < -10) Object.assign(p, mk(true), { y: H + 8 });
      }
    }
    cx.globalAlpha = 1;
  };
  raf = requestAnimationFrame(frame);
}
