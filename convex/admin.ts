import { query, mutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { requireAdmin } from "./lib";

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
