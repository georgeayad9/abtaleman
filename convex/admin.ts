import { query, mutation, internalMutation } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v, ConvexError } from "convex/values";
import { requireAdmin, sha256Hex, leagueStandings } from "./lib";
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
    maxPerDay: v.optional(v.number()),
  },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const s = await ensureSettings(ctx);
    await ctx.db.patch(s._id, {
      prize: a.prize.trim().slice(0, 80),
      minPoints: Math.max(0, Math.round(a.minPoints)),
      deadline: a.deadline ?? undefined,
      ...(a.maxPerDay !== undefined ? { maxPerDay: Math.max(0, Math.min(12, Math.round(a.maxPerDay))) } : {}),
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

/* ---------- سجل النشاط (للمسئول بس) ---------- */

async function findCompletion(ctx: MutationCtx | QueryCtx, playerId: Id<"players">, taskId: Id<"tasks">) {
  return await ctx.db
    .query("completions")
    .withIndex("by_player", (q) => q.eq("playerId", playerId))
    .filter((q) => q.eq(q.field("taskId"), taskId))
    .first();
}

export const activityLog = query({
  args: { code: v.string() },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const s = await ctx.db.query("settings").first();
    const from = s?.logsFrom ?? 0;
    const logs = await ctx.db
      .query("logs")
      .withIndex("by_at", (q) => q.gt("at", from))
      .order("desc")
      .take(300);
    const out = [];
    for (const l of logs) {
      // current: هل المهمة متأكدة دلوقتي؟ (null = المتسابق أو المهمة اتمسحت)
      let current: boolean | null = null;
      const pid = l.playerId, tid = l.taskId;
      if (pid && tid) {
        const p = await ctx.db.get(pid);
        const t = await ctx.db.get(tid);
        if (p && t) current = !!(await findCompletion(ctx, pid, tid));
      }
      out.push({
        id: l._id, at: l.at, by: l.by, player: l.playerName, task: l.taskTitle,
        points: l.points, action: l.action, via: l.via ?? null, current,
      });
    }
    return out;
  },
});

// المسئول يرجّع اللي خادم شاله، أو يلغي اللي خادم أكّده
export const restoreLog = mutation({
  args: { code: v.string(), logId: v.id("logs"), by: v.string() },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const l = await ctx.db.get(a.logId);
    if (!l || !l.playerId || !l.taskId) throw new ConvexError("السجل ده مش قابل للاسترجاع");
    const player = await ctx.db.get(l.playerId);
    const task = await ctx.db.get(l.taskId);
    if (!player || !task) throw new ConvexError("المتسابق أو المهمة اتمسحت");
    const existing = await findCompletion(ctx, l.playerId, l.taskId);
    const who = a.by.trim().slice(0, 40) || "المسئول";
    const now = Date.now();
    if (l.action === "remove") {
      if (existing) throw new ConvexError("المهمة دي متأكدة فعلاً");
      await ctx.db.insert("completions", { playerId: l.playerId, taskId: l.taskId, by: l.by, at: l.origAt ?? now });
      await ctx.db.insert("logs", {
        at: now, by: who, playerId: l.playerId, taskId: l.taskId,
        playerName: player.name, taskTitle: task.title, points: task.points, action: "add", via: "restore",
      });
    } else {
      if (!existing) throw new ConvexError("المهمة دي مش متأكدة دلوقتي");
      await ctx.db.delete(existing._id);
      await ctx.db.insert("logs", {
        at: now, by: who, playerId: l.playerId, taskId: l.taskId,
        playerName: player.name, taskTitle: task.title, points: task.points, action: "remove", via: "restore",
        origAt: existing.at,
      });
    }
  },
});

/* ---------- النسخة الاحتياطية ---------- */

export const exportAll = query({
  args: { code: v.string() },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const s = await ctx.db.query("settings").first();
    const tasks = (await ctx.db.query("tasks").collect()).sort((x, y) => x.order - y.order);
    const players = await ctx.db.query("players").collect();
    const comps = await ctx.db.query("completions").collect();
    const logs = await ctx.db.query("logs").withIndex("by_at").order("desc").take(5000);
    const archives = await ctx.db.query("archives").collect();
    const pn = new Map(players.map((p) => [p._id as string, p.name]));
    const tn = new Map(tasks.map((t) => [t._id as string, t]));
    return {
      exportedAt: Date.now(),
      settings: s ? { prize: s.prize, minPoints: s.minPoints, deadline: s.deadline ?? null } : null,
      tasks: tasks.map((t) => ({ title: t.title, points: t.points })),
      players: players.map((p) => p.name),
      completions: comps
        .filter((c) => pn.has(c.playerId) && tn.has(c.taskId))
        .map((c) => ({ player: pn.get(c.playerId) as string, task: (tn.get(c.taskId) as { title: string }).title, points: (tn.get(c.taskId) as { points: number }).points, by: c.by, at: c.at })),
      logs: logs.map((l) => ({ at: l.at, by: l.by, player: l.playerName, task: l.taskTitle, points: l.points, action: l.action, via: l.via ?? null })),
      archives: archives.map((r) => ({ name: r.name, endedAt: r.endedAt, prize: r.prize, minPoints: r.minPoints, total: r.total, playersCount: r.playersCount, winner: r.winner ?? null, tasks: r.tasks, ranking: r.ranking })),
    };
  },
});

/* ---------- مسابقة جديدة + الأرشيف ---------- */

export const startNewContest = mutation({
  args: { code: v.string(), name: v.string() },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const s = await ensureSettings(ctx);
    const tasks = await ctx.db.query("tasks").collect();
    const players = await ctx.db.query("players").collect();
    const comps = await ctx.db.query("completions").collect();
    if (!comps.length) throw new ConvexError("المسابقة الحالية لسه مفيهاش أي درجات");
    const pts = new Map(tasks.map((t) => [t._id as string, t.points]));
    const per = new Map<string, { score: number; n: number; last: number }>();
    for (const c of comps) {
      if (!pts.has(c.taskId)) continue;
      const cur = per.get(c.playerId) ?? { score: 0, n: 0, last: 0 };
      cur.score += pts.get(c.taskId) as number;
      cur.n += 1;
      cur.last = Math.max(cur.last, c.at);
      per.set(c.playerId, cur);
    }
    const ranking = players
      .map((p) => ({ id: p._id as string, name: p.name, ...(per.get(p._id) ?? { score: 0, n: 0, last: 0 }) }))
      .filter((r) => r.score > 0)
      .sort((x, y) => y.score - x.score || x.last - y.last || x.name.localeCompare(y.name, "ar"));
    const now = Date.now();
    // لو المسابقة اتقفلت أوتوماتيك فالفايز هو أول واحد وصل، مش بالضرورة صاحب أعلى درجة
    const winner = s.lock ? s.lock.name : ranking.length && ranking[0].score >= s.minPoints ? ranking[0].name : undefined;
    const doneBefore = s.league ? (await leagueStandings(ctx, s.league.startedAt)).contests.length : 0;
    const archiveId = await ctx.db.insert("archives", {
      name: a.name.trim().slice(0, 80) || `المسابقة ${doneBefore + 1}`,
      endedAt: now,
      prize: s.prize,
      minPoints: s.minPoints,
      total: tasks.reduce((x, t) => x + t.points, 0),
      playersCount: players.length,
      winner,
      tasks: [...tasks].sort((x, y) => x.order - y.order).map((t) => ({ title: t.title, points: t.points })),
      ranking: ranking.slice(0, 400).map((r) => ({ name: r.name, score: r.score, tasksDone: r.n, playerId: r.id })),
    });
    // لقطة للتراجع: بنحتفظ بآخر واحدة بس
    for (const old of await ctx.db.query("undoSnapshots").collect()) await ctx.db.delete(old._id);
    if (comps.length <= 7000) {
      await ctx.db.insert("undoSnapshots", {
        archiveId,
        comps: comps.map((c) => ({ playerId: c.playerId, taskId: c.taskId, by: c.by, at: c.at })),
        prevLogsFrom: s.logsFrom, prevDeadline: s.deadline, prevLock: s.lock, prevLastResult: s.lastResult, prevWaiting: s.waiting, waitingAfter: true,
      });
    }
    for (const c of comps) await ctx.db.delete(c._id);
    // المتأهلين للجمهور: اللي وصلوا للحد الأدنى، والفايز الأول (لو المسابقة اتقفلت) يتصدّرهم
    const q = s.minPoints > 0 ? ranking.filter((r) => r.score >= s.minPoints) : [];
    if (s.lock) q.sort((x, y) => (y.id === s.lock!.playerId ? 1 : 0) - (x.id === s.lock!.playerId ? 1 : 0));
    await ctx.db.patch(s._id, {
      logsFrom: now, deadline: undefined, lock: undefined, waiting: true,
      lastResult: {
        name: a.name.trim().slice(0, 80) || `المسابقة ${doneBefore + 1}`,
        endedAt: now, prize: s.prize, minPoints: s.minPoints,
        qualified: q.slice(0, 50).map((r) => ({ name: r.name, score: r.score })),
        playersWithScore: ranking.length,
      },
    });
  },
});

// المسئول يبدأ المسابقة الجديدة بعد ما يكتب المهام: الصفحة العامة بتتحوّل للمسابقة الجديدة
export const startContest = mutation({
  args: { code: v.string(), deadline: v.optional(v.number()) },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const s = await ensureSettings(ctx);
    if (!s.waiting) throw new ConvexError("المسابقة شغّالة بالفعل");
    if (!(await ctx.db.query("tasks").first())) throw new ConvexError("اكتب مهام المسابقة الجديدة الأول من تبويب المهام");
    if (a.deadline !== undefined && a.deadline <= Date.now()) throw new ConvexError("الموعد النهائي لازم يكون في المستقبل");
    // بدء المسابقة بيشغّل العدّاد: لو اتحدد موعد جديد بيتحفظ، وإلا الموعد القديم (لو متظبط من الإعدادات) هو اللي يمشي
    await ctx.db.patch(s._id, { waiting: undefined, lock: undefined, lastResult: undefined, ...(a.deadline !== undefined ? { deadline: a.deadline } : {}) });
  },
});

// التراجع عن آخر إنهاء مسابقة: بيرجّع الدرجات والقفل والموعد ويمسح الأرشيف ده
export const undoLastContest = mutation({
  args: { code: v.string() },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const s = await ensureSettings(ctx);
    const snap = await ctx.db.query("undoSnapshots").first();
    if (!snap) throw new ConvexError("مفيش إنهاء يتراجع عنه");
    if (await ctx.db.query("completions").first()) {
      throw new ConvexError("المسابقة الجديدة بدأت وفيها درجات، فمينفعش التراجع دلوقتي");
    }
    if (snap.waitingAfter && !s.waiting) throw new ConvexError("المسابقة الجديدة بدأت، فمينفعش التراجع دلوقتي");
    const arch = await ctx.db.get(snap.archiveId);
    for (const c of snap.comps) {
      const [pl, tk] = await Promise.all([ctx.db.get(c.playerId), ctx.db.get(c.taskId)]);
      if (pl && tk) await ctx.db.insert("completions", { playerId: c.playerId, taskId: c.taskId, by: c.by, at: c.at });
    }
    await ctx.db.patch(s._id, { logsFrom: snap.prevLogsFrom, deadline: snap.prevDeadline, lock: snap.prevLock, lastResult: snap.prevLastResult, waiting: snap.prevWaiting });
    if (arch) await ctx.db.delete(arch._id);
    await ctx.db.delete(snap._id);
  },
});

// إعدادات الدوري الكبير (ويبدأه لو لسه مفيش)
export const saveLeague = mutation({
  args: { code: v.string(), name: v.string(), prize: v.string(), planned: v.number() },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const s = await ensureSettings(ctx);
    const name = a.name.trim().slice(0, 80);
    if (!name) throw new ConvexError("اكتب اسم الدوري");
    await ctx.db.patch(s._id, {
      league: {
        name,
        prize: a.prize.trim().slice(0, 80),
        planned: Math.max(1, Math.min(100, Math.round(a.planned) || 10)),
        startedAt: s.league ? s.league.startedAt : (s.logsFrom ?? 0),
      },
    });
  },
});

// إنهاء الدوري الكبير وإعلان الفايز: بيتحفظ في الدوريات القديمة
export const endLeague = mutation({
  args: { code: v.string() },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const s = await ensureSettings(ctx);
    if (!s.league) throw new ConvexError("مفيش دوري شغّال");
    const st = await leagueStandings(ctx, s.league.startedAt);
    if (!st.contests.length) throw new ConvexError("الدوري لسه مفيهوش مسابقات خلصت");
    await ctx.db.insert("leagues", {
      name: s.league.name, prize: s.league.prize, planned: s.league.planned,
      startedAt: s.league.startedAt, endedAt: Date.now(), contests: st.contests.length,
      winner: st.ranking.length ? st.ranking[0].name : undefined,
      ranking: st.ranking.slice(0, 400).map((r) => ({ name: r.name, total: r.total, played: r.played })),
    });
    await ctx.db.patch(s._id, { league: undefined });
  },
});

// لو القفل الأوتوماتيك حصل بالغلط (تأكيد غلط مثلاً)، المسئول يفتح المسابقة تاني
export const unlockContest = mutation({
  args: { code: v.string() },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const s = await ensureSettings(ctx);
    await ctx.db.patch(s._id, { lock: undefined });
  },
});

export const archivesList = query({
  args: { code: v.string() },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const rows = await ctx.db.query("archives").order("desc").take(30);
    const snap = await ctx.db.query("undoSnapshots").first();
    const s0 = await ctx.db.query("settings").first();
    return rows.map((r) => ({
      undo: !!snap && snap.archiveId === r._id && (!snap.waitingAfter || !!s0?.waiting),
      id: r._id, name: r.name, endedAt: r.endedAt, prize: r.prize, minPoints: r.minPoints,
      total: r.total, playersCount: r.playersCount, winner: r.winner ?? null,
      rankedCount: r.ranking.length, top: r.ranking.slice(0, 10),
    }));
  },
});

/* ---------- كود المسئول ---------- */

// المسئول يغيّر كوده. بعدها الكود القديم (وحتى ADMIN_CODE) مبيشتغلش، وهو بس اللي يعرف الجديد.
export const changeAdminCode = mutation({
  args: { code: v.string(), newCode: v.string() },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const next = a.newCode.trim();
    if (next.length < 6) throw new ConvexError("الكود لازم يكون ٦ حروف أو أرقام على الأقل");
    if (next.length > 64) throw new ConvexError("الكود طويل أوي");
    if (next === a.code.trim()) throw new ConvexError("ده نفس الكود الحالي");
    const s = await ensureSettings(ctx);
    if (next === s.servantCode) throw new ConvexError("لازم يختلف عن كود الخدام");
    const salt = Array.from(crypto.getRandomValues(new Uint8Array(16))).map((b) => b.toString(16).padStart(2, "0")).join("");
    await ctx.db.patch(s._id, { adminSalt: salt, adminHash: await sha256Hex(salt + next) });
  },
});

// للطوارئ بس لو نسيت الكود: بتتشغّل من التيرمنال، ومحدش يقدر يناديها من الموقع.
// بترجّع كود المسئول لقيمة ADMIN_CODE. الأمر: npx convex run admin:resetAdminCode --prod
export const resetAdminCode = internalMutation({
  args: {},
  handler: async (ctx) => {
    const s = await ctx.db.query("settings").first();
    if (s) await ctx.db.patch(s._id, { adminSalt: undefined, adminHash: undefined });
  },
});

// للطوارئ: استرجاع آخر مسابقة اتأرشفت قبل ما يبقى فيه زرار تراجع. بتتشغّل من التيرمنال بس.
// بتعيد بناء الدرجات من سجل النشاط (logs). جرّبها الأول بـ dryRun=true وقارن الأرقام، وبعدين شغّلها بـ false.
// الأمر: npx convex run admin:recoverLastContest '{"dryRun":true}' --prod
export const recoverLastContest = internalMutation({
  args: { dryRun: v.boolean() },
  handler: async (ctx, a) => {
    const s = await ctx.db.query("settings").first();
    if (!s) throw new ConvexError("مفيش إعدادات");
    if (await ctx.db.query("completions").first()) throw new ConvexError("فيه درجات حالية، مينفعش");
    const arch = await ctx.db.query("archives").order("desc").take(2);
    if (!arch.length) throw new ConvexError("مفيش أرشيف");
    const last = arch[0];
    const prevEnd = arch.length > 1 ? arch[1].endedAt : 0;
    const logs = (await ctx.db.query("logs").withIndex("by_at", (q) => q.gte("at", prevEnd)).collect())
      .filter((l) => l.at <= last.endedAt && l.playerId && l.taskId)
      .sort((x, y) => x.at - y.at);
    const state = new Map<string, { playerId: Id<"players">; taskId: Id<"tasks">; by: string; at: number }>();
    for (const l of logs) {
      const key = `${l.playerId}|${l.taskId}`;
      if (l.action === "add") state.set(key, { playerId: l.playerId!, taskId: l.taskId!, by: l.by, at: l.at });
      else state.delete(key);
    }
    const tasks = new Map((await ctx.db.query("tasks").collect()).map((t) => [t._id as string, t.points]));
    const players = new Map((await ctx.db.query("players").collect()).map((p) => [p._id as string, p.name]));
    const score = new Map<string, number>();
    let rows = 0;
    for (const c of state.values()) {
      if (!tasks.has(c.taskId) || !players.has(c.playerId)) continue;
      rows++;
      score.set(c.playerId, (score.get(c.playerId) ?? 0) + (tasks.get(c.taskId) as number));
    }
    const rebuilt = [...score.entries()].map(([id, sc]) => ({ name: players.get(id) as string, score: sc }));
    const wasMap = new Map(last.ranking.map((r) => [r.name, r.score]));
    const mismatches = rebuilt.filter((r) => wasMap.get(r.name) !== r.score).map((r) => `${r.name}: رجع ${r.score} والأرشيف ${wasMap.get(r.name) ?? "مش موجود"}`);
    for (const r of last.ranking) if (!rebuilt.find((x) => x.name === r.name)) mismatches.push(`${r.name}: الأرشيف ${r.score} ومش لاقيه في السجل`);
    const report = { archive: last.name, completions: rows, players: rebuilt.length, archivePlayers: last.ranking.length, mismatches: mismatches.slice(0, 20), dryRun: a.dryRun };
    if (a.dryRun) return report;
    for (const c of state.values()) {
      if (tasks.has(c.taskId) && players.has(c.playerId)) await ctx.db.insert("completions", c);
    }
    await ctx.db.patch(s._id, { logsFrom: arch.length > 1 ? arch[1].endedAt : undefined, lock: undefined, lastResult: undefined, waiting: undefined });
    await ctx.db.delete(last._id);
    for (const old of await ctx.db.query("undoSnapshots").collect()) await ctx.db.delete(old._id);
    return report;
  },
});

const SEASON_KEYS = ["nativityFast", "christmas", "lent", "passion", "easter", "apostles", "annual", "virgin", "nayrouz"];
// موسم الصفحة العامة: null = تلقائي حسب التاريخ
export const saveSeason = mutation({
  args: { code: v.string(), season: v.union(v.string(), v.null()), fx: v.boolean() },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.code);
    const s = await ensureSettings(ctx);
    if (a.season !== null && !SEASON_KEYS.includes(a.season)) throw new ConvexError("موسم مش معروف");
    await ctx.db.patch(s._id, { season: a.season ?? undefined, seasonFx: a.fx ? undefined : false });
  },
});
