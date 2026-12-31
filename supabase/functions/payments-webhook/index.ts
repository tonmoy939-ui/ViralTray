// ViralTray payments-webhook (STUB — NOT DEPLOYED YET)
// Rejects all unsigned requests with 401 until Lemon Squeezy or Paddle is connected.
//
// TODO when connecting Lemon Squeezy:
// 1. Set LEMON_SQUEEZY_WEBHOOK_SECRET in Supabase Edge Function secrets.
// 2. Verify X-Signature header using HMAC-SHA256 over the raw request body.
// 3. On subscription_created / subscription_updated / subscription_payment_success:
//    - Upsert public.subscriptions (user_id from custom_data.user_id, plan, status, amount_cents, current_period_end)
//    - Insert public.payments on paid invoices
//    - Update public.profiles set plan = 'early_bird' | 'creator_pro', plan_set_manually = false
// 4. On subscription_cancelled / subscription_expired:
//    - Update public.subscriptions status, and when expired set public.profiles.plan = 'free'.
//
// TODO when connecting Paddle:
// 1. Set PADDLE_WEBHOOK_SECRET in Supabase Edge Function secrets.
// 2. Verify Paddle-Signature header (ts + h1 HMAC-SHA256).

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "method not allowed" }), { status: 405, headers: { "Content-Type": "application/json" } });
  }
  // Reject every request until a payment provider secret + signature verification is configured.
  return new Response(JSON.stringify({ error: "webhook signature verification not configured" }), {
    status: 401,
    headers: { "Content-Type": "application/json" },
  });
});
