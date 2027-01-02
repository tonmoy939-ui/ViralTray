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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const sb = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const admin = await verifyAdminToken(sb, req);
  if (!admin) return json({ error: "admin only" }, 403);

  let body: any = {};
  try { body = await req.json(); } catch { return json({ error: "invalid JSON body" }, 400); }
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message) return json({ error: "missing message" }, 400);
  if (message.length > 4000) return json({ error: "message too long (max 4000 characters)" }, 400);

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
        contents: [{ role: "user", parts: [{ text: message }] }],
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
