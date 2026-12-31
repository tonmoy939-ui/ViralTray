// ViralTray daily content engine: generate-trays
// Modes:
//   cron: POST with header x-cron-secret matching Vault secret 'viraltray_cron_secret' (or CRON_SECRET env, if set). Generates trays for users whose
//         local time has passed profiles.drop_time and who have no engine tray for their local today.
//   self: POST with the signed-in user's JWT (Authorization: Bearer <token>) and body {"mode":"self"}.
//         Generates that user's tray now if there is no engine tray for their local today.
// Deploy with verify_jwt = false; auth is checked here.
// Secrets: GEMINI_API_KEY (required), GEMINI_MODEL (optional, default gemini-3.5-flash-lite), CRON_SECRET (optional fallback; primary cron secret is in Vault).
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.

import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";

const MAX_USERS_PER_RUN = 20;
const DEFAULT_TZ = "Asia/Dhaka";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

function safeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function validTz(tz: string | null | undefined) {
  if (!tz) return DEFAULT_TZ;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return tz; } catch { return DEFAULT_TZ; }
}

// Local date YYYY-MM-DD, HH:MM and a short label like "Dec 31" in a timezone.
function localParts(tz: string, d = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const label = new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric" }).format(d);
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}`, label };
}

type Profile = {
  id: string;
  x_handle: string | null;
  niche: string | null;
  favorite_creators: string[] | null;
  voice_tone: string | null;
  plan: string | null;
  drop_time: string | null;
  timezone: string | null;
  trial_ends_at: string | null;
  onboarding_completed: boolean | null;
};

type Target = {
  userId: string;
  creatorProfileId: string | null;
  handle: string;
  niche: string;
  creators: string[];
  voice: string;
  date: string;
  label: string;
};

async function hasEngineTray(sb: SupabaseClient, t: Target) {
  let q = sb.from("drafts").select("id", { count: "exact", head: true })
    .eq("user_id", t.userId).eq("day_date", t.date).eq("metadata->>source", "engine");
  q = t.creatorProfileId ? q.eq("creator_profile_id", t.creatorProfileId) : q.is("creator_profile_id", null);
  const { count, error } = await q;
  if (error) throw new Error("check existing: " + error.message);
  return (count ?? 0) > 0;
}

async function targetsForUser(sb: SupabaseClient, p: Profile): Promise<Target[]> {
  const tz = validTz(p.timezone);
  const lp = localParts(tz);
  const list: Target[] = [{
    userId: p.id,
    creatorProfileId: null,
    handle: p.x_handle || "",
    niche: p.niche || "",
    creators: Array.isArray(p.favorite_creators) ? p.favorite_creators : [],
    voice: p.voice_tone || "sharp-casual",
    date: lp.date,
    label: lp.label,
  }];
  if (p.plan === "creator_pro") {
    const { data, error } = await sb.from("creator_profiles")
      .select("id, handle, niches, favorite_creators").eq("user_id", p.id).order("created_at", { ascending: true });
    if (error) throw new Error("creator_profiles: " + error.message);
    for (const cp of data ?? []) {
      list.push({
        userId: p.id,
        creatorProfileId: cp.id,
        handle: cp.handle || "",
        niche: Array.isArray(cp.niches) ? cp.niches.join(", ") : "",
        creators: Array.isArray(cp.favorite_creators) ? cp.favorite_creators : [],
        voice: p.voice_tone || "sharp-casual",
        date: lp.date,
        label: lp.label,
      });
    }
  }
  return list;
}

function buildPrompt(t: Target) {
  const handle = t.handle ? (t.handle.startsWith("@") ? t.handle : "@" + t.handle) : "(no handle yet)";
  const creators = t.creators.length ? t.creators.join(", ") : "(none chosen)";
  return `You are the ghostwriter for an X (Twitter) creator. Write today's content tray.

Creator: ${handle}
Niche(s): ${t.niche || "general tech, design and AI"}
Voice / tone: ${t.voice}
Favourite creators they learn from: ${creators}
Date: ${t.label}

Rules:
- Sound like a sharp human creator, not a marketing bot. No hashtags spam, no emojis overload, no "In today's fast-paced world".
- Specific, useful, opinionated. Short lines, line breaks like real X posts. Most posts under 280 characters unless it is a list or thread opener.
- Mix formats: original post, contrarian take, saveable list, short opinion, build in public, open question, before / after, relatable truth.
- Never invent fake statistics presented as facts about real people.

Return ONLY valid JSON (no markdown fences) with this exact shape:
{
  "posts": [ // exactly 10
    {
      "format": "Original Post",
      "variants": [ // exactly 4, different angles of the same idea
        { "text": "...", "angle": "short angle name", "score": 9.1 }
      ]
    }
  ],
  "ui_ideas": [ // exactly 10
    { "title": "...", "description": "one or two sentences", "category": "e.g. Dashboard, Landing page, Mobile app", "prompt": "a detailed prompt to design this UI (layout, colors, components)", "captions": ["caption 1", "caption 2", "caption 3"] }
  ],
  "replies": [ // exactly 15
    { "creator": "name of a favourite creator or a typical creator in the niche", "handle": "@handle", "typical_post": "a typical post this creator would write", "sharp": "a sharp, valuable reply", "question": "a curious question reply" }
  ]
}
Scores are out of 10 (one decimal). Replies are reply angles for typical posts, since live posts are not available.`;
}

async function callGemini(prompt: string) {
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  const model = Deno.env.get("GEMINI_MODEL") || "gemini-3.5-flash-lite";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.9, responseMimeType: "application/json" },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
  const clean = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  return JSON.parse(clean);
}

const str = (v: unknown, fallback = "") => (typeof v === "string" && v.trim() ? v.trim() : fallback);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

function slideHtml(title: string, desc: string, category: string) {
  return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#09090B;font-family:Inter,system-ui,sans-serif;padding:32px;box-sizing:border-box"><div style="width:100%;max-width:520px;background:#141416;border:1px solid #27272A;border-radius:16px;padding:28px"><div style="font:600 11px ui-monospace,monospace;color:#F59E0B;text-transform:uppercase;letter-spacing:.08em">${esc(category)}</div><div style="margin-top:10px;font-size:24px;font-weight:700;color:#FAFAFA;line-height:1.25">${esc(title)}</div><div style="margin-top:10px;font-size:15px;color:#A1A1AA;line-height:1.5">${esc(desc)}</div></div></div>`;
}

function scoreText(v: unknown) {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  if (!isFinite(n)) return "";
  return `${Math.max(0, Math.min(10, n)).toFixed(1)}/10`;
}

function buildRows(t: Target, out: any) {
  const rows: Record<string, unknown>[] = [];
  const tag = t.date.replace(/-/g, "");
  const cp = t.creatorProfileId ? t.creatorProfileId.slice(0, 8) + "-" : "";
  const base = { user_id: t.userId, creator_profile_id: t.creatorProfileId, day_date: t.date, status: "ready", starred: false };

  const posts = Array.isArray(out?.posts) ? out.posts.slice(0, 10) : [];
  posts.forEach((p: any, i: number) => {
    const id = `eng-${tag}-${cp}post-${String(i + 1).padStart(2, "0")}`;
    const slot = `SLOT ${String(i + 1).padStart(2, "0")}`;
    const format = str(p?.format, "Original Post");
    const vs: any[] = Array.isArray(p?.variants) ? p.variants : [];
    const variants: Record<string, { text: string; angle: string; score: string }> = {};
    ["V1", "V2", "V3", "V4"].forEach((k, j) => {
      const v = vs[j] ?? vs[0] ?? {};
      variants[k] = { text: str(v?.text, str(p?.text, "")), angle: str(v?.angle, `Variant ${j + 1}`), score: scoreText(v?.score) };
    });
    if (!variants.V1.text) return;
    const item = { id, slot, format, dateTag: t.label, variants, quoteSource: null };
    rows.push({
      ...base, tab: "post_drafts", title: `${t.date} · ${slot} · ${format}`, body: variants.V1.text, captions: [],
      source_author: null, category: format,
      metadata: { local_id: id, order: i, kind: "post", item, selected_variant: "V1", edited: {}, source: "engine" },
    });
  });

  const uis = Array.isArray(out?.ui_ideas) ? out.ui_ideas.slice(0, 10) : [];
  uis.forEach((u: any, i: number) => {
    const id = `eng-${tag}-${cp}ui-${String(i + 1).padStart(2, "0")}`;
    const title = str(u?.title, `UI idea ${i + 1}`);
    const desc = str(u?.description, title);
    const category = str(u?.category, "UI");
    const captions = Array.isArray(u?.captions) && u.captions.length ? u.captions.map((c: unknown) => str(c)).filter(Boolean) : [desc];
    const prompt = str(u?.prompt, desc);
    const slotLabel = `Slot ${String(i + 1).padStart(2, "0")}`;
    const item = {
      id, title, prompt, dateTag: t.label, captions, slotLabel,
      slides: [{ id: `${id}-s1`, label: "Slide 1", subtitle: title, html: slideHtml(title, desc, category) }],
    };
    rows.push({
      ...base, tab: "ui_ideas", title, body: desc, captions, comment_prompt: prompt, category: slotLabel,
      metadata: { local_id: id, order: i, kind: "ui", item, source: "engine" },
    });
  });

  const replies = Array.isArray(out?.replies) ? out.replies.slice(0, 15) : [];
  replies.forEach((r: any, i: number) => {
    const id = `eng-${tag}-${cp}rep-${String(i + 1).padStart(2, "0")}`;
    let handle = str(r?.handle, "");
    if (handle && !handle.startsWith("@")) handle = "@" + handle;
    const name = str(r?.creator, handle || "Creator");
    const sharp = str(r?.sharp, "");
    const question = str(r?.question, "");
    if (!sharp && !question) return;
    const item = {
      id, name, time: "Reply angle", drafts: { sharp: sharp || question, question: question || sharp },
      handle: handle || "@creator", metrics: "Reply angle", postText: str(r?.typical_post, ""),
    };
    rows.push({
      ...base, tab: "reply_drafts", title: `${name} · ${item.handle}`, body: item.drafts.sharp, captions: [],
      comment_prompt: item.drafts.question, source_author: item.handle, category: "reply",
      metadata: { local_id: id, order: i, kind: "reply", item, source: "engine", reply_type: "angle" },
    });
  });

  return rows;
}

async function generateFor(sb: SupabaseClient, t: Target) {
  if (await hasEngineTray(sb, t)) return { status: "skipped", reason: "already generated today" };
  const out = await callGemini(buildPrompt(t));
  const rows = buildRows(t, out);
  const posts = rows.filter((r) => r.tab === "post_drafts").length;
  if (posts === 0) throw new Error("model returned no usable posts");
  // Re-check right before insert to reduce double generation from overlapping runs.
  if (await hasEngineTray(sb, t)) return { status: "skipped", reason: "already generated today" };
  const { error } = await sb.from("drafts").insert(rows);
  if (error) throw new Error("insert: " + error.message);
  return { status: "generated", rows: rows.length };
}

const PROFILE_COLS = "id, x_handle, niche, favorite_creators, voice_tone, plan, drop_time, timezone, trial_ends_at, onboarding_completed";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const sb = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  let body: any = {};
  try { body = await req.json(); } catch { body = {}; }

  // ---- self mode ----
  if (body?.mode === "self") {
    const auth = req.headers.get("Authorization") || "";
    const token = auth.replace(/^Bearer\s+/i, "").trim();
    if (!token) return json({ error: "not signed in" }, 401);
    const { data: userData, error: userErr } = await sb.auth.getUser(token);
    const user = userData?.user;
    if (userErr || !user) return json({ error: "not signed in" }, 401);
    const { data: p, error } = await sb.from("profiles").select(PROFILE_COLS).eq("id", user.id).maybeSingle();
    if (error) return json({ error: error.message }, 500);
    if (!p) return json({ status: "skipped", reason: "no profile yet" });
    const results = [];
    for (const t of await targetsForUser(sb, p as Profile)) {
      try { results.push({ creator_profile_id: t.creatorProfileId, ...(await generateFor(sb, t)) }); }
      catch (e) { results.push({ creator_profile_id: t.creatorProfileId, status: "error", error: String((e as Error).message ?? e) }); }
    }
    return json({ mode: "self", results });
  }

  // ---- cron mode ----
  const provided = req.headers.get("x-cron-secret") || "";
  if (!provided) return json({ error: "unauthorized" }, 401);
  let authorized = safeEqual(provided, Deno.env.get("CRON_SECRET") || "");
  if (!authorized) {
    const { data: valid, error: verifyError } = await sb.rpc("verify_viraltray_cron_secret", { candidate: provided });
    if (verifyError) {
      console.error("cron secret verification failed:", verifyError.message);
      return json({ error: "could not verify cron secret" }, 500);
    }
    authorized = valid === true;
  }
  if (!authorized) return json({ error: "unauthorized" }, 401);

  const { data: profiles, error } = await sb.from("profiles").select(PROFILE_COLS).eq("onboarding_completed", true).limit(1000);
  if (error) return json({ error: error.message }, 500);

  const summary: any[] = [];
  let usersDone = 0;
  for (const p of (profiles ?? []) as Profile[]) {
    if (usersDone >= MAX_USERS_PER_RUN) break;
    const tz = validTz(p.timezone);
    const lp = localParts(tz);
    const drop = /^\d{2}:\d{2}$/.test(p.drop_time || "") ? (p.drop_time as string) : "06:00";
    if (lp.time < drop) continue;
    let targets: Target[] = [];
    try { targets = await targetsForUser(sb, p); } catch (e) { summary.push({ user: p.id, status: "error", error: String(e) }); continue; }
    let worked = false;
    for (const t of targets) {
      try {
        if (await hasEngineTray(sb, t)) continue;
        worked = true;
        summary.push({ user: p.id, creator_profile_id: t.creatorProfileId, ...(await generateFor(sb, t)) });
      } catch (e) {
        worked = true;
        summary.push({ user: p.id, creator_profile_id: t.creatorProfileId, status: "error", error: String((e as Error).message ?? e) });
      }
    }
    if (worked) usersDone++;
  }
  return json({ mode: "cron", users_processed: usersDone, results: summary });
});
