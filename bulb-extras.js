/* ViralTray Smart Bulb Extras: Red, Blue (Real Post Insights #19), Purple, Cyan, White, Pink */
(function () {
  if (window.VTBulbExtras) return;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function getUid() {
    try {
      const u = window.VTVariantA && window.VTVariantA.api && window.VTVariantA.api.getUser && window.VTVariantA.api.getUser();
      if (u && u.id) return String(u.id);
    } catch (e) {}
    return "anon";
  }

  function insightsKey() { return "viraltray-post-insights-" + getUid(); }

  const VTBulbExtras = {
    loadInsights() {
      try { return JSON.parse(localStorage.getItem(insightsKey()) || "[]"); } catch (e) { return []; }
    },

    saveInsight(entry) {
      const list = this.loadInsights();
      list.unshift({
        id: "ins-" + Date.now(),
        url: String(entry.url || "").trim(),
        title: String(entry.title || "").trim() || "Logged post",
        impressions: Math.max(0, Number(entry.impressions) || 0),
        likes: Math.max(0, Number(entry.likes) || 0),
        replies: Math.max(0, Number(entry.replies) || 0),
        bookmarks: Math.max(0, Number(entry.bookmarks) || 0),
        loggedAt: new Date().toISOString()
      });
      try { localStorage.setItem(insightsKey(), JSON.stringify(list.slice(0, 30))); } catch (e) {}
      return list;
    },

    analyzeInsights(list) {
      if (!list.length) return null;
      const totalImp = list.reduce((s, x) => s + x.impressions, 0);
      const totalLikes = list.reduce((s, x) => s + x.likes, 0);
      const totalReplies = list.reduce((s, x) => s + x.replies, 0);
      const totalBm = list.reduce((s, x) => s + x.bookmarks, 0);
      const avgEng = totalImp > 0 ? (((totalLikes + totalReplies * 2 + totalBm * 3) / totalImp) * 100).toFixed(1) : "0.0";
      const sorted = list.slice().sort((a, b) => (b.likes + b.replies * 2 + b.bookmarks * 3) - (a.likes + a.replies * 2 + a.bookmarks * 3));
      const best = sorted[0];
      const worst = sorted[sorted.length - 1];
      const whyBest = best.bookmarks > best.likes * 0.25
        ? "High save rate — people bookmarked this as a reference."
        : (best.replies > best.likes * 0.2 ? "Strong conversation starter — high reply ratio boosted reach." : "Solid visual/hook appeal drove steady likes.");
      return { count: list.length, totalImp, totalLikes, totalReplies, totalBm, avgEng, best, worst, whyBest };
    },

    buildBlueInsightHtml() {
      const list = this.loadInsights();
      const summary = this.analyzeInsights(list);
      let html = '<div class="vt-ins-box">';
      if (summary) {
        html += '<div class="vt-ins-stats">' +
          '<div><strong>' + summary.count + '</strong><span>Logged posts</span></div>' +
          '<div><strong>' + summary.totalImp.toLocaleString() + '</strong><span>Impressions</span></div>' +
          '<div><strong>' + summary.avgEng + '%</strong><span>Weighted eng.</span></div>' +
        '</div>';
        html += '<div class="vt-ins-why"><strong>Top post:</strong> ' + esc(summary.best.title) + ' (' + summary.best.likes + ' likes, ' + summary.best.replies + ' replies, ' + summary.best.bookmarks + ' saves). <em>' + esc(summary.whyBest) + '</em></div>';
      } else {
        html += '<p class="vt-ins-empty">No post numbers logged yet. Paste a recent X post link and its numbers below to unlock real breakdowns (no X API key needed).</p>';
      }
      html += '<form class="vt-ins-form" data-vt-ins-form>' +
        '<input type="url" name="url" placeholder="https://x.com/you/status/..." required>' +
        '<input type="text" name="title" placeholder="Short hook / label (e.g. Tuesday UI post)" required>' +
        '<div class="vt-ins-nums">' +
          '<input type="number" name="impressions" min="0" placeholder="Views" required>' +
          '<input type="number" name="likes" min="0" placeholder="Likes" required>' +
          '<input type="number" name="replies" min="0" placeholder="Replies">' +
          '<input type="number" name="bookmarks" min="0" placeholder="Saves">' +
        '</div>' +
        '<button type="submit" class="vt-bulb-cta">Save post numbers</button>' +
      '</form></div>';
      return html;
    },

    init() {
      if (!window.VTBulbHelper || typeof window.VTBulbHelper.registerProvider !== "function") return;

      window.VTBulbHelper.registerProvider(() => {
        const msgs = [];
        const profile = (() => {
          try { return JSON.parse(localStorage.getItem("viraltray-profile") || "null") || {}; } catch (e) { return {}; }
        })();

        // 1. RED — Urgent Account Alert (trial ending <= 3 days or payment failed)
        if (profile.payment_status === "past_due" || profile.payment_failed) {
          msgs.push({
            id: "alert-payment-failed",
            type: "red",
            priority: 1,
            publishedAt: new Date().toISOString(),
            title: "Payment failed — update your billing method",
            body: "Your last renewal couldn't be processed. Update billing to keep your daily tray running.",
            cta: { label: "Manage billing", onClick: () => { location.href = "pricing.html"; } }
          });
        } else if (profile.trial_ends_at) {
          const daysLeft = Math.ceil((Date.parse(profile.trial_ends_at) - Date.now()) / 86400000);
          if (daysLeft >= 0 && daysLeft <= 3) {
            msgs.push({
              id: "alert-trial-ending-" + daysLeft,
              type: "red",
              priority: 1,
              publishedAt: new Date().toISOString(),
              title: "Your free trial ends in " + (daysLeft <= 1 ? "1 day" : daysLeft + " days"),
              body: "Pick Early Bird ($15/mo) or Creator Pro ($20/mo) so your morning tray never pauses.",
              cta: { label: "View plans", onClick: () => { location.href = "pricing.html"; } }
            });
          }
        }

        // 2. WHITE — Task reminder for waiting "For later" drafts
        const fl = (window.VTVariantA && Array.isArray(window.VTVariantA.forLater)) ? window.VTVariantA.forLater : [];
        if (fl.length >= 3) {
          msgs.push({
            id: "task-forlater-waiting-" + fl.length,
            type: "white",
            priority: 3,
            publishedAt: new Date().toISOString(),
            title: fl.length + " drafts in For later are still waiting",
            body: "Pick dates for your saved drafts or move them into your Scheduler rotation.",
            cta: { label: "Open For later", onClick: () => { if (window.VTVariantA) { window.VTVariantA.nav = "forlater"; window.VTVariantA.renderMain(); } } }
          });
        }

        // 3. BLUE — Post & profile insights (#19)
        const insList = this.loadInsights();
        const insSum = this.analyzeInsights(insList);
        msgs.push({
          id: "insight-weekly-" + (insList.length ? insList[0].id : "setup"),
          type: "blue",
          priority: 4,
          publishedAt: new Date().toISOString(),
          title: insSum
            ? ("Weekly summary: " + insSum.avgEng + "% weighted engagement across " + insSum.count + " logged posts")
            : "Track your real post numbers for weekly insights",
          body: insSum
            ? ("Your top post (" + insSum.best.title + ") earned " + insSum.best.likes + " likes and " + insSum.best.bookmarks + " saves.")
            : "Log your recent X post numbers here to see what worked, what didn't, and your weekly breakdown.",
          extraHtml: this.buildBlueInsightHtml()
        });

        // 4. PURPLE — AI Suggestion (stronger hook rewrite with one-tap swap)
        const posts = (window.VTVariantA && window.VTVariantA.api && window.VTVariantA.api.getFilteredPosts) ? window.VTVariantA.api.getFilteredPosts() : [];
        if (posts.length) {
          const p0 = posts[0];
          const rewriteHook = "Most creators over-design their first screen. Removing 40% of the buttons doubled our completion rate:";
          msgs.push({
            id: "ai-hook-rewrite-" + p0.id,
            type: "purple",
            priority: 5,
            publishedAt: new Date().toISOString(),
            title: "Your hook on today's post #1 could be stronger",
            body: "Suggested rewrite: \"" + rewriteHook + "\"",
            target: "first-card",
            cta: {
              label: "Swap hook",
              onClick: () => {
                try {
                  const st = window.VTVariantA.api.getState();
                  const av = st.selectedVariants[p0.id] || "V1";
                  const cur = window.VTVariantA.getPostText(p0);
                  const rest = cur.split("\n").slice(1).join("\n");
                  st.editedDrafts[p0.id + ":" + av] = rewriteHook + (rest ? "\n" + rest : "");
                  window.VTVariantA.api.saveState();
                  window.VTVariantA.renderMain();
                } catch (e) {}
              }
            }
          });
        }

        // 5. CYAN — Trend alert in niche with examples + ready draft
        const trendDraft = "Calm glassmorphism + bento hierarchy is taking over SaaS landing pages this week.\n\nThe trick isn't blur — it's 1px light borders + generous spacing so cards breathe.\n\nSaving 3 layouts to test this weekend.";
        msgs.push({
          id: "trend-niche-2027-01-02",
          type: "cyan",
          priority: 6,
          publishedAt: new Date().toISOString(),
          title: "Calm glassmorphism & bento layouts are trending in your niche today",
          body: "2 angles working right now: (1) Wireframe-to-final card breakdown, (2) 3 spacing rules that make dark UIs feel premium.",
          cta: {
            label: "Send ready draft to Scheduler",
            onClick: () => {
              if (window.VTScheduler) {
                window.VTScheduler.addItem({ body: trendDraft, title: "Trend: Calm glassmorphism" });
                if (window.VTVariantA) { window.VTVariantA.nav = "scheduler"; window.VTVariantA.renderMain(); }
              }
            }
          }
        });

        // 6. PINK — Milestone with shareable card
        const schedCount = (window.VTScheduler && window.VTScheduler.items) ? window.VTScheduler.items.length : 0;
        const shareText = "Staying consistent in 2027: built my daily content tray + rotation queue on ViralTray so I never stare at a blank box again.";
        msgs.push({
          id: "milestone-consistency-" + (schedCount > 0 ? "queue" : "start"),
          type: "pink",
          priority: 8,
          publishedAt: new Date().toISOString(),
          title: schedCount > 0 ? ("Consistency milestone: " + schedCount + " posts queued in rotation!") : "Milestone: Your creator workspace is live!",
          body: "Celebrate your streak with a quick build-in-public update.",
          extraHtml: '<div class="vt-milestone-card"><strong>★ Creator Streak Card</strong><span>' + (schedCount > 0 ? (schedCount + " evergreen posts ready") : "Daily tray active") + '</span></div>',
          cta: {
            label: "Copy milestone post",
            onClick: () => { if (navigator.clipboard) navigator.clipboard.writeText(shareText).catch(() => {}); }
          }
        });

        return msgs;
      });

      // Handle post-insights form submission inside overlay
      document.addEventListener("submit", (e) => {
        const form = e.target && e.target.closest ? e.target.closest("[data-vt-ins-form]") : null;
        if (!form) return;
        e.preventDefault();
        const fd = new FormData(form);
        this.saveInsight({
          url: fd.get("url"),
          title: fd.get("title"),
          impressions: fd.get("impressions"),
          likes: fd.get("likes"),
          replies: fd.get("replies"),
          bookmarks: fd.get("bookmarks")
        });
        const box = form.closest(".vt-ins-box");
        if (box) box.outerHTML = this.buildBlueInsightHtml();
      });
    }
  };

  window.VTBulbExtras = VTBulbExtras;
})();
