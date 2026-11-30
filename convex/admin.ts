import { query, mutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { v, ConvexError } from "convex/values";
import { requireAdmin } from "./lib";
import { DEFAULT_THEME } from "./themeShape";
import type { Theme } from "./themeShape";

const DEFAULT_TASKS: { title: string; points: number }[] = [
  { title: "قداس ٣٠ هاتور + صورة صفحة الكاثوليكون", points: 15 },
  { title: "تسبحة الأحد + توقيع مستر مراد", points: 15 },
  { title: "يعبيص وفيلبس المبشر في فيديو من غير قراية", points: 10 },
  { title: "سيناريو SOS يتقبل + تمثيل", points: 20 },
  { title: "شرح آية من ملاخي في فويس", points: 15 },
  { title: "مزمور بلحن (اللي سمع قبلك يغيّر المزمور)", points: 20 },
  { title: "سؤال الأسبوع: بوعز كان الجد الكام لربنا يسوع المسيح", points: 10 },
  { title: "جملة قبطي: حفظ وسماع وشرح", points: 20 },
  { title: "تلخيص كتاب (أكبر من ٨ صفحات) أو سفر بخط اليد + سؤالين مفاجئين", points: 10 },
  { title: "شرح جزء من ذهبي الفم في فويس", points: 15 },
  { title: "قداس في مصر القديمة + ورقة بخط اليد بمعلومة من الناس هناك", points: 30 },
  { title: "مقابلة فيديو مع شخص مش مشهور من كنيستنا", points: 20 },
];

function randomCode(): string {
  let s = "";
  for (let i = 0; i < 6; i++) s += Math.floor(Math.random() * 10);
  return s;
}

async function ensureSettings(ctx: MutationCtx) {
  const s = await ctx.db.query("settings").first();
  if (s) return s;
  const id = await ctx.db.insert("settings", {
    prize: "نضارة شمس شيك",
    minPoints: 160,
    servantCode: randomCode(),
  });
  return (await ctx.db.get(id))!;
}

// كود الخدام الحالي (المسئول بس يشوفه)
export const servantCode = query({
  args: { code: v.string() },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const s = await ctx.db.query("settings").first();
    return s ? s.servantCode : "";
  },
});

// أول مرة: يجهّز الإعدادات والمهام الـ ١٢ الجاهزة
export const seedDefaults = mutation({
  args: { code: v.string() },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    await ensureSettings(ctx);
    const any = await ctx.db.query("tasks").first();
    if (any) return;
    let order = 0;
    for (const t of DEFAULT_TASKS) {
      await ctx.db.insert("tasks", { title: t.title, points: t.points, order: order++ });
    }
  },
});

export const saveSettings = mutation({
  args: {
    code: v.string(),
    prize: v.string(),
    minPoints: v.number(),
    deadline: v.union(v.number(), v.null()),
  },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const s = await ensureSettings(ctx);
    await ctx.db.patch(s._id, {
      prize: a.prize.trim().slice(0, 80),
      minPoints: Math.max(0, Math.round(a.minPoints)),
      deadline: a.deadline ?? undefined,
    });
  },
});

export const setServantCode = mutation({
  args: { code: v.string(), newCode: v.string() },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const s = await ensureSettings(ctx);
    const next = a.newCode.trim().slice(0, 40);
    await ctx.db.patch(s._id, { servantCode: next || randomCode() });
  },
});

// المهام: كل سطر عنوان ودرجة. المهمة اللي بنفس العنوان بتفضل بتأكيداتها.
export const saveTasks = mutation({
  args: {
    code: v.string(),
    items: v.array(v.object({ title: v.string(), points: v.number() })),
  },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const existing = await ctx.db.query("tasks").collect();
    const byTitle = new Map(existing.map((t) => [t.title, t]));
    const keep = new Set<string>();
    let order = 0;
    for (const it of a.items) {
      const title = it.title.trim().slice(0, 160);
      const points = Math.max(0, Math.round(it.points));
      if (!title) continue;
      const old = byTitle.get(title);
      if (old && !keep.has(old._id)) {
        await ctx.db.patch(old._id, { points, order: order++ });
        keep.add(old._id);
      } else {
        const id = await ctx.db.insert("tasks", { title, points, order: order++ });
        keep.add(id);
      }
    }
    for (const t of existing) {
      if (keep.has(t._id)) continue;
      const comps = await ctx.db
        .query("completions")
        .withIndex("by_task", (q) => q.eq("taskId", t._id))
        .collect();
      for (const c of comps) await ctx.db.delete(c._id);
      await ctx.db.delete(t._id);
    }
  },
});

export const addPlayer = mutation({
  args: { code: v.string(), name: v.string() },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const name = a.name.trim().slice(0, 60);
    if (!name) return;
    await ctx.db.insert("players", { name });
  },
});

export const removePlayer = mutation({
  args: { code: v.string(), playerId: v.id("players") },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const comps = await ctx.db
      .query("completions")
      .withIndex("by_player", (q) => q.eq("playerId", a.playerId))
      .collect();
    for (const c of comps) await ctx.db.delete(c._id);
    await ctx.db.delete(a.playerId);
  },
});

/* ---------- المظهر (الثيم) ---------- */

const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));

// رابط رفع مؤقت لملف (خط أو لوجو)
export const generateUploadUrl = mutation({
  args: { code: v.string() },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    return await ctx.storage.generateUploadUrl();
  },
});

// حفظ الألوان والخطوط والحجم والنصوص (من غير الملفات)
export const saveTheme = mutation({
  args: {
    code: v.string(),
    theme: v.object({
      colors: v.record(v.string(), v.string()),
      titleFont: v.string(),
      bodyFont: v.string(),
      scale: v.number(),
      radius: v.number(),
      siteTitle: v.string(),
      siteSub: v.string(),
      show: v.object({ podium: v.boolean(), feed: v.boolean(), note: v.boolean() }),
    }),
  },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const s = await ensureSettings(ctx);
    const old: Theme = s.theme ?? DEFAULT_THEME;
    const colors: Record<string, string> = { ...DEFAULT_THEME.colors };
    for (const k of Object.keys(DEFAULT_THEME.colors)) {
      const val = a.theme.colors[k];
      if (typeof val === "string" && /^#[0-9a-fA-F]{6}$/.test(val)) colors[k] = val;
    }
    const next: Theme = {
      ...old,
      colors,
      titleFont: a.theme.titleFont.trim().slice(0, 60) || DEFAULT_THEME.titleFont,
      bodyFont: a.theme.bodyFont.trim().slice(0, 60) || DEFAULT_THEME.bodyFont,
      scale: clamp(a.theme.scale, 0.8, 1.3),
      radius: clamp(a.theme.radius, 0, 28),
      siteTitle: a.theme.siteTitle.trim().slice(0, 60) || DEFAULT_THEME.siteTitle,
      siteSub: a.theme.siteSub.trim().slice(0, 60) || DEFAULT_THEME.siteSub,
      show: a.theme.show,
    };
    await ctx.db.patch(s._id, { theme: next });
  },
});

const kindV = v.union(v.literal("titleFont"), v.literal("bodyFont"), v.literal("logo"));

// بعد ما الملف يترفع: بنربطه بالمظهر ونمسح الملف القديم
export const setThemeFile = mutation({
  args: { code: v.string(), kind: kindV, storageId: v.id("_storage") },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const meta = await ctx.db.system.get(a.storageId);
    const limit = a.kind === "logo" ? 1_000_000 : 2_000_000;
    if (!meta || meta.size > limit) {
      await ctx.storage.delete(a.storageId);
      throw new ConvexError(a.kind === "logo" ? "اللوجو كبير، أقصى حجم ١ ميجا" : "الخط كبير، أقصى حجم ٢ ميجا");
    }
    const s = await ensureSettings(ctx);
    const t: Theme = s.theme ?? DEFAULT_THEME;
    if (a.kind === "titleFont") {
      if (t.titleFontFile) await ctx.storage.delete(t.titleFontFile);
      await ctx.db.patch(s._id, { theme: { ...t, titleFontFile: a.storageId, titleFont: "__custom" } });
    } else if (a.kind === "bodyFont") {
      if (t.bodyFontFile) await ctx.storage.delete(t.bodyFontFile);
      await ctx.db.patch(s._id, { theme: { ...t, bodyFontFile: a.storageId, bodyFont: "__custom" } });
    } else {
      if (t.logoFile) await ctx.storage.delete(t.logoFile);
      await ctx.db.patch(s._id, { theme: { ...t, logoFile: a.storageId } });
    }
  },
});

export const clearThemeFile = mutation({
  args: { code: v.string(), kind: kindV },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const s = await ensureSettings(ctx);
    const t: Theme = s.theme ?? DEFAULT_THEME;
    const next: Theme = { ...t };
    if (a.kind === "titleFont") {
      if (t.titleFontFile) await ctx.storage.delete(t.titleFontFile);
      delete next.titleFontFile;
      if (next.titleFont === "__custom") next.titleFont = DEFAULT_THEME.titleFont;
    } else if (a.kind === "bodyFont") {
      if (t.bodyFontFile) await ctx.storage.delete(t.bodyFontFile);
      delete next.bodyFontFile;
      if (next.bodyFont === "__custom") next.bodyFont = DEFAULT_THEME.bodyFont;
    } else {
      if (t.logoFile) await ctx.storage.delete(t.logoFile);
      delete next.logoFile;
    }
    await ctx.db.patch(s._id, { theme: next });
  },
});
