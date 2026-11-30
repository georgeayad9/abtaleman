import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  // صف واحد بس: إعدادات المسابقة. كود الخدام هنا ومش بيتبعت للصفحة العامة أبداً.
  settings: defineTable({
    prize: v.string(),
    minPoints: v.number(),
    deadline: v.optional(v.number()),
    servantCode: v.string(),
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
});
