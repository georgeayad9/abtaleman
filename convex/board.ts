import { query, mutation } from "./_generated/server";
import { v, ConvexError } from "convex/values";
import { roleFor, requireStaff, leagueStandings, dayKey } from "./lib";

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

    const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
    const out = players.map((p) => {
      const done = byPlayer.get(p._id) ?? [];
      const score = done.reduce((a, d) => a + (points.get(d.t) ?? 0), 0);
      const week = done.reduce((a, d) => a + (d.at >= weekAgo ? (points.get(d.t) ?? 0) : 0), 0);
      const lastAt = done.reduce((m, d) => Math.max(m, d.at), 0);
      return { id: p._id, name: p.name, score, week, done, lastAt };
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

    let league = null as null | {
      name: string; prize: string; planned: number; contests: any[]; ranking: any[];
    };
    if (s && s.league) {
      const st = await leagueStandings(ctx, s.league.startedAt);
      league = {
        name: s.league.name, prize: s.league.prize, planned: s.league.planned,
        contests: st.contests,
        ranking: st.ranking.map((r) => ({ id: r.key, name: r.name, total: r.total, played: r.played, per: r.per })),
      };
    }
    const past = (await ctx.db.query("leagues").order("desc").take(10)).map((l) => ({
      name: l.name, prize: l.prize, endedAt: l.endedAt, contests: l.contests, winner: l.winner ?? null,
      top: l.ranking.slice(0, 3),
    }));

    return {
      theme,
      settings: s
        ? {
            prize: s.prize,
            minPoints: s.minPoints,
            deadline: s.deadline ?? null,
            lock: s.lock ? { at: s.lock.at, name: s.lock.name, score: s.lock.score } : null,
            results: s.lastResult ?? null,
            waiting: !!s.waiting,
            maxPerDay: s.maxPerDay ?? 2,
            season: s.season ?? null,
            seasonFx: s.seasonFx !== false,
          }
        : null,
      league,
      pastLeagues: past,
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
    via: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const role = await requireStaff(ctx, a.code);
    const settings = await ctx.db.query("settings").first();
    if (settings && settings.waiting) {
      throw new ConvexError("المسابقة الجديدة لسه ما بدأتش. المسئول هو اللي يبدأها.");
    }
    if (settings && settings.lock) {
      throw new ConvexError("المسابقة وقفت: " + settings.lock.name + " وصل للحد الأدنى. المسئول هو اللي يبدأ المسابقة الجديدة.");
    }
    const player = await ctx.db.get(a.playerId);
    const task = await ctx.db.get(a.taskId);
    if (!player || !task) throw new ConvexError("المتسابق أو المهمة مش موجودين");
    const by = a.by.trim().slice(0, 40) || "خادم";
    const via = a.via === "undo" ? "undo" : undefined;
    const existing = await ctx.db
      .query("completions")
      .withIndex("by_player", (q) => q.eq("playerId", a.playerId))
      .filter((q) => q.eq(q.field("taskId"), a.taskId))
      .first();
    const now = Date.now();
    if (a.done && !existing && role === "servant") {
      // الخادم مينفعش يأكّد أكتر من الحد في اليوم الواحد للولد (المسئول معفي عشان يصلّح الغلط)
      const limit = settings && settings.maxPerDay !== undefined ? settings.maxPerDay : 2;
      if (limit > 0) {
        const mine = await ctx.db.query("completions").withIndex("by_player", (q) => q.eq("playerId", a.playerId)).collect();
        const today = dayKey(now);
        const n = mine.filter((c) => dayKey(c.at) === today).length;
        if (n >= limit) {
          throw new ConvexError(`${player.name} اتأكّدله ${n} مهمة النهاردة، والحد الأقصى ${limit} في اليوم. كمّل بكرة.`);
        }
      }
    }
    if (a.done && !existing) {
      await ctx.db.insert("completions", { playerId: a.playerId, taskId: a.taskId, by, at: now });
      await ctx.db.insert("logs", {
        at: now, by, playerId: a.playerId, taskId: a.taskId,
        playerName: player.name, taskTitle: task.title, points: task.points, action: "add", via,
      });
      // أول واحد يوصل للحد الأدنى: المسابقة تقفل أوتوماتيك
      if (settings && settings.minPoints > 0) {
        const mine = await ctx.db.query("completions").withIndex("by_player", (q) => q.eq("playerId", a.playerId)).collect();
        let score = 0;
        for (const c of mine) {
          const t = c.taskId === a.taskId ? task : await ctx.db.get(c.taskId);
          if (t) score += t.points;
        }
        if (score >= settings.minPoints) {
          await ctx.db.patch(settings._id, { lock: { at: now, playerId: a.playerId, name: player.name, score } });
        }
      }
    }
    if (!a.done && existing) {
      await ctx.db.delete(existing._id);
      await ctx.db.insert("logs", {
        at: now, by, playerId: a.playerId, taskId: a.taskId,
        playerName: player.name, taskTitle: task.title, points: task.points, action: "remove", via,
        origAt: existing.at,
      });
    }
  },
});
