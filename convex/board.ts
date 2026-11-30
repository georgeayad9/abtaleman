import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { roleFor, requireStaff } from "./lib";

// اللي بيشوفه الكل: المهام والترتيب والأخبار. مفيهوش أي كود.
export const get = query({
  args: {},
  handler: async (ctx) => {
    const s = await ctx.db.query("settings").first();
    const tasks = (await ctx.db.query("tasks").collect()).sort(
      (a, b) => a.order - b.order,
    );
    const players = await ctx.db.query("players").collect();
    const comps = await ctx.db.query("completions").collect();

    const points = new Map<string, number>();
    const title = new Map<string, string>();
    for (const t of tasks) {
      points.set(t._id, t.points);
      title.set(t._id, t.title);
    }
    const doneCount = new Map<string, number>();
    const byPlayer = new Map<
      string,
      { t: string; by: string; at: number }[]
    >();
    for (const c of comps) {
      if (!points.has(c.taskId)) continue;
      doneCount.set(c.taskId, (doneCount.get(c.taskId) ?? 0) + 1);
      const arr = byPlayer.get(c.playerId) ?? [];
      arr.push({ t: c.taskId, by: c.by, at: c.at });
      byPlayer.set(c.playerId, arr);
    }
    const name = new Map<string, string>();
    for (const p of players) name.set(p._id, p.name);

    const out = players.map((p) => {
      const done = byPlayer.get(p._id) ?? [];
      const score = done.reduce((a, d) => a + (points.get(d.t) ?? 0), 0);
      const lastAt = done.reduce((m, d) => Math.max(m, d.at), 0);
      return { id: p._id, name: p.name, score, done, lastAt };
    });

    const feed = comps
      .filter((c) => points.has(c.taskId) && name.has(c.playerId))
      .sort((a, b) => b.at - a.at)
      .slice(0, 12)
      .map((c) => ({
        who: name.get(c.playerId) as string,
        task: title.get(c.taskId) as string,
        by: c.by,
        at: c.at,
      }));

    const th = s ? s.theme : undefined;
    const theme = th
      ? {
          colors: th.colors,
          titleFont: th.titleFont,
          bodyFont: th.bodyFont,
          scale: th.scale,
          radius: th.radius,
          siteTitle: th.siteTitle,
          siteSub: th.siteSub,
          show: th.show,
          titleFontUrl: th.titleFontFile ? await ctx.storage.getUrl(th.titleFontFile) : null,
          bodyFontUrl: th.bodyFontFile ? await ctx.storage.getUrl(th.bodyFontFile) : null,
          logoUrl: th.logoFile ? await ctx.storage.getUrl(th.logoFile) : null,
        }
      : null;

    return {
      theme,
      settings: s
        ? {
            prize: s.prize,
            minPoints: s.minPoints,
            deadline: s.deadline ?? null,
          }
        : null,
      tasks: tasks.map((t) => ({
        id: t._id,
        title: t.title,
        points: t.points,
        doneCount: doneCount.get(t._id) ?? 0,
      })),
      players: out,
      feed,
      total: tasks.reduce((a, t) => a + t.points, 0),
    };
  },
});

// الدور بتاع الكود: "admin" أو "servant" أو null
export const role = query({
  args: { code: v.string() },
  handler: async (ctx, a) => {
    return await roleFor(ctx, a.code);
  },
});

// الخادم أو المسئول يعلّم إن المخدوم خلّص مهمة (أو يلغيها)
export const confirm = mutation({
  args: {
    code: v.string(),
    by: v.string(),
    playerId: v.id("players"),
    taskId: v.id("tasks"),
    done: v.boolean(),
  },
  handler: async (ctx, a) => {
    await requireStaff(ctx, a.code);
    const existing = await ctx.db
      .query("completions")
      .withIndex("by_player", (q) => q.eq("playerId", a.playerId))
      .filter((q) => q.eq(q.field("taskId"), a.taskId))
      .first();
    if (a.done && !existing) {
      await ctx.db.insert("completions", {
        playerId: a.playerId,
        taskId: a.taskId,
        by: a.by.trim().slice(0, 40) || "خادم",
        at: Date.now(),
      });
    }
    if (!a.done && existing) {
      await ctx.db.delete(existing._id);
    }
  },
});
