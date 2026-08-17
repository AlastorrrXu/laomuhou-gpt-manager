import { asc, count, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { applications, biteEvents } from "@/db/schema";

export const SUSPENSION_DAYS_PER_BITE = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

function parseDatabaseTime(value: string | null) {
  if (!value) return Number.NaN;
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  return Date.parse(normalized);
}

export type AccessStatus = {
  eligible: boolean;
  state: "blocked" | "active" | "ready";
  totalBites: number;
  totalSuspensionDays: number;
  pendingApplications: number;
  blockedUntil: string | null;
  remainingMs: number;
  activeGrantUntil: string | null;
};

export async function getAccessStatus(now = new Date()): Promise<AccessStatus> {
  const db = getDb();
  const bites = await db
    .select({ happenedAt: biteEvents.happenedAt })
    .from(biteEvents)
    .orderBy(asc(biteEvents.happenedAt), asc(biteEvents.id));

  let suspensionEnd = 0;
  for (const bite of bites) {
    const eventTime = parseDatabaseTime(bite.happenedAt);
    if (!Number.isFinite(eventTime)) continue;
    suspensionEnd = Math.max(suspensionEnd, eventTime) + SUSPENSION_DAYS_PER_BITE * DAY_MS;
  }

  const [pendingResult] = await db
    .select({ value: count() })
    .from(applications)
    .where(eq(applications.status, "pending"));

  const approvals = await db
    .select({ reviewedAt: applications.reviewedAt, durationMinutes: applications.durationMinutes })
    .from(applications)
    .where(eq(applications.status, "approved"))
    .orderBy(desc(applications.reviewedAt))
    .limit(20);

  let activeGrantEnd = 0;
  for (const approval of approvals) {
    const reviewedAt = parseDatabaseTime(approval.reviewedAt);
    if (!Number.isFinite(reviewedAt)) continue;
    activeGrantEnd = Math.max(activeGrantEnd, reviewedAt + approval.durationMinutes * 60 * 1000);
  }

  const nowMs = now.getTime();
  const blocked = suspensionEnd > nowMs;
  const active = !blocked && activeGrantEnd > nowMs;

  return {
    eligible: !blocked,
    state: blocked ? "blocked" : active ? "active" : "ready",
    totalBites: bites.length,
    totalSuspensionDays: bites.length * SUSPENSION_DAYS_PER_BITE,
    pendingApplications: Number(pendingResult?.value ?? 0),
    blockedUntil: suspensionEnd ? new Date(suspensionEnd).toISOString() : null,
    remainingMs: blocked ? suspensionEnd - nowMs : 0,
    activeGrantUntil: active ? new Date(activeGrantEnd).toISOString() : null,
  };
}

export function publicStatus(status: AccessStatus) {
  return {
    eligible: status.eligible,
    state: status.state,
    totalBites: status.totalBites,
    totalSuspensionDays: status.totalSuspensionDays,
    pendingApplications: status.pendingApplications,
    blockedUntil: status.blockedUntil,
    remainingMs: status.remainingMs,
    activeGrantUntil: status.activeGrantUntil,
  };
}
