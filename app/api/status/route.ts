import { getAccessStatus, publicStatus } from "@/lib/access";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const status = await getAccessStatus();
    return Response.json(publicStatus(status), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "无法读取档案";
    return Response.json({ error: message }, { status: 500 });
  }
}
