import { ConvexError } from "convex/values";
import type { QueryCtx, MutationCtx } from "./_generated/server";

export type Role = "admin" | "servant" | null;

// كود المسئول بيتحط مرة واحدة كمتغير بيئة اسمه ADMIN_CODE (مش في الكود ولا في الجداول)
function adminCode(): string {
  const env = (globalThis as any).process?.env;
  return (env?.ADMIN_CODE as string | undefined) ?? "";
}

export async function roleFor(
  ctx: QueryCtx | MutationCtx,
  code: string,
): Promise<Role> {
  const c = (code ?? "").trim();
  if (!c) return null;
  const admin = adminCode();
  if (admin && c === admin) return "admin";
  const s = await ctx.db.query("settings").first();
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
