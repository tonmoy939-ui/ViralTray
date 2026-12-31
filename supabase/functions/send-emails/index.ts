// ViralTray send-emails (STUB — reads RESEND_API_KEY if present)
// Processes queued rows in public.email_outbox when RESEND_API_KEY is configured.
// Auth: x-cron-secret OR admin JWT.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) {
    return json({ ok: false, message: "Sending starts once an email service (RESEND_API_KEY) is connected." }, 503);
  }

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Auth: require admin JWT or Vault cron secret
  const provided = req.headers.get("x-cron-secret") || "";
  let ok = false;
  if (provided) {
    const { data } = await sb.rpc("verify_viraltray_cron_secret", { candidate: provided });
    ok = data === true;
  }
  if (!ok) {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (token) {
      const { data: u } = await sb.auth.getUser(token);
      if (u?.user) {
        const { data: p } = await sb.from("profiles").select("is_admin").eq("id", u.user.id).maybeSingle();
        ok = !!p?.is_admin;
      }
    }
  }
  if (!ok) return json({ error: "unauthorized" }, 401);

  const from = Deno.env.get("EMAIL_FROM") || "ViralTray <noreply@viraltray.app>";
  const { data: queued, error } = await sb.from("email_outbox").select("*").eq("status", "queued").order("created_at", { ascending: true }).limit(25);
  if (error) return json({ error: error.message }, 500);

  let sent = 0, failed = 0;
  for (const row of queued ?? []) {
    try {
      let recipients: string[] = [];
      if (row.recipient_scope === "single" && row.recipient_email) {
        recipients = [row.recipient_email];
      } else {
        const { data: users } = await sb.auth.admin.listUsers({ perPage: 500 });
        const { data: profs } = await sb.from("profiles").select("id, plan");
        const planById = new Map((profs ?? []).map((p: any) => [p.id, p.plan || "free"]));
        recipients = (users?.users ?? [])
          .filter((u: any) => u.email && (row.recipient_scope === "all" || planById.get(u.id) === row.recipient_scope))
          .map((u: any) => u.email);
      }
      if (!recipients.length) {
        await sb.from("email_outbox").update({ status: "failed", error: "No matching recipients" }).eq("id", row.id);
        failed++;
        continue;
      }
      for (const to of recipients) {
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
          body: JSON.stringify({ from, to: [to], subject: row.subject, text: row.body }),
        });
        if (!r.ok) throw new Error("Resend " + r.status + ": " + (await r.text()).slice(0, 200));
      }
      await sb.from("email_outbox").update({ status: "sent", sent_at: new Date().toISOString(), error: null }).eq("id", row.id);
      sent++;
    } catch (e) {
      await sb.from("email_outbox").update({ status: "failed", error: String((e as Error).message ?? e).slice(0, 500) }).eq("id", row.id);
      failed++;
    }
  }
  return json({ ok: true, sent, failed });
});
