import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { themeValidator } from "./themeShape";

// نتيجة آخر مسابقة اتأرشفت: بتظهر للجمهور لحد ما تبدأ المسابقة الجديدة
const lastResultValidator = v.object({
  name: v.string(),
  endedAt: v.number(),
  prize: v.string(),
  minPoints: v.number(),
  qualified: v.array(v.object({ name: v.string(), score: v.number() })),
  playersWithScore: v.number(),
});

export default defineSchema({
  // صف واحد بس: إعدادات المسابقة. كود الخدام هنا ومش بيتبعت للصفحة العامة أبداً.
  settings: defineTable({
    prize: v.string(),
    minPoints: v.number(),
    deadline: v.optional(v.number()),
    servantCode: v.string(),
    theme: v.optional(themeValidator),
    logsFrom: v.optional(v.number()),
    // كود المسئول بعد ما يغيّره: بنخزّن بصمة (hash) بس، مش الكود نفسه
    adminSalt: v.optional(v.string()),
    adminHash: v.optional(v.string()),
    // الدوري الكبير الحالي: بيجمع درجات المسابقات اللي اتأرشفت من startedAt
    league: v.optional(v.object({ name: v.string(), prize: v.string(), planned: v.number(), startedAt: v.number() })),
    // المسابقة اتقفلت أوتوماتيك لما أول واحد وصل للحد الأدنى
    lock: v.optional(v.object({ at: v.number(), playerId: v.string(), name: v.string(), score: v.number() })),
    lastResult: v.optional(lastResultValidator),
    // المسابقة الجديدة لسه ما بدأتش: المسئول بيكتب المهام وبعدين يدوس «ابدأ المسابقة»
    waiting: v.optional(v.boolean()),
    // أقصى عدد مهام الخادم يقدر يأكدها للولد في اليوم (٠ = من غير حد، والافتراضي ٢)
    maxPerDay: v.optional(v.number()),
    // موسم الصفحة العامة: فاضي = تلقائي حسب التاريخ، أو مفتاح موسم مثبّت. والتأثيرات تتقفل لو false
    season: v.optional(v.string()),
    seasonFx: v.optional(v.boolean()),
  }),
  tasks: defineTable({
    title: v.string(),
    points: v.number(),
    order: v.number(),
  }),
  players: defineTable({
    name: v.string(),
  }),
  completions: defineTable({
    playerId: v.id("players"),
    taskId: v.id("tasks"),
    by: v.string(),
    at: v.number(),
  })
    .index("by_player", ["playerId"])
    .index("by_task", ["taskId"]),
  // سجل النشاط: كل تأكيد أو إلغاء، بالأسماء مكتوبة عشان يفضل مفهوم حتى لو اتمسح المتسابق
  logs: defineTable({
    at: v.number(),
    by: v.string(),
    playerId: v.optional(v.id("players")),
    taskId: v.optional(v.id("tasks")),
    playerName: v.string(),
    taskTitle: v.string(),
    points: v.number(),
    action: v.union(v.literal("add"), v.literal("remove")),
    via: v.optional(v.string()),
    origAt: v.optional(v.number()),
  }).index("by_at", ["at"]),
  // أرشيف المسابقات اللي خلصت
  archives: defineTable({
    name: v.string(),
    endedAt: v.number(),
    prize: v.string(),
    minPoints: v.number(),
    total: v.number(),
    playersCount: v.number(),
    winner: v.optional(v.string()),
    tasks: v.array(v.object({ title: v.string(), points: v.number() })),
    ranking: v.array(v.object({ name: v.string(), score: v.number(), tasksDone: v.number(), playerId: v.optional(v.string()) })),
  }),
  // لقطة من آخر إنهاء مسابقة عشان المسئول يقدر يتراجع (واحدة بس بتفضل)
  undoSnapshots: defineTable({
    archiveId: v.id("archives"),
    comps: v.array(v.object({ playerId: v.id("players"), taskId: v.id("tasks"), by: v.string(), at: v.number() })),
    prevLogsFrom: v.optional(v.number()),
    prevDeadline: v.optional(v.number()),
    prevLastResult: v.optional(lastResultValidator),
    prevWaiting: v.optional(v.boolean()),
    waitingAfter: v.optional(v.boolean()),
    prevLock: v.optional(v.object({ at: v.number(), playerId: v.string(), name: v.string(), score: v.number() })),
  }),
  // الدوريات الكبيرة اللي خلصت
  leagues: defineTable({
    name: v.string(),
    prize: v.string(),
    planned: v.number(),
    startedAt: v.number(),
    endedAt: v.number(),
    contests: v.number(),
    winner: v.optional(v.string()),
    ranking: v.array(v.object({ name: v.string(), total: v.number(), played: v.number() })),
  }),
});
