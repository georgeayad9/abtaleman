import { ConvexError } from "convex/values";
import type { QueryCtx, MutationCtx } from "./_generated/server";

export type Role = "admin" | "servant" | null;

// كود المسئول بيتحط مرة واحدة كمتغير بيئة اسمه ADMIN_CODE (مش في الكود ولا في الجداول)
function adminCode(): string {
  const env = (globalThis as any).process?.env;
  return (env?.ADMIN_CODE as string | undefined) ?? "";
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function roleFor(
  ctx: QueryCtx | MutationCtx,
  code: string,
): Promise<Role> {
  const c = (code ?? "").trim();
  if (!c) return null;
  const s = await ctx.db.query("settings").first();
  if (s && s.adminHash && s.adminSalt) {
    // المسئول غيّر كوده: الكود الجديد هو الوحيد اللي بيشتغل
    if ((await sha256Hex(s.adminSalt + c)) === s.adminHash) return "admin";
  } else {
    const admin = adminCode();
    if (admin && c === admin) return "admin";
  }
  if (s && s.servantCode && c === s.servantCode) return "servant";
  return null;
}

export async function requireAdmin(ctx: QueryCtx | MutationCtx, code: string) {
  if ((await roleFor(ctx, code)) !== "admin") {
    throw new ConvexError("كود المسئول مش صح");
  }
}

export async function requireStaff(
  ctx: QueryCtx | MutationCtx,
  code: string,
): Promise<"admin" | "servant"> {
  const r = await roleFor(ctx, code);
  if (!r) throw new ConvexError("الكود مش صح");
  return r;
}

// اليوم بيبدأ الساعة ٤ الفجر بتوقيت القاهرة (اللي بيأكّد بعد نص الليل لسه محسوب على اليوم اللي فات)
export const DAY_START_HOUR = 4;
export function dayKey(ms: number): string {
  const shifted = ms - DAY_START_HOUR * 3600 * 1000;
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(shifted));
  } catch {
    return new Date(shifted + 2 * 3600 * 1000).toISOString().slice(0, 10);
  }
}

// ترتيب الدوري الكبير: مجموع درجات كل المسابقات اللي اتأرشفت من startedAt (كل واحد بيحتفظ بدرجاته حتى لو ما كسبش)
export async function leagueStandings(ctx: QueryCtx | MutationCtx, startedAt: number) {
  const arch = (await ctx.db.query("archives").collect())
    .filter((a) => a.endedAt >= startedAt)
    .sort((x, y) => x.endedAt - y.endedAt);
  const contests = arch.map((a, i) => ({ no: i + 1, name: a.name, endedAt: a.endedAt, winner: a.winner ?? null, prize: a.prize, total: a.total, top: a.ranking.slice(0, 10).map((r) => ({ name: r.name, score: r.score })) }));
  const map = new Map<string, { name: string; total: number; played: number; per: number[] }>();
  arch.forEach((a, i) => {
    for (const r of a.ranking) {
      const key = r.playerId ?? "n:" + r.name;
      let e = map.get(key);
      if (!e) { e = { name: r.name, total: 0, played: 0, per: new Array(arch.length).fill(0) }; map.set(key, e); }
      e.name = r.name;
      e.total += r.score;
      e.played += 1;
      e.per[i] = r.score;
    }
  });
  const ranking = [...map.entries()]
    .map(([key, e]) => ({ key, ...e }))
    .sort((x, y) => y.total - x.total || y.played - x.played || x.name.localeCompare(y.name, "ar"));
  return { contests, ranking };
}
