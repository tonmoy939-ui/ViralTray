// ViralTray admin AI engine chat: engine-chat
// Admins only. POST { message: string } -> { answer: string }. Does not write to the database.
// Deploy with verify_jwt = false; auth is checked here.

import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";

const DEFAULT_GLOBAL_RULES = [
  "- Sound like a sharp human creator, not a marketing bot. No hashtags spam, no emojis overload, no 'In today\'s fast-paced world'.",
  "- Specific, useful, opinionated. Short lines, line breaks like real X posts. Most posts under 280 characters unless it is a list or thread opener.",
  "- Never invent fake statistics presented as facts about real people.",
].join("\n");

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

function decodeJwtPayload(token: string): Record<string, unknown> {
  try {
    const part = token.split(".")[1] || "";
    const norm = part.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(norm));
  } catch { return {}; }
}

async function verifyAdminToken(sb: SupabaseClient, req: Request): Promise<{ userId: string } | null> {
  const auth = req.headers.get("Authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data?.user) return null;
  const { data: prof } = await sb.from("profiles").select("is_admin").eq("id", data.user.id).maybeSingle();
  if (!prof?.is_admin) return null;
  // Enforce aal2 when the admin has a verified MFA factor
  const factors = Array.isArray((data.user as any).factors) ? (data.user as any).factors : [];
  const hasVerifiedMfa = factors.some((f: any) => f.status === "verified");
  if (hasVerifiedMfa) {
    const claims = decodeJwtPayload(token);
    if (claims.aal !== "aal2") return null;
  }
  return { userId: data.user.id };
}

const MAX_FILES = 5;
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
const MAX_BODY_BYTES = 15 * 1024 * 1024;

const TYPES: Record<string, string[]> = {
  "image/png": ["png"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/webp": ["webp"],
  "application/pdf": ["pdf"],
  "text/plain": ["txt"],
  "text/markdown": ["md"],
  "text/csv": ["csv"],
  "application/json": ["json"],
};

class AttachmentError extends Error {}

type ChatPart = { text: string } | { inline_data: { mime_type: string; data: string } };

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  return signature.every((b, i) => bytes[offset + i] === b);
}

function attachmentParts(value: unknown): ChatPart[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new AttachmentError("attachments must be an array");
  if (value.length > MAX_FILES) throw new AttachmentError("too many attachments (max 5 files)");
  const parts: ChatPart[] = [];
  let total = 0;
  for (const item of value) {
    if (!item || typeof item !== "object") throw new AttachmentError("invalid attachment");
    const a = item as Record<string, unknown>;
    const name = typeof a.name === "string" ? a.name.trim() : "";
    const mime = typeof a.mime === "string" ? a.mime : "";
    const data = a.data;
    if (!name || name.length > 200) throw new AttachmentError("invalid attachment name");
    if (!Object.prototype.hasOwnProperty.call(TYPES, mime)) throw new AttachmentError("unsupported attachment type");
    const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
    if (!TYPES[mime].includes(ext)) throw new AttachmentError("attachment name does not match its type: " + name);
    if (typeof data !== "string" || !data.length) throw new AttachmentError("empty or invalid attachment: " + name);
    if (data.length > Math.ceil(MAX_FILE_BYTES / 3) * 4) throw new AttachmentError("attachment too large (max 4 MB): " + name);
    if (data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new AttachmentError("invalid base64 attachment: " + name);
    let decoded: string;
    try { decoded = atob(data); } catch { throw new AttachmentError("invalid base64 attachment: " + name); }
    const size = decoded.length;
    if (size > MAX_FILE_BYTES) throw new AttachmentError("attachment too large (max 4 MB): " + name);
    total += size;
    if (total > MAX_TOTAL_BYTES) throw new AttachmentError("attachments too large (max 10 MB total)");
    const bytes = new Uint8Array(size);
    for (let i = 0; i < size; i++) bytes[i] = decoded.charCodeAt(i);

    let valid = true;
    if (mime === "image/png") valid = startsWith(bytes, [137, 80, 78, 71, 13, 10, 26, 10]);
    else if (mime === "image/jpeg") valid = startsWith(bytes, [255, 216, 255]);
    else if (mime === "image/webp") valid = startsWith(bytes, [82, 73, 70, 70]) && startsWith(bytes, [87, 69, 66, 80], 8);
    else if (mime === "application/pdf") valid = startsWith(bytes, [37, 80, 68, 70, 45]);
    if (!valid) throw new AttachmentError("attachment content does not match its type: " + name);

    if (mime.startsWith("image/") || mime === "application/pdf") {
      parts.push({ text: "Attached file: " + JSON.stringify(name) });
      parts.push({ inline_data: { mime_type: mime, data } });
    } else {
      let text: string;
      try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
      catch { throw new AttachmentError("text attachment must be UTF-8: " + name); }
      if (text.includes("\u0000")) throw new AttachmentError("invalid text attachment: " + name);
      parts.push({ text: "Attached file " + JSON.stringify(name) + ":\n" + text });
    }
  }
  return parts;
}

async function readBody(req: Request): Promise<{ text: string; tooLarge: boolean }> {
  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > MAX_BODY_BYTES) return { text: "", tooLarge: true };
  if (!req.body) return { text: "", tooLarge: false };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return { text: "", tooLarge: true };
      }
      chunks.push(value);
    }
  }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.byteLength; }
  return { text: new TextDecoder().decode(all), tooLarge: false };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const sb = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const admin = await verifyAdminToken(sb, req);
  if (!admin) return json({ error: "admin only" }, 403);

  let body: any = {};
  try {
    const raw = await readBody(req);
    if (raw.tooLarge) return json({ error: "request too large" }, 413);
    body = JSON.parse(raw.text);
  } catch { return json({ error: "invalid JSON body" }, 400); }
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (message.length > 4000) return json({ error: "message too long (max 4000 characters)" }, 400);
  let attached: ChatPart[];
  try { attached = attachmentParts(body?.attachments); }
  catch (e) {
    if (e instanceof AttachmentError) return json({ error: e.message }, 400);
    throw e;
  }
  if (!message && !attached.length) return json({ error: "missing message" }, 400);

  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) return json({ error: "GEMINI_API_KEY is not set" }, 500);
  const model = Deno.env.get("GEMINI_MODEL") || "gemini-3.5-flash-lite";

  let globalRules = DEFAULT_GLOBAL_RULES;
  const { data: setting } = await sb.from("engine_settings").select("value").eq("key", "global_rules").maybeSingle();
  if (setting && typeof setting.value === "string" && setting.value.trim()) globalRules = setting.value;

  const systemPrompt = "You are the ViralTray content engine assistant. Explain how daily drafts are generated and answer the admin's question. Use these engine rules:\n" + globalRules;

  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: message || "Please review the attached file(s)." }, ...attached] }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 2048 },
      }),
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) return json({ error: "Gemini " + res.status + ": " + (await res.text()).slice(0, 300) }, 502);
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts ?? [];
    const answer = parts.filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? "").join("").trim();
    return json({ answer });
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 502);
  }
});
