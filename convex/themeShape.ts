import { v } from "convex/values";
import type { Infer } from "convex/values";

// شكل بيانات المظهر (الثيم). الملفات (خطوط/لوجو) بتتخزّن في Convex storage.
export const themeValidator = v.object({
  colors: v.record(v.string(), v.string()),
  titleFont: v.string(),
  bodyFont: v.string(),
  scale: v.number(),
  radius: v.number(),
  siteTitle: v.string(),
  siteSub: v.string(),
  show: v.object({
    podium: v.boolean(),
    feed: v.boolean(),
    note: v.boolean(),
  }),
  titleFontFile: v.optional(v.id("_storage")),
  bodyFontFile: v.optional(v.id("_storage")),
  logoFile: v.optional(v.id("_storage")),
});

export type Theme = Infer<typeof themeValidator>;

export const DEFAULT_THEME: Theme = {
  colors: {
    primary: "#900000",
    header: "#6d0000",
    accent: "#f0c048",
    accent2: "#c07830",
    bg: "#f8efd6",
    surface: "#fffaf0",
    ink: "#2b0d0a",
    muted: "#6e5646",
    line: "#e3cf9f",
    tint: "#fbe7aa",
  },
  titleFont: "Reem Kufi",
  bodyFont: "IBM Plex Sans Arabic",
  scale: 1,
  radius: 12,
  siteTitle: "أسرة أبطال الإيمان",
  siteSub: "لوحة الصدارة",
  show: { podium: true, feed: true, note: true },
};
