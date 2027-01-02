// ViralTray daily content engine: generate-trays
// Modes:
//   cron: POST with x-cron-secret (Vault 'viraltray_cron_secret' or CRON_SECRET env) OR admin JWT.
//   self: POST with user JWT and {"mode":"self"}.
//         Admin-only extras: {"force":true}, {"target_user_id":"<uuid>"},
//         or {"preview":true, "override_key":"posts_instructions", "override_value":"..."}.
//   seed_image: cron-secret-only helper to upload an image to private 'engine-knowledge' bucket.
// Deploy with verify_jwt = false; auth is checked here.

import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";
import { nicheSourcePrompt, splitNiches } from "./niches.ts";

const MAX_USERS_PER_RUN = 20;
const DEFAULT_TZ = "Asia/Dhaka";
const MAX_KNOWLEDGE_CHARS = 12000;
const MAX_UI_IMAGES = 3;

const DEFAULT_SETTINGS: Record<string, string> = {
  global_rules: [
    "- Sound like a sharp human creator, not a marketing bot. No hashtags spam, no emojis overload, no 'In today\'s fast-paced world'.",
    "- Specific, useful, opinionated. Short lines, line breaks like real X posts. Most posts under 280 characters unless it is a list or thread opener.",
    "- Never invent fake statistics presented as facts about real people.",
    "- Research beyond social media: draw from design/tech blogs, books, current news, code snippets, and social posts.",
    "- Every slot must declare source_url, source_handle, source_platform, source_type (social_post|blog|book_excerpt|code_snippet|news|design_showcase|none), rating (1-10), and short credit captions.",
    "- NEVER fabricate or guess URLs. Only include a real verifiable https:// source_url if provided in context; otherwise set source_url to 'none' and source_type to 'none'.",
  ].join("\n"),
  posts_instructions: "Create exactly 10 posts. Each post needs a format and exactly 4 variants: different angles of the same idea. Each variant has text, a short angle name, a viral_score (integer from 1 to 10), and a one-line why (max 90 chars explaining why this draft fits the creator and why it can perform well). Vary formats: original post, contrarian take, saveable list, short opinion, build in public, open question, before / after, relatable truth.",
  ui_ideas_instructions: "Create exactly 10 UI ideas. Each needs a title, a one-or-two-sentence description, a category (e.g. Dashboard, Landing page, Mobile app), a detailed design prompt (layout, colors, components), and 3 short captions.",
  replies_instructions: "Create exactly 15 reply angles for typical posts from the favourite creators, or typical creators in the niche. Live posts are not available, so use realistic typical topics and do not claim these are real posts. Each needs creator (name), handle (@handle), typical_post, a sharp valuable reply, and a curious question reply.",
};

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

function localParts(tz: string, d = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const label = new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric" }).format(d);
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}`, label };
}

function hashBucket(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 100;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeJwtPayload(token: string): Record<string, unknown> {
  try {
    const part = token.split(".")[1] || "";
    const norm = part.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(norm));
  } catch { return {}; }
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
  onboarding_completed: boolean | null;
  suspended: boolean | null;
  is_admin: boolean | null;
};

type Target = {
  userId: string;
  creatorProfileId: string | null;
  handle: string;
  niche: string;
  nichesList: string[];
  creators: string[];
  voice: string;
  date: string;
  label: string;
  counts: TrayCounts;
};

type PartKey = "posts" | "ui_ideas" | "replies";
type InlineImage = { mimeType: string; data: string };

const S = { type: "string" };
const obj = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties) });
const arr = (items: unknown, minItems: number, maxItems = minItems) => ({ type: "array", items, minItems, maxItems });

const PARTS: { key: PartKey; tab: string; settingKey: string; schema: unknown }[] = [
  {
    key: "posts", tab: "post_drafts", settingKey: "posts_instructions",
    schema: obj({ posts: arr(obj({ format: S, why: S, source_url: S, source_handle: S, source_platform: S, source_type: S, rating: S, captions: arr(S, 2), variants: arr(obj({ text: S, angle: S, why: S, viral_score: { type: "integer", minimum: 1, maximum: 10 } }), 4) }), 10) }),
  },
  {
    key: "ui_ideas", tab: "ui_ideas", settingKey: "ui_ideas_instructions",
    schema: obj({ ui_ideas: arr(obj({ title: S, description: S, category: S, prompt: S, source_url: S, source_handle: S, source_platform: S, source_type: S, rating: S, before_after_caption: S, captions: arr(S, 3) }), 10) }),
  },
  {
    key: "replies", tab: "reply_drafts", settingKey: "replies_instructions",
    schema: obj({ replies: arr(obj({ creator: S, handle: S, typical_post: S, sharp: S, question: S }), 15) }),
  },
];

type TrayCounts = Record<PartKey, number>;

function trayCounts(p: Pick<Profile, "plan" | "is_admin"> | null | undefined): TrayCounts {
  if (p && (p.is_admin === true || p.plan === "creator_pro" || p.plan === "pro")) {
    return { posts: 15, ui_ideas: 15, replies: 15 };
  }
  return { posts: 10, ui_ideas: 5, replies: 8 };
}

function countsFor(t: Target): TrayCounts {
  return t.counts ?? trayCounts(null);
}

function schemaFor(part: (typeof PARTS)[number], count: number): unknown {
  const schema = structuredClone(part.schema) as { properties: Record<string, { minItems: number; maxItems: number }> };
  schema.properties[part.key].minItems = count;
  schema.properties[part.key].maxItems = count;
  return schema;
}

const VIRAL_SCORE_RUBRIC = [
  "Viral scoring rules (these override any earlier scoring instructions above): after writing all posts, score every variant of every post with viral_score, an integer from 1 to 10.",
  "Judge each variant on five criteria: (1) hook strength: does the opening line stop the scroll; (2) specificity: concrete details, examples or a distinct insight instead of generic advice; (3) niche fit: relevance to this creator's niche, audience and voice; (4) discussion potential: likelihood that people reply, save or share; (5) format fit: concise, readable and well suited to the chosen format.",
  "Rate each criterion as weak, average or strong, then combine them into one score. 1-4 (Low): generic, dull, off-niche or hard to read. 5-7 (Medium): useful and clear, but ordinary or uneven. 8-10 (High): a truly standout draft that is strong on nearly all criteria.",
  "Be a critical, calibrated editor. Most drafts, including good everyday ones, must land between 4 and 7. Give 8 or higher only to truly standout drafts, at most about one in ten across the whole batch, and none if none deserve it. Reserve 10 for exceptional drafts. Use 1-3 for the weakest drafts.",
  "Compare all variants within the same batch against each other: rank them and give stronger drafts higher scores than weaker ones. Do not give all drafts the same score; use a spread of different values.",
].join("\n");

function instructionsFor(part: (typeof PARTS)[number], instructions: string, count: number): string {
  const labels: Record<PartKey, string> = { posts: "posts", ui_ideas: "UI ideas", replies: "reply angles" };
  const adjusted = instructions.replace(
    /\b(?:Create|Generate|Write|Return)\s+(?:exactly\s+)?\d+\s+(posts|UI ideas|reply angles|replies)\b/gi,
    (match: string) => {
      const m = match.match(/^(Create|Generate|Write|Return)\s+(?:exactly\s+)?\d+\s+(.+)$/i)!;
      const noun = m[2].toLowerCase();
      const key: PartKey = noun === "posts" ? "posts" : noun === "ui ideas" ? "ui_ideas" : "replies";
      return key === part.key ? m[1] + " exactly " + count + " " + m[2] : match;
    },
  );
  return adjusted + "\nRequired count for this tray: create exactly " + count + " " + labels[part.key] +
    ". This count overrides any different count for these items above." +
    (part.key === "posts" ? "\n\n" + VIRAL_SCORE_RUBRIC : "");
}

async function hasEngineTray(sb: SupabaseClient, t: Target, tab?: string): Promise<boolean> {
  let q = sb.from("drafts").select("id", { count: "exact", head: true })
    .eq("user_id", t.userId).eq("day_date", t.date).eq("metadata->>source", "engine");
  q = t.creatorProfileId ? q.eq("creator_profile_id", t.creatorProfileId) : q.is("creator_profile_id", null);
  if (tab) {
    q = q.eq("tab", tab);
    const { count, error } = await q;
    if (error) throw new Error("check existing: " + error.message);
    return (count ?? 0) > 0;
  }
  const found = await Promise.all(["post_drafts", "ui_ideas", "reply_drafts"].map((name) => hasEngineTray(sb, t, name)));
  return found.every(Boolean);
}

async function targetsForUser(sb: SupabaseClient, p: Profile): Promise<Target[]> {
  const tz = validTz(p.timezone);
  const lp = localParts(tz);
  const mainNiches = splitNiches(p.niche);
  const list: Target[] = [{
    userId: p.id,
    creatorProfileId: null,
    handle: p.x_handle || "",
    niche: p.niche || "",
    nichesList: mainNiches,
    creators: Array.isArray(p.favorite_creators) ? p.favorite_creators : [],
    voice: p.voice_tone || "sharp-casual",
    date: lp.date,
    label: lp.label,
    counts: trayCounts(p),
  }];
  if (p.plan === "creator_pro" || p.plan === "pro") {
    const { data, error } = await sb.from("creator_profiles")
      .select("id, handle, niches, favorite_creators").eq("user_id", p.id).order("created_at", { ascending: true });
    if (error) throw new Error("creator_profiles: " + error.message);
    for (const cp of data ?? []) {
      const cpNiches = Array.isArray(cp.niches) ? cp.niches.map((s: string) => s.trim()).filter(Boolean) : [];
      list.push({
        userId: p.id,
        creatorProfileId: cp.id,
        handle: cp.handle || "",
        niche: cpNiches.join(", "),
        nichesList: cpNiches,
        creators: Array.isArray(cp.favorite_creators) ? cp.favorite_creators : [],
        voice: p.voice_tone || "sharp-casual",
        date: lp.date,
        label: lp.label,
        counts: trayCounts(p),
      });
    }
  }
  return list;
}

function parseModelJson(text: string): any {
  let s = text.replace(/^\uFEFF/, "").trim();
  try { return JSON.parse(s); } catch { /* tolerant cleanup below */ }
  s = s.replace(/```(?:json)?/gi, "").trim();
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start >= 0 && end > start) s = s.slice(start, end + 1);

  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') {
      out += c;
      for (i++; i < s.length; i++) {
        const d = s[i];
        if (d === "\\") {
          out += d;
          if (i + 1 < s.length) out += s[++i];
        } else if (d === '"') {
          out += d;
          break;
        } else if (d === "\n") out += "\\n";
        else if (d === "\r") out += "\\r";
        else if (d === "\t") out += "\\t";
        else out += d;
      }
      continue;
    }
    if (c === ",") {
      let j = i + 1;
      while (j < s.length && /\s/.test(s[j])) j++;
      if (s[j] === "}" || s[j] === "]") continue;
    }
    out += c;
  }
  return JSON.parse(out);
}

type GeminiResult = { parsed: any; inputTokens: number; outputTokens: number; model: string };

async function callGemini(prompt: string, schema: unknown | null, images: InlineImage[] = []): Promise<GeminiResult> {
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  const model = Deno.env.get("GEMINI_MODEL") || "gemini-3.5-flash-lite";
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent";
  const parts: any[] = [{ text: prompt }];
  for (const img of images) {
    parts.push({ inline_data: { mime_type: img.mimeType, data: img.data } });
  }
  const generationConfig: Record<string, unknown> = { temperature: 0.9, maxOutputTokens: 32768 };
  if (schema) {
    generationConfig.responseMimeType = "application/json";
    generationConfig.responseJsonSchema = schema;
  }
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig }),
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) throw new Error("Gemini " + res.status + ": " + (await res.text()).slice(0, 300));
  const data = await res.json();
  const candidate = data?.candidates?.[0];
  const text = (candidate?.content?.parts ?? [])
    .filter((p: { thought?: boolean }) => !p.thought)
    .map((p: { text?: string }) => p.text ?? "").join("");
  const usage = data?.usageMetadata || {};
  const inputTokens = Number(usage.promptTokenCount || 0);
  const outputTokens = Number(usage.candidatesTokenCount || 0);
  if (!schema) return { parsed: text.trim(), inputTokens, outputTokens, model };
  try {
    return { parsed: parseModelJson(text), inputTokens, outputTokens, model };
  } catch (e) {
    throw new Error("Invalid Gemini JSON (finish reason: " + (candidate?.finishReason ?? "none") + "): " + String((e as Error).message ?? e));
  }
}

async function loadEngineContext(sb: SupabaseClient) {
  const [settingsRes, flagsRes, qualityRes, expRes] = await Promise.all([
    sb.from("engine_settings").select("key, value"),
    sb.from("feature_flags").select("key, enabled, rollout_percent, allowed_user_ids"),
    sb.from("draft_quality_flags").select("rating, tab, reason, text_snapshot").order("created_at", { ascending: false }).limit(20),
    sb.from("experiments").select("id, name, setting_key, version_a, version_b, split_percent, active").eq("active", true).limit(1),
  ]);
  const settings: Record<string, string> = { ...DEFAULT_SETTINGS };
  for (const row of settingsRes.data ?? []) {
    if (row.key && typeof row.value === "string" && row.value.trim()) settings[row.key] = row.value;
  }
  const flags: Record<string, { enabled: boolean; rollout: number; allowed: string[] }> = {};
  for (const f of flagsRes.data ?? []) {
    flags[f.key] = { enabled: !!f.enabled, rollout: Number(f.rollout_percent ?? 100), allowed: Array.isArray(f.allowed_user_ids) ? f.allowed_user_ids : [] };
  }
  const quality = qualityRes.data ?? [];
  const badFlags = quality.filter((q: any) => q.rating === "bad").slice(0, 5);
  const goodFlags = quality.filter((q: any) => q.rating === "good").slice(0, 5);
  const activeExp = (expRes.data ?? [])[0] || null;
  return { settings, flags, badFlags, goodFlags, activeExp };
}

function flagOnForUser(flags: Record<string, { enabled: boolean; rollout: number; allowed: string[] }>, key: string, userId: string): boolean {
  const f = flags[key];
  if (!f || !f.enabled) return false;
  if (f.allowed.includes(userId)) return true;
  return hashBucket(key + ":" + userId) < f.rollout;
}

async function loadKnowledgeForTarget(sb: SupabaseClient, niches: string[]) {
  const { data } = await sb.from("engine_knowledge")
    .select("id, title, kind, niches, content, image_path")
    .eq("enabled", true)
    .order("created_at", { ascending: true });
  const lower = new Set(niches.map((n) => n.toLowerCase()));
  const matches = (data ?? []).filter((row: any) => {
    const rn: string[] = Array.isArray(row.niches) ? row.niches : [];
    if (!rn.length) return true;
    if (!lower.size) return true;
    return rn.some((x) => lower.has(x.toLowerCase()));
  });
  let textBlock = "";
  let textCount = 0;
  for (const row of matches.filter((r: any) => r.kind === "text" && r.content)) {
    const entry = `### ${row.title}\n${String(row.content).trim()}\n\n`;
    if (textBlock.length + entry.length > MAX_KNOWLEDGE_CHARS) {
      const remaining = MAX_KNOWLEDGE_CHARS - textBlock.length;
      if (remaining > 200) { textBlock += entry.slice(0, remaining) + "\n"; textCount++; }
      break;
    }
    textBlock += entry;
    textCount++;
  }
  const uiImages: InlineImage[] = [];
  for (const row of matches.filter((r: any) => r.kind === "image" && r.image_path).slice(0, MAX_UI_IMAGES)) {
    try {
      const dl = await sb.storage.from("engine-knowledge").download(row.image_path);
      if (dl.error || !dl.data) continue;
      const buf = new Uint8Array(await dl.data.arrayBuffer());
      if (buf.byteLength > 2 * 1024 * 1024) continue;
      const ext = String(row.image_path).split(".").pop()?.toLowerCase() || "webp";
      const mimeType = ext === "png" ? "image/png" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : "image/webp";
      uiImages.push({ mimeType, data: bytesToBase64(buf) });
    } catch { /* ignore broken image */ }
  }
  return { textBlock: textBlock.trim(), textCount, uiImages };
}

async function loadAndRefreshTaste(sb: SupabaseClient, userId: string, learnEnabled: boolean) {
  const { data: tasteRow } = await sb.from("user_taste").select("summary, user_notes, updated_at").eq("user_id", userId).maybeSingle();
  let summary = tasteRow?.summary || "";
  const userNotes = tasteRow?.user_notes || "";
  const since = tasteRow?.updated_at || "1970-01-01T00:00:00Z";

  const SIGNAL_WEIGHTS: Record<string, number> = {
    posted: 5,
    edited: 5,
    saved_for_later: 4,
    like: 4,
    reordered_later: 3,
    copied: 3,
    viewed: 1,
    skipped: -1,
    removed_from_later: -2,
    dislike: -4,
    disliked: -4,
    liked: 3,
    opened_in_x: 3,
  };

  const [newFbRes, styleRes, newSigRes, sigStyleRes] = await Promise.all([
    sb.from("draft_feedback").select("action, tab, variant, text_snapshot, created_at").eq("user_id", userId).gt("created_at", since).order("created_at", { ascending: false }).limit(40),
    sb.from("draft_feedback").select("action, tab, text_snapshot").eq("user_id", userId).in("action", ["edited", "posted", "like", "liked"]).not("text_snapshot", "is", null).order("created_at", { ascending: false }).limit(5),
    sb.from("draft_signals").select("signal, tab, variant, text_snapshot, created_at").eq("user_id", userId).gt("created_at", since).order("created_at", { ascending: false }).limit(60),
    sb.from("draft_signals").select("signal, tab, text_snapshot").eq("user_id", userId).in("signal", ["posted", "edited", "saved_for_later", "like", "liked"]).not("text_snapshot", "is", null).order("created_at", { ascending: false }).limit(5),
  ]);

  let tasteUpdated = false;
  let tasteTokens = { in: 0, out: 0 };
  const combinedSignals = [
    ...(newFbRes.data ?? []).map((f: any) => ({ signal: f.action, tab: f.tab, text_snapshot: f.text_snapshot, weight: SIGNAL_WEIGHTS[f.action] ?? 1 })),
    ...(newSigRes.data ?? []).map((s: any) => ({ signal: s.signal, tab: s.tab, text_snapshot: s.text_snapshot, weight: SIGNAL_WEIGHTS[s.signal] ?? 1 })),
  ].sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight)).slice(0, 50);

  if (learnEnabled && combinedSignals.length >= 5) {
    try {
      const fbLines = combinedSignals
        .map((f: any) => `[${String(f.signal).toUpperCase()} (w:${f.weight > 0 ? "+" : ""}${f.weight}) · ${f.tab}] ${String(f.text_snapshot || "").slice(0, 260)}`)
        .join("\n");
      const tastePrompt = [
        "Summarize this X creator's content taste and preferences in 5–8 crisp bullet points (max 900 chars total).",
        "Weight signals by their weight score: POSTED (+5) and EDITED (+5) strongest, then SAVED_FOR_LATER (+4) and LIKE (+4), then COPIED (+3) and REORDERED_LATER (+3), VIEWED (+1) weak positive; avoid patterns with DISLIKE (-4), REMOVED_FROM_LATER (-2), and SKIPPED (-1).",
        summary ? "Previous summary:\n" + summary : "",
        "Recent weighted signals:\n" + fbLines,
        "Return plain bullet points only.",
      ].filter(Boolean).join("\n\n");
      const res = await callGemini(tastePrompt, null);
      if (typeof res.parsed === "string" && res.parsed.trim()) {
        summary = res.parsed.trim().slice(0, 1500);
        tasteTokens = { in: res.inputTokens, out: res.outputTokens };
        await sb.from("user_taste").upsert({ user_id: userId, summary, user_notes: userNotes, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
        tasteUpdated = true;
      }
    } catch (e) {
      console.error("taste update failed:", String((e as Error).message ?? e));
    }
  }

  const styleExamples = [
    ...(styleRes.data ?? []).map((r: any) => `[${r.action} · ${r.tab}] ${String(r.text_snapshot || "").trim().slice(0, 260)}`),
    ...(sigStyleRes.data ?? []).map((r: any) => `[${r.signal} · ${r.tab}] ${String(r.text_snapshot || "").trim().slice(0, 260)}`),
  ].filter(Boolean).slice(0, 8);

  return { summary, userNotes, styleExamples, tasteUpdated, tasteTokens };
}

function buildPrompt(
  t: Target,
  instructions: string,
  globalRules: string,
  taste: { summary: string; userNotes: string; styleExamples: string[] },
  knowledgeText: string,
  badFlags: any[],
  goodFlags: any[],
  hasImages: boolean,
) {
  const handle = t.handle ? (t.handle.startsWith("@") ? t.handle : "@" + t.handle) : "(no handle yet)";
  const creators = t.creators.length ? t.creators.join(", ") : "(none chosen)";
  const sections: string[] = [
    "You are the ghostwriter for an X (Twitter) creator. Write part of today's content tray.",
    `Creator: ${handle}\nNiche(s): ${t.niche || "a varied selection of topics"}\nVoice / tone: ${t.voice}\nFavourite creators they learn from: ${creators}\nDate: ${t.label}`,
    "Global rules:\n" + globalRules,
  ];
  sections.push(nicheSourcePrompt(t.nichesList, t.creators));
  if (taste.summary) sections.push("Learned creator taste:\n" + taste.summary);
  if (taste.userNotes) sections.push("Creator's own notes about their style:\n" + taste.userNotes);
  if (taste.styleExamples.length) sections.push("Recent drafts this creator liked, posted or edited (match this energy):\n" + taste.styleExamples.join("\n"));
  if (knowledgeText) sections.push("Reference research & patterns (apply where relevant):\n" + knowledgeText);
  if (goodFlags.length) sections.push("Editor-approved strong examples:\n" + goodFlags.map((g) => `- [${g.tab}] ${g.reason ? g.reason + ": " : ""}${String(g.text_snapshot || "").slice(0, 180)}`).join("\n"));
  if (badFlags.length) sections.push("Avoid these flagged mistakes:\n" + badFlags.map((b) => `- [${b.tab}] ${b.reason || "weak quality"} (e.g. "${String(b.text_snapshot || "").slice(0, 140)}")`).join("\n"));
  if (hasImages) sections.push("Attached reference images show the visual aesthetic and craft level expected for UI ideas. Use them as visual inspiration.");
  sections.push(instructions + "\nReturn only JSON matching the provided schema.");
  return sections.join("\n\n");
}

const str = (v: unknown, fallback = "") => (typeof v === "string" && v.trim() ? v.trim() : fallback);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

function slideHtml(title: string, desc: string, category: string) {
  return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#09090B;font-family:Inter,system-ui,sans-serif;padding:32px;box-sizing:border-box"><div style="width:100%;max-width:520px;background:#141416;border:1px solid #27272A;border-radius:16px;padding:28px"><div style="font:600 11px ui-monospace,monospace;color:#F59E0B;text-transform:uppercase;letter-spacing:.08em">${esc(category)}</div><div style="margin-top:10px;font-size:24px;font-weight:700;color:#FAFAFA;line-height:1.25">${esc(title)}</div><div style="margin-top:10px;font-size:15px;color:#A1A1AA;line-height:1.5">${esc(desc)}</div></div></div>`;
}

function scoreText(v: unknown) {
  const n = typeof v === "number" ? v
    : typeof v === "string" && /^\d+(?:\.\d+)?$/.test(v.trim()) ? Number(v.trim()) : NaN;
  if (!Number.isFinite(n) || n < 1 || n > 10) return "";
  return String(Math.round(n)) + "/10";
}


function cleanSourceUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.trim();
  if (!t || t.toLowerCase() === "none" || t.toLowerCase() === "null") return null;
  try {
    const u = new URL(t);
    const host = u.hostname.toLowerCase();
    if (u.protocol === "https:" && host && !/(^|\.)(example\.com|example\.org|example\.net|localhost|placeholder\.com)$/.test(host)) return u.href;
  } catch {}
  return null;
}

function slotOneInspirationMode(dateStr: string): "inspired" | "redesign" {
  // Deterministic daily alternation between "inspired" and "redesign" based on UTC day number
  const ms = Date.parse(dateStr + "T00:00:00Z");
  const dayNum = Number.isFinite(ms) ? Math.floor(ms / 86400000) : Math.floor(Date.now() / 86400000);
  return dayNum % 2 === 0 ? "inspired" : "redesign";
}

function buildRows(t: Target, out: any, expMeta: Record<string, string>) {
  const rows: Record<string, unknown>[] = [];
  const tag = t.date.replace(/-/g, "");
  const cp = t.creatorProfileId ? t.creatorProfileId.slice(0, 8) + "-" : "";
  const base = { user_id: t.userId, creator_profile_id: t.creatorProfileId, day_date: t.date, status: "ready", starred: false };

  const posts = Array.isArray(out?.posts) ? out.posts.slice(0, countsFor(t).posts) : [];
  posts.forEach((p: any, i: number) => {
    const id = `eng-${tag}-${cp}post-${String(i + 1).padStart(2, "0")}`;
    const slot = `SLOT ${String(i + 1).padStart(2, "0")}`;
    const format = str(p?.format, "Original Post");
    const vs: any[] = Array.isArray(p?.variants) ? p.variants : [];
    const postWhy = str(p?.why, "");
    const variants: Record<string, { text: string; angle: string; score: string; why?: string }> = {};
    ["V1", "V2", "V3", "V4"].forEach((k, j) => {
      const v = vs[j] ?? vs[0] ?? {};
      const vWhy = str(v?.why, postWhy);
      variants[k] = {
        text: str(v?.text, str(p?.text, "")),
        angle: str(v?.angle, `Variant ${j + 1}`),
        score: scoreText(v?.viral_score !== undefined ? v.viral_score : v?.score),
        ...(vWhy ? { why: vWhy } : {}),
      };
    });
    if (!variants.V1.text) return;
    const item = { id, slot, format, ...(postWhy ? { why: postWhy } : {}), dateTag: t.label, variants, quoteSource: null };
    const pUrl = cleanSourceUrl(p?.source_url);
    const pHandle = str(p?.source_handle, "");
    const pPlatform = str(p?.source_platform, pUrl ? "Web" : "");
    const pType = pUrl ? str(p?.source_type, "social_post") : "none";
    const pRating = scoreText(p?.rating) || variants.V1.score || "";
    const pCaptions = Array.isArray(p?.captions) ? p.captions.map((c: unknown) => str(c)).filter(Boolean) : [];
    rows.push({
      ...base, tab: "post_drafts", title: `${t.date} · ${slot} · ${format}`, body: variants.V1.text, captions: pCaptions,
      source_url: pUrl, source_author: pHandle || null, source_handle: pHandle || null, source_platform: pPlatform || null,
      source_type: pType, source_rating: pRating || null, category: format,
      metadata: { local_id: id, order: i, kind: "post", item, selected_variant: "V1", edited: {}, source: "engine", source_url: pUrl, source_handle: pHandle, source_platform: pPlatform, source_type: pType, rating: pRating, captions: pCaptions, ...expMeta },
    });
  });

  const uis = Array.isArray(out?.ui_ideas) ? out.ui_ideas.slice(0, countsFor(t).ui_ideas) : [];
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
    const uUrl = cleanSourceUrl(u?.source_url);
    const uHandle = str(u?.source_handle, "");
    const uPlatform = str(u?.source_platform, uUrl ? "Web" : "");
    const uType = uUrl ? str(u?.source_type, "design_showcase") : "none";
    const uRating = scoreText(u?.rating) || "";
    const uMode = i === 0 ? slotOneInspirationMode(t.date) : "inspired";
    const uBaCap = uMode === "redesign" ? str(u?.before_after_caption, "Before vs After redesign — cleaner hierarchy and sharper visual focus.") : "";
    rows.push({
      ...base, tab: "ui_ideas", title, body: desc, captions, comment_prompt: prompt, category: slotLabel,
      source_url: uUrl, source_author: uHandle || null, source_handle: uHandle || null, source_platform: uPlatform || null,
      source_type: uType, source_rating: uRating || null, before_after_caption: uBaCap || null, inspiration_mode: uMode,
      metadata: { local_id: id, order: i, kind: "ui", item, source: "engine", source_url: uUrl, source_handle: uHandle, source_platform: uPlatform, source_type: uType, rating: uRating, captions, before_after_caption: uBaCap, mode: uMode, ...expMeta },
    });
  });

  const replies = Array.isArray(out?.replies) ? out.replies.slice(0, countsFor(t).replies) : [];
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
      metadata: { local_id: id, order: i, kind: "reply", item, source: "engine", reply_type: "angle", ...expMeta },
    });
  });

  return rows;
}

async function generateFor(sb: SupabaseClient, t: Target, mode: string, ctx: Awaited<ReturnType<typeof loadEngineContext>>, force = false) {
  const started = Date.now();
  if (force) {
    let del = sb.from("drafts").delete().eq("user_id", t.userId).eq("day_date", t.date).eq("metadata->>source", "engine");
    del = t.creatorProfileId ? del.eq("creator_profile_id", t.creatorProfileId) : del.is("creator_profile_id", null);
    await del;
  }

  const learnEnabled = flagOnForUser(ctx.flags, "user_taste_learning", t.userId);
  const [knowledge, taste] = await Promise.all([
    loadKnowledgeForTarget(sb, t.nichesList),
    loadAndRefreshTaste(sb, t.userId, learnEnabled),
  ]);

  let expId: string | null = null;
  let expVariant: string | null = null;
  const effectiveSettings = { ...ctx.settings };
  if (ctx.activeExp && flagOnForUser(ctx.flags, "ab_experiments", t.userId)) {
    expId = ctx.activeExp.id;
    const bucket = hashBucket(ctx.activeExp.id + ":" + t.userId);
    expVariant = bucket < Number(ctx.activeExp.split_percent ?? 50) ? "B" : "A";
    effectiveSettings[ctx.activeExp.setting_key] = expVariant === "B" ? ctx.activeExp.version_b : ctx.activeExp.version_a;
  }
  const expMeta: Record<string, string> = expId && expVariant ? { experiment_id: expId, experiment_variant: expVariant } : {};

  let totalIn = taste.tasteTokens.in;
  let totalOut = taste.tasteTokens.out;
  let usedModel = Deno.env.get("GEMINI_MODEL") || "gemini-3.5-flash-lite";

  const results = await Promise.all(PARTS.map(async (part) => {
    try {
      if (!force && await hasEngineTray(sb, t, part.tab)) {
        return { tab: part.tab, status: "skipped", rows: 0 };
      }
      const imgs = part.key === "ui_ideas" ? knowledge.uiImages : [];
      const prompt = buildPrompt(
        t,
        instructionsFor(part, effectiveSettings[part.settingKey] || DEFAULT_SETTINGS[part.settingKey], countsFor(t)[part.key]),
        effectiveSettings.global_rules || DEFAULT_SETTINGS.global_rules,
        taste,
        knowledge.textBlock,
        ctx.badFlags,
        ctx.goodFlags,
        imgs.length > 0,
      );
      let rows: Record<string, unknown>[] = [];
      let lastError: unknown = null;
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const g = await callGemini(prompt, schemaFor(part, countsFor(t)[part.key]), imgs);
          totalIn += g.inputTokens;
          totalOut += g.outputTokens;
          usedModel = g.model;
          rows = buildRows(t, g.parsed, expMeta).filter((r) => r.tab === part.tab);
          if (!rows.length) throw new Error("model returned no usable " + part.key);
          lastError = null;
          break;
        } catch (e) {
          lastError = e;
          if (!(e instanceof Error) || !/Invalid Gemini JSON|no usable|Gemini (429|5\d\d)/.test(e.message)) break;
        }
      }
      if (lastError) throw lastError;
      if (!force && await hasEngineTray(sb, t, part.tab)) {
        return { tab: part.tab, status: "skipped", rows: 0 };
      }
      const { error } = await sb.from("drafts").insert(rows);
      if (error) throw new Error("insert: " + error.message);
      return { tab: part.tab, status: "generated", rows: rows.length };
    } catch (e) {
      const error = String((e as Error).message ?? e);
      console.error("generate-trays " + part.tab + " failed:", error);
      return { tab: part.tab, status: "error", rows: 0, error };
    }
  }));

  const errors = results.filter((r) => r.status === "error");
  const generated = results.filter((r) => r.status === "generated").length;
  const status = errors.length
    ? (generated || results.some((r) => r.status === "skipped") ? "partial" : "error")
    : generated ? "generated" : "skipped";
  const counts: Record<string, number> = {};
  for (const r of results) counts[r.tab] = r.rows;

  try {
    await sb.from("engine_runs").insert({
      mode,
      user_id: t.userId,
      creator_profile_id: t.creatorProfileId,
      status,
      counts,
      error: errors.length ? errors.map((e) => `${e.tab}: ${(e as any).error}`).join(" | ").slice(0, 1000) : null,
      duration_ms: Date.now() - started,
      input_tokens: totalIn,
      output_tokens: totalOut,
      model: usedModel,
      experiment_id: expId,
      experiment_variant: expVariant,
    });
  } catch (e) {
    console.error("engine_runs log failed:", String(e));
  }

  return {
    status,
    rows: results.reduce((n, r) => n + r.rows, 0),
    parts: results,
    context: {
      knowledge_items: knowledge.textCount,
      knowledge_chars: knowledge.textBlock.length,
      ui_images: knowledge.uiImages.length,
      taste_chars: taste.summary.length,
      user_notes_chars: taste.userNotes.length,
      style_examples: taste.styleExamples.length,
      taste_updated: taste.tasteUpdated,
      tokens: { input: totalIn, output: totalOut },
      experiment: expVariant,
    },
  };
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

async function verifyCronSecret(sb: SupabaseClient, req: Request): Promise<boolean> {
  const provided = req.headers.get("x-cron-secret") || "";
  if (!provided) return false;
  if (safeEqual(provided, Deno.env.get("CRON_SECRET") || "")) return true;
  const { data: valid, error } = await sb.rpc("verify_viraltray_cron_secret", { candidate: provided });
  return !error && valid === true;
}

const PROFILE_COLS = "id, x_handle, niche, favorite_creators, voice_tone, plan, drop_time, timezone, onboarding_completed, suspended, is_admin";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const sb = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  let body: any = {};
  try { body = await req.json(); } catch { body = {}; }

  // ---- seed_image mode (cron-secret-only, uploads reference image to private bucket) ----
  if (body?.mode === "seed_image") {
    if (!(await verifyCronSecret(sb, req))) return json({ error: "unauthorized" }, 401);
    const path = str(body.path);
    const title = str(body.title);
    const b64 = str(body.base64);
    const contentType = str(body.content_type, "image/webp");
    const niches = Array.isArray(body.niches) ? body.niches : [];
    if (!path || !title || !b64) return json({ error: "missing fields" }, 400);
    const bytes = base64ToBytes(b64);
    const up = await sb.storage.from("engine-knowledge").upload(path, bytes, { contentType, upsert: true });
    if (up.error) return json({ error: up.error.message }, 500);
    const { data: exists } = await sb.from("engine_knowledge").select("id").eq("image_path", path).maybeSingle();
    if (!exists) {
      const ins = await sb.from("engine_knowledge").insert({ title, kind: "image", niches, image_path: path, enabled: true });
      if (ins.error) return json({ error: ins.error.message }, 500);
    }
    return json({ ok: true, path, bytes: bytes.byteLength });
  }

  // ---- self / admin preview / admin force mode ----
  if (body?.mode === "self") {
    const auth = req.headers.get("Authorization") || "";
    const token = auth.replace(/^Bearer\s+/i, "").trim();
    if (!token) return json({ error: "not signed in" }, 401);
    const { data: userData, error: userErr } = await sb.auth.getUser(token);
    const user = userData?.user;
    if (userErr || !user) return json({ error: "not signed in" }, 401);

    const force = body?.force === true;
    const preview = body?.preview === true;
    const targetUserId = str(body?.target_user_id) || user.id;

    if (force || preview || targetUserId !== user.id) {
      const admin = await verifyAdminToken(sb, req);
      if (!admin) return json({ error: "admin required" }, 403);
    }

    const { data: p, error } = await sb.from("profiles").select(PROFILE_COLS).eq("id", targetUserId).maybeSingle();
    if (error) return json({ error: error.message }, 500);
    if (!p) return json({ status: "skipped", reason: "no profile yet" });
    if (p.suspended) return json({ status: "skipped", reason: "account suspended" });

    const ctx = await loadEngineContext(sb);

    // Admin prompt version preview (does not write to drafts)
    if (preview) {
      const oKey = str(body?.override_key, "posts_instructions");
      const oVal = str(body?.override_value);
      const targets = await targetsForUser(sb, p as Profile);
      const t = targets[0];
      const part = PARTS.find((x) => x.settingKey === oKey) || PARTS[0];
      const globalRules = oKey === "global_rules" && oVal ? oVal : ctx.settings.global_rules;
      const instructions = oKey !== "global_rules" && oVal ? oVal : ctx.settings[part.settingKey];
      const knowledge = await loadKnowledgeForTarget(sb, t.nichesList);
      const taste = await loadAndRefreshTaste(sb, t.userId, false);
      const prompt = buildPrompt(t, instructionsFor(part, instructions || DEFAULT_SETTINGS[part.settingKey], countsFor(t)[part.key]), globalRules, taste, knowledge.textBlock, ctx.badFlags, ctx.goodFlags, false);
      const g = await callGemini(prompt, schemaFor(part, countsFor(t)[part.key]));
      if (Array.isArray(g.parsed?.[part.key])) g.parsed[part.key] = g.parsed[part.key].slice(0, countsFor(t)[part.key]);
      return json({ mode: "preview", tab: part.tab, sample: g.parsed, tokens: { input: g.inputTokens, output: g.outputTokens } });
    }

    const results = [];
    for (const t of await targetsForUser(sb, p as Profile)) {
      try { results.push({ creator_profile_id: t.creatorProfileId, ...(await generateFor(sb, t, force ? "admin_force" : "self", ctx, force)) }); }
      catch (e) { results.push({ creator_profile_id: t.creatorProfileId, status: "error", error: String((e as Error).message ?? e) }); }
    }
    return json({ mode: force ? "admin_force" : "self", results });
  }

  // ---- cron mode (cron secret OR admin JWT) ----
  const cronOk = await verifyCronSecret(sb, req);
  const adminOk = cronOk ? null : await verifyAdminToken(sb, req);
  if (!cronOk && !adminOk) return json({ error: "unauthorized" }, 401);

  const ctx = await loadEngineContext(sb);
  const forceTarget = cronOk && body?.force === true ? str(body?.target_user_id) : "";
  let query = sb.from("profiles").select(PROFILE_COLS).eq("onboarding_completed", true).eq("suspended", false).limit(1000);
  if (forceTarget) query = query.eq("id", forceTarget);
  const { data: profiles, error } = await query;
  if (error) return json({ error: error.message }, 500);

  const summary: any[] = [];
  let usersDone = 0;
  for (const p of (profiles ?? []) as Profile[]) {
    if (usersDone >= MAX_USERS_PER_RUN) break;
    const tz = validTz(p.timezone);
    const lp = localParts(tz);
    const drop = /^\d{2}:\d{2}$/.test(p.drop_time || "") ? (p.drop_time as string) : "06:00";
    if (!forceTarget && lp.time < drop) continue;
    let targets: Target[] = [];
    try { targets = await targetsForUser(sb, p); } catch (e) { summary.push({ user: p.id, status: "error", error: String(e) }); continue; }
    let worked = false;
    for (const t of targets) {
      try {
        if (!forceTarget && await hasEngineTray(sb, t)) continue;
        worked = true;
        summary.push({ user: p.id, creator_profile_id: t.creatorProfileId, ...(await generateFor(sb, t, forceTarget ? "admin_force" : "cron", ctx, !!forceTarget)) });
      } catch (e) {
        worked = true;
        summary.push({ user: p.id, creator_profile_id: t.creatorProfileId, status: "error", error: String((e as Error).message ?? e) });
      }
    }
    if (worked) usersDone++;
  }
  return json({ mode: forceTarget ? "admin_force" : "cron", users_processed: usersDone, results: summary });
});
