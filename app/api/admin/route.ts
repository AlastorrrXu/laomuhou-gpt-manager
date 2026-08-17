import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { applications, biteEvents } from "@/db/schema";
import {
  adminAuthConfigured,
  adminCookie,
  createAdminToken,
  expiredAdminCookie,
  isAdminRequest,
  isSameOrigin,
  passwordMatches,
} from "@/lib/admin-auth";
import { getAccessStatus } from "@/lib/access";

export const dynamic = "force-dynamic";

async function overview() {
  const db = getDb();
  const [status, bites, applicationRows] = await Promise.all([
    getAccessStatus(),
    db.select().from(biteEvents).orderBy(desc(biteEvents.happenedAt), desc(biteEvents.id)).limit(100),
    db.select().from(applications).orderBy(desc(applications.createdAt), desc(applications.id)).limit(100),
  ]);
  return { status, bites, applications: applicationRows };
}

export async function GET(request: Request) {
  if (!(await isAdminRequest(request))) {
    return Response.json({ authenticated: false, configured: adminAuthConfigured() }, { status: 401 });
  }
  try {
    return Response.json({ authenticated: true, ...(await overview()) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "无法读取管理档案";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return Response.json({ error: "请求来源无效" }, { status: 403 });
  let payload: Record<string, unknown>;
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "请求格式不正确" }, { status: 400 });
  }

  const action = typeof payload.action === "string" ? payload.action : "";
  if (action === "login") {
    if (!adminAuthConfigured()) return Response.json({ error: "管理员密码尚未配置" }, { status: 503 });
    const password = typeof payload.password === "string" ? payload.password : "";
    if (!(await passwordMatches(password))) return Response.json({ error: "密码不正确" }, { status: 401 });
    const token = await createAdminToken();
    return Response.json(
      { authenticated: true, ...(await overview()) },
      { headers: { "Set-Cookie": adminCookie(request, token), "Cache-Control": "no-store" } },
    );
  }

  if (action === "logout") {
    return Response.json(
      { authenticated: false },
      { headers: { "Set-Cookie": expiredAdminCookie(request), "Cache-Control": "no-store" } },
    );
  }

  if (!(await isAdminRequest(request))) return Response.json({ error: "请先登录管理员账户" }, { status: 401 });
  const db = getDb();

  if (action === "addBite") {
    const keeperName = typeof payload.keeperName === "string" ? payload.keeperName.trim() : "";
    const severity = typeof payload.severity === "string" ? payload.severity : "";
    const notes = typeof payload.notes === "string" ? payload.notes.trim() : "";
    const happenedAt = typeof payload.happenedAt === "string" ? new Date(payload.happenedAt) : new Date(Number.NaN);
    if (keeperName.length < 1 || keeperName.length > 50) return Response.json({ error: "请填写饲养员姓名" }, { status: 400 });
    if (!new Set(["轻微", "一般", "严重"]).has(severity)) return Response.json({ error: "请选择撕咬程度" }, { status: 400 });
    if (!Number.isFinite(happenedAt.getTime()) || happenedAt.getTime() > Date.now() + 5 * 60 * 1000) {
      return Response.json({ error: "撕咬时间无效" }, { status: 400 });
    }
    if (notes.length > 500) return Response.json({ error: "情况说明不能超过 500 字" }, { status: 400 });
    await db.insert(biteEvents).values({ keeperName, severity, notes, happenedAt: happenedAt.toISOString() });
    return Response.json({ ok: true, ...(await overview()) }, { status: 201 });
  }

  if (action === "review") {
    const id = Number(payload.id);
    const decision = payload.decision === "approved" ? "approved" : payload.decision === "rejected" ? "rejected" : "";
    const adminNote = typeof payload.adminNote === "string" ? payload.adminNote.trim().slice(0, 300) : "";
    if (!Number.isSafeInteger(id) || id <= 0 || !decision) return Response.json({ error: "审批参数无效" }, { status: 400 });
    const [application] = await db.select().from(applications).where(eq(applications.id, id)).limit(1);
    if (!application) return Response.json({ error: "申请不存在" }, { status: 404 });
    if (application.status !== "pending") return Response.json({ error: "这份申请已经处理过了" }, { status: 409 });
    if (decision === "approved") {
      const status = await getAccessStatus();
      if (!status.eligible) return Response.json({ error: "仍在停用期内，暂时不能批准" }, { status: 409 });
    }
    await db
      .update(applications)
      .set({ status: decision, adminNote, reviewedAt: new Date().toISOString() })
      .where(eq(applications.id, id));
    return Response.json({ ok: true, ...(await overview()) });
  }

  return Response.json({ error: "未知操作" }, { status: 400 });
}
