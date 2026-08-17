import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { applications } from "@/db/schema";
import { isSameOrigin } from "@/lib/admin-auth";
import { getAccessStatus, publicStatus } from "@/lib/access";

export const dynamic = "force-dynamic";

const PURPOSES = new Set(["网页搜索", "学习问答", "写作辅助", "图片创作", "其他"]);
const DURATIONS = new Set([15, 30, 45, 60]);

function newApplicationCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const body = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
  return `MH-${body}`;
}

export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get("code")?.trim().toUpperCase() ?? "";
  if (!/^MH-[0-9A-F]{16}$/.test(code)) {
    return Response.json({ error: "申请编号格式不正确" }, { status: 400 });
  }
  const db = getDb();
  const [application] = await db
    .select({
      code: applications.code,
      purpose: applications.purpose,
      durationMinutes: applications.durationMinutes,
      status: applications.status,
      adminNote: applications.adminNote,
      createdAt: applications.createdAt,
      reviewedAt: applications.reviewedAt,
    })
    .from(applications)
    .where(eq(applications.code, code))
    .orderBy(desc(applications.id))
    .limit(1);
  if (!application) return Response.json({ error: "没有找到这份申请" }, { status: 404 });
  return Response.json({ application }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return Response.json({ error: "请求来源无效" }, { status: 403 });
  try {
    const payload = (await request.json()) as Record<string, unknown>;
    const purpose = typeof payload.purpose === "string" ? payload.purpose.trim() : "";
    const durationMinutes = Number(payload.durationMinutes);
    const reason = typeof payload.reason === "string" ? payload.reason.trim() : "";
    const pledged = payload.pledged === true;
    if (!PURPOSES.has(purpose)) return Response.json({ error: "请选择有效的使用用途" }, { status: 400 });
    if (!DURATIONS.has(durationMinutes)) return Response.json({ error: "请选择有效的使用时长" }, { status: 400 });
    if (reason.length < 8 || reason.length > 500) return Response.json({ error: "申请理由需要 8–500 个字" }, { status: 400 });
    if (!pledged) return Response.json({ error: "请先作出文明使用承诺" }, { status: 400 });

    const db = getDb();
    const [application] = await db
      .insert(applications)
      .values({ code: newApplicationCode(), purpose, durationMinutes, reason, pledged: true })
      .returning({
        code: applications.code,
        purpose: applications.purpose,
        durationMinutes: applications.durationMinutes,
        status: applications.status,
        createdAt: applications.createdAt,
      });
    const status = await getAccessStatus();
    return Response.json({ application, access: publicStatus(status) }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "提交失败";
    return Response.json({ error: message }, { status: 500 });
  }
}
