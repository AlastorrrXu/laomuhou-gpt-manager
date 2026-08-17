export const ADMIN_COOKIE = "keeper_session";
const SESSION_SECONDS = 12 * 60 * 60;
const encoder = new TextEncoder();

function runtimeSecret(name: "ADMIN_PASSWORD" | "ADMIN_SESSION_SECRET") {
  return globalThis.__LAOMUHOU_RUNTIME_ENV__?.[name]?.trim() ?? "";
}

function bytesToHex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string) {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

async function importSigningKey(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function passwordDigest(password: string, sessionSecret: string) {
  return crypto.subtle.digest("SHA-256", encoder.encode(`${sessionSecret.slice(0, 24)}\u0000${password}`));
}

export function adminAuthConfigured() {
  return Boolean(runtimeSecret("ADMIN_PASSWORD") && runtimeSecret("ADMIN_SESSION_SECRET"));
}

export async function passwordMatches(candidate: string) {
  const expected = runtimeSecret("ADMIN_PASSWORD");
  const sessionSecret = runtimeSecret("ADMIN_SESSION_SECRET");
  if (!expected || !sessionSecret) return false;
  const [candidateDigest, expectedDigest] = await Promise.all([
    passwordDigest(candidate, sessionSecret),
    passwordDigest(expected, sessionSecret),
  ]);
  const left = new Uint8Array(candidateDigest);
  const right = new Uint8Array(expectedDigest);
  let mismatch = left.length ^ right.length;
  for (let index = 0; index < Math.min(left.length, right.length); index += 1) mismatch |= left[index] ^ right[index];
  return mismatch === 0;
}

export async function createAdminToken() {
  const secret = runtimeSecret("ADMIN_SESSION_SECRET");
  if (!secret) throw new Error("Admin authentication is not configured");
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const key = await importSigningKey(secret);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(String(expiresAt)));
  return `${expiresAt}.${bytesToHex(signature)}`;
}

function readCookie(request: Request, name: string) {
  const cookieHeader = request.headers.get("cookie") ?? "";
  for (const part of cookieHeader.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return decodeURIComponent(value.join("="));
  }
  return null;
}

export async function isAdminRequest(request: Request) {
  const token = readCookie(request, ADMIN_COOKIE);
  const secret = runtimeSecret("ADMIN_SESSION_SECRET");
  if (!token || !secret) return false;
  const [expiresText, signatureText, extra] = token.split(".");
  if (!expiresText || !signatureText || extra || !/^\d+$/.test(expiresText)) return false;
  const expiresAt = Number(expiresText);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) return false;
  const signature = hexToBytes(signatureText);
  if (!signature) return false;
  const key = await importSigningKey(secret);
  return crypto.subtle.verify("HMAC", key, signature, encoder.encode(expiresText));
}

export function adminCookie(request: Request, token: string) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${ADMIN_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_SECONDS}${secure}`;
}

export function expiredAdminCookie(request: Request) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${ADMIN_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
}

export function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}
