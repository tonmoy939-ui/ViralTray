/* ViralTray Post Scheduler — Rotation Queue (Desktop) + Calendar Week (Mobile) */
(function () {
  if (window.VTScheduler) return;

  const STORAGE_KEY = "viraltray-scheduler-v1";
  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function tr(key, fallback) {
    try {
      if (window.ViralTrayI18n && window.ViralTrayTranslations && window.ViralTrayTranslations.en[key]) {
        return window.ViralTrayI18n.t(key) || fallback;
      }
    } catch (e) {}
    return fallback;
  }

  function hi(name, size) {
    if (window.VTHugeIcons && window.VTHugeIcons.svg) return window.VTHugeIcons.svg(name, size || 16);
    return "";
  }

  function todayIso() {
    try {
      const tz = (window.VTVariantA && window.VTVariantA.api && window.VTVariantA.api.getTimezone && window.VTVariantA.api.getTimezone()) || Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dhaka";
      return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
    } catch (e) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function smartWindowTime(dateObj) {
    // Deterministic weekday 12:00 PM - 6:00 PM local time suggestion
    const slots = ["12:30 PM", "1:45 PM", "2:30 PM", "3:15 PM", "4:30 PM", "5:15 PM"];
    const d = dateObj || new Date();
    return slots[(d.getDate() + d.getDay()) % slots.length];
  }

  function rewordHookForCycle(body, cycle) {
    if (!body || !cycle) return body;
    const lines = String(body).split("\n");
    const prefixes = ["Quick reminder: ", "Worth revisiting: ", "Still true today: ", "A lesson I keep coming back to: "];
    const first = lines[0].trim();
    if (!first) return body;
    const p = prefixes[(cycle - 1) % prefixes.length];
    if (first.toLowerCase().startsWith(p.toLowerCase())) return body;
    lines[0] = p + first.charAt(0).toLowerCase() + first.slice(1);
    return lines.join("\n");
  }

  const VTScheduler = {
    collection: {
      id: null,
      name: "Main rotation",
      cadence_mode: "every_n_days",
      every_n_days: 2,
      weekdays: [1, 3, 5],
      repeat_forever: true,
      paused: false,
      reword_hook: false,
      smart_timing: true,
      preferred_time: "14:30",
      current_index: 0,
      last_served_date: null
    },
    items: [],
    skippedToday: false,
    selectedMobileDay: new Date().getDay(),
    pendingImages: [],
    dragIdx: null,
    _synced: false,

    init() {
      this.loadLocal();
      this.registerBulbReminder();
      this.syncFromCloud();
    },

    loadLocal() {
      try {
        const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
        if (raw && raw.collection) this.collection = Object.assign({}, this.collection, raw.collection);
        if (raw && Array.isArray(raw.items)) this.items = raw.items;
        if (raw && raw.skippedDate === todayIso()) this.skippedToday = true;
      } catch (e) {}
    },

    saveLocal() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          collection: this.collection,
          items: this.items,
          skippedDate: this.skippedToday ? todayIso() : null
        }));
      } catch (e) {}
    },

    getApi() { return window.VTVariantA && window.VTVariantA.api ? window.VTVariantA.api : null; },

    async syncFromCloud() {
      const api = this.getApi();
      const sb = api && api.getSb ? api.getSb() : null;
      const user = api && api.getUser ? api.getUser() : null;
      if (!sb || !user) return;
      try {
        const { data: cols } = await sb.from("scheduler_collections").select("*").eq("user_id", user.id).order("created_at", { ascending: true }).limit(1);
        if (cols && cols.length) {
          this.collection = Object.assign({}, this.collection, cols[0]);
          const { data: rows } = await sb.from("scheduler_items").select("*").eq("user_id", user.id).eq("collection_id", this.collection.id).order("sort_order", { ascending: true });
          if (Array.isArray(rows) && rows.length) {
            this.items = rows.map((r, i) => ({
              id: r.id,
              title: r.title || "",
              body: r.body || "",
              image_paths: Array.isArray(r.image_paths) ? r.image_paths : [],
              image_urls: [],
              sort_order: r.sort_order != null ? r.sort_order : i,
              paused: !!r.paused,
              cycle_count: r.cycle_count || 0
            }));
          }
          if (sb.storage) {
            await Promise.all(this.items.map(async (it) => {
              if (!it.image_paths || !it.image_paths.length) return;
              const signed = await Promise.all(it.image_paths.map(async (pth) => {
                try {
                  const res = await sb.storage.from("scheduler-media").createSignedUrl(pth, 3600);
                  return res && res.data && res.data.signedUrl ? res.data.signedUrl : null;
                } catch (e) { return null; }
              }));
              it.image_urls = signed.filter(Boolean);
            }));
          }
          this.saveLocal();
          this.refreshUI();
        }
      } catch (e) {}
    },

    async ensureCloudCollection() {
      const api = this.getApi();
      const sb = api && api.getSb ? api.getSb() : null;
      const user = api && api.getUser ? api.getUser() : null;
      if (!sb || !user) return null;
      if (this.collection.id) return this.collection.id;
      try {
        const { data } = await sb.from("scheduler_collections").insert({
          user_id: user.id,
          name: this.collection.name,
          cadence_mode: this.collection.cadence_mode,
          every_n_days: this.collection.every_n_days,
          weekdays: this.collection.weekdays,
          repeat_forever: this.collection.repeat_forever,
          paused: this.collection.paused,
          reword_hook: this.collection.reword_hook,
          smart_timing: this.collection.smart_timing,
          preferred_time: this.collection.preferred_time,
          current_index: this.collection.current_index
        }).select().single();
        if (data && data.id) {
          this.collection.id = data.id;
          this.saveLocal();
          return data.id;
        }
      } catch (e) {}
      return null;
    },

    async persistCollection() {
      this.saveLocal();
      const api = this.getApi();
      const sb = api && api.getSb ? api.getSb() : null;
      const user = api && api.getUser ? api.getUser() : null;
      if (!sb || !user) return;
      const colId = await this.ensureCloudCollection();
      if (!colId) return;
      try {
        await sb.from("scheduler_collections").update({
          cadence_mode: this.collection.cadence_mode,
          every_n_days: this.collection.every_n_days,
          weekdays: this.collection.weekdays,
          repeat_forever: this.collection.repeat_forever,
          paused: this.collection.paused,
          reword_hook: this.collection.reword_hook,
          smart_timing: this.collection.smart_timing,
          preferred_time: this.collection.preferred_time,
          current_index: this.collection.current_index,
          updated_at: new Date().toISOString()
        }).eq("id", colId).eq("user_id", user.id);
      } catch (e) {}
    },

    activeItems() {
      return this.items.filter(it => !it.paused && (it.body || "").trim());
    },

    isDueOnDay(dayOfWeek) {
      if (this.collection.paused) return false;
      const act = this.activeItems();
      if (!act.length) return false;
      if (this.collection.cadence_mode === "weekdays") {
        return Array.isArray(this.collection.weekdays) && this.collection.weekdays.includes(dayOfWeek);
      }
      const n = Math.max(1, Number(this.collection.every_n_days) || 2);
      return dayOfWeek % n === 0;
    },

    getTodayRotationItem() {
      if (this.collection.paused || this.skippedToday) return null;
      const act = this.activeItems();
      if (!act.length) return null;
      const idx = (this.collection.current_index || 0) % act.length;
      const item = act[idx];
      const text = this.collection.reword_hook ? rewordHookForCycle(item.body, (item.cycle_count || 0) + 1) : item.body;
      return {
        item,
        text,
        timeLabel: this.collection.smart_timing ? smartWindowTime(new Date()) : (this.collection.preferred_time || "2:30 PM"),
        reworded: !!this.collection.reword_hook
      };
    },

    getNextSummary() {
      const act = this.activeItems();
      if (!act.length) return { empty: true, count: this.items.length };
      const idx = (this.collection.current_index || 0) % act.length;
      const next = act[idx];
      const when = this.collection.paused
        ? tr("sched_paused", "Paused")
        : ("Today · " + (this.collection.smart_timing ? smartWindowTime(new Date()) : "2:30 PM"));
      return {
        empty: false,
        count: this.items.length,
        activeCount: act.length,
        title: (next.title || next.body || "").slice(0, 48),
        when
      };
    },

    registerBulbReminder() {
      if (!window.VTBulbHelper || typeof window.VTBulbHelper.registerProvider !== "function") return;
      window.VTBulbHelper.registerProvider(() => {
        const due = this.getTodayRotationItem();
        if (!due) return [];
        return [{
          id: "sched-due-" + todayIso(),
          type: "white",
          priority: 3,
          publishedAt: new Date().toISOString(),
          title: tr("sched_reminder_title", "Your rotation post is due at") + " " + due.timeLabel,
          body: due.text.slice(0, 140),
          target: 'selector:[data-va-nav="scheduler"],#vaMobileMenuBtn',
          cta: {
            label: tr("sched_open_scheduler", "Open Scheduler"),
            onClick: () => {
              if (window.VTVariantA) {
                window.VTVariantA.nav = "scheduler";
                window.VTVariantA.renderMain();
              }
            }
          }
        }];
      });
    },

    async addItem({ body, title, imageUrls, imagePaths }) {
      const clean = String(body || "").trim();
      if (!clean) return;
      const entry = {
        id: "sch-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        title: title || clean.split("\n")[0].slice(0, 42),
        body: clean,
        image_paths: Array.isArray(imagePaths) ? imagePaths : [],
        image_urls: Array.isArray(imageUrls) ? imageUrls : [],
        sort_order: this.items.length,
        paused: false,
        cycle_count: 0
      };
      this.items.push(entry);
      this.skippedToday = false;
      this.saveLocal();
      this.refreshUI();

      const api = this.getApi();
      const sb = api && api.getSb ? api.getSb() : null;
      const user = api && api.getUser ? api.getUser() : null;
      if (sb && user) {
        const colId = await this.ensureCloudCollection();
        if (colId) {
          try {
            const { data } = await sb.from("scheduler_items").insert({
              user_id: user.id,
              collection_id: colId,
              title: entry.title,
              body: entry.body,
              image_paths: entry.image_paths,
              sort_order: entry.sort_order,
              paused: false
            }).select().single();
            if (data && data.id) { entry.id = data.id; this.saveLocal(); }
          } catch (e) {}
        }
      }
    },

    async handleImageUpload(file) {
      if (!file || !file.type.startsWith("image/")) return null;
      const dataUrl = await new Promise((res) => {
        const r = new FileReader();
        r.onload = () => res(r.result);
        r.onerror = () => res(null);
        r.readAsDataURL(file);
      });
      let storagePath = null;
      const api = this.getApi();
      const sb = api && api.getSb ? api.getSb() : null;
      const user = api && api.getUser ? api.getUser() : null;
      if (sb && user && sb.storage) {
        try {
          const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
          const path = user.id + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 7) + "." + ext;
          const up = await sb.storage.from("scheduler-media").upload(path, file, { upsert: true });
          if (!up.error) storagePath = path;
        } catch (e) {}
      }
      return { dataUrl, storagePath };
    },

    reorder(fromIdx, toIdx) {
      if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= this.items.length || toIdx >= this.items.length) return;
      const moved = this.items.splice(fromIdx, 1)[0];
      this.items.splice(toIdx, 0, moved);
      this.items.forEach((it, i) => { it.sort_order = i; });
      this.saveLocal();
      this.refreshUI();
      const api = this.getApi();
      const sb = api && api.getSb ? api.getSb() : null;
      const user = api && api.getUser ? api.getUser() : null;
      if (sb && user) {
        this.items.forEach((it, i) => {
          if (it.id && !String(it.id).startsWith("sch-")) {
            sb.from("scheduler_items").update({ sort_order: i }).eq("id", it.id).eq("user_id", user.id).then(() => {}).catch(() => {});
          }
        });
      }
    },

    toggleItemPause(idx) {
      const it = this.items[idx];
      if (!it) return;
      it.paused = !it.paused;
      this.saveLocal();
      this.refreshUI();
      const api = this.getApi();
      const sb = api && api.getSb ? api.getSb() : null;
      const user = api && api.getUser ? api.getUser() : null;
      if (sb && user && it.id && !String(it.id).startsWith("sch-")) {
        sb.from("scheduler_items").update({ paused: it.paused, updated_at: new Date().toISOString() }).eq("id", it.id).eq("user_id", user.id).then(() => {}).catch(() => {});
      }
    },

    removeItem(idx) {
      const removed = this.items.splice(idx, 1)[0];
      if (!removed) return;
      this.items.forEach((it, i) => { it.sort_order = i; });
      this.saveLocal();
      this.refreshUI();
      const api = this.getApi();
      const sb = api && api.getSb ? api.getSb() : null;
      const user = api && api.getUser ? api.getUser() : null;
      if (sb && user && removed.id && !String(removed.id).startsWith("sch-")) {
        sb.from("scheduler_items").delete().eq("id", removed.id).eq("user_id", user.id).then(() => {}).catch(() => {});
      }
    },

    markServedAction(action) {
      const due = this.getTodayRotationItem();
      if (!due) return;
      if (action === "posted" || action === "skipped") {
        due.item.cycle_count = (due.item.cycle_count || 0) + 1;
        const act = this.activeItems();
        if (this.collection.repeat_forever && act.length) {
          this.collection.current_index = ((this.collection.current_index || 0) + 1) % act.length;
        } else {
          this.collection.current_index = (this.collection.current_index || 0) + 1;
        }
        this.skippedToday = true;
        this.persistCollection();
      }
      const api = this.getApi();
      const sb = api && api.getSb ? api.getSb() : null;
      const user = api && api.getUser ? api.getUser() : null;
      if (sb && user) {
        sb.from("scheduler_log").insert({
          user_id: user.id,
          collection_id: this.collection.id || null,
          item_id: (due.item.id && !String(due.item.id).startsWith("sch-")) ? due.item.id : null,
          day_date: todayIso(),
          action: action,
          reworded_body: due.text
        }).then(() => {}).catch(() => {});
      }
      this.refreshUI();
    },

    renderSidebarWidget() {
      const badge = document.getElementById("vaNavSchedCount");
      if (badge) badge.textContent = String(this.items.length);
      const card = document.getElementById("vaSidebarSchedCard");
      if (!card) return;
      const sum = this.getNextSummary();
      if (sum.empty) {
        card.innerHTML =
          '<div class="vt-sched-mini-head"><span>' + esc(tr("sched_next_in_rotation", "Next in rotation")) + '</span></div>' +
          '<p class="vt-sched-mini-empty">' + esc(tr("sched_empty_hint", "Add posts to auto-rotate every few days.")) + '</p>';
      } else {
        card.innerHTML =
          '<div class="vt-sched-mini-head"><span>' + esc(tr("sched_next_in_rotation", "Next in rotation")) + '</span><span class="vt-sched-mini-when">' + esc(sum.when) + '</span></div>' +
          '<div class="vt-sched-mini-title">' + esc(sum.title) + '</div>';
      }
    },

    renderTrayBannerHtml() {
      const due = this.getTodayRotationItem();
      if (!due) return "";
      const xUrl = "https://twitter.com/intent/tweet?text=" + encodeURIComponent(due.text);
      const imgHtml = (due.item.image_urls && due.item.image_urls.length)
        ? '<div class="vt-rot-imgs">' + due.item.image_urls.map(u => '<img src="' + esc(u) + '" alt="Scheduled attachment">').join("") + '</div>'
        : "";
      return '<section class="vt-va-card vt-rot-banner" aria-label="From your rotation">' +
        '<div class="vt-rot-banner-head">' +
          '<span class="vt-rot-pill">' + hi("calendar", 14) + '<span>' + esc(tr("sched_from_rotation", "From your rotation")) + '</span></span>' +
          '<span class="vt-rot-time">' + esc(due.timeLabel) + (due.reworded ? ' · ' + esc(tr("sched_hook_reworded", "Hook reworded")) : '') + '</span>' +
        '</div>' +
        '<div class="vt-rot-text">' + esc(due.text) + '</div>' +
        imgHtml +
        '<div class="vt-rot-actions">' +
          '<button type="button" class="vt-act-btn" data-sched-tray-copy>' + hi("copy", 15) + '<span>' + esc(tr("info_panel_copy", "Copy")) + '</span></button>' +
          '<a class="vt-act-btn is-primary" href="' + esc(xUrl) + '" target="_blank" rel="noopener noreferrer" data-sched-tray-postx>' + hi("share", 15) + '<span>' + esc(tr("sched_post_on_x", "Post on X")) + '</span></a>' +
          '<button type="button" class="vt-act-btn" data-sched-tray-skip>' + esc(tr("sched_skip_today", "Skip today")) + '</button>' +
        '</div>' +
      '</section>';
    },

    renderView(container) {
      const mobile = window.innerWidth <= 780;
      const c = this.collection;
      const savedDrafts = (window.VTVariantA && Array.isArray(window.VTVariantA.forLater)) ? window.VTVariantA.forLater : [];

      const cadenceBar =
        '<div class="vt-sched-settings vt-va-card">' +
          '<div class="vt-sched-set-row">' +
            '<div class="vt-sched-seg" role="group" aria-label="Cadence mode">' +
              '<button type="button" class="vt-sched-seg-btn ' + (c.cadence_mode === "every_n_days" ? "active" : "") + '" data-sched-mode="every_n_days">' + esc(tr("sched_every_n", "Every N days")) + '</button>' +
              '<button type="button" class="vt-sched-seg-btn ' + (c.cadence_mode === "weekdays" ? "active" : "") + '" data-sched-mode="weekdays">' + esc(tr("sched_weekdays", "Weekdays")) + '</button>' +
            '</div>' +
            (c.cadence_mode === "every_n_days"
              ? '<label class="vt-sched-n-wrap"><span>' + esc(tr("sched_every", "Every")) + '</span><input type="number" min="1" max="30" id="vtSchedEveryN" value="' + esc(c.every_n_days) + '"><span>' + esc(tr("sched_days", "days")) + '</span></label>'
              : '<div class="vt-sched-days">' + WEEKDAYS.map((d, idx) =>
                  '<button type="button" class="vt-sched-day-btn ' + (c.weekdays.includes(idx) ? "active" : "") + '" data-sched-wd="' + idx + '">' + d + '</button>'
                ).join("") + '</div>'
            ) +
          '</div>' +
          '<div class="vt-sched-toggles">' +
            '<label class="vt-sched-chk"><input type="checkbox" data-sched-toggle="repeat_forever" ' + (c.repeat_forever ? "checked" : "") + '><span>' + esc(tr("sched_repeat", "Repeat rotation")) + '</span></label>' +
            '<label class="vt-sched-chk"><input type="checkbox" data-sched-toggle="reword_hook" ' + (c.reword_hook ? "checked" : "") + '><span>' + esc(tr("sched_reword", "Reword hook each cycle")) + '</span></label>' +
            '<label class="vt-sched-chk"><input type="checkbox" data-sched-toggle="smart_timing" ' + (c.smart_timing ? "checked" : "") + '><span>' + esc(tr("sched_smart_time", "Smart timing (12–6 PM)")) + '</span></label>' +
            '<label class="vt-sched-chk"><input type="checkbox" data-sched-toggle="paused" ' + (c.paused ? "checked" : "") + '><span>' + esc(tr("sched_pause_all", "Pause rotation")) + '</span></label>' +
          '</div>' +
        '</div>';

      const composer =
        '<div class="vt-sched-composer vt-va-card">' +
          '<h3>' + esc(tr("sched_add_title", "Add to rotation")) + '</h3>' +
          '<textarea id="vtSchedBodyInput" rows="3" placeholder="' + esc(tr("sched_placeholder", "Write a post to rotate, or pick a saved draft below...")) + '"></textarea>' +
          (this.pendingImages.length
            ? '<div class="vt-sched-previews">' + this.pendingImages.map((img, i) => '<div class="vt-sched-prev"><img src="' + esc(img.dataUrl) + '" alt="Upload preview"><button type="button" data-sched-rm-prev="' + i + '">×</button></div>').join("") + '</div>'
            : '') +
          '<div class="vt-sched-comp-bar">' +
            '<label class="vt-act-btn vt-sched-upload-lbl">' + hi("image", 15) + '<span>' + esc(tr("sched_add_image", "Add image")) + '</span><input type="file" id="vtSchedImgInput" accept="image/*" hidden></label>' +
            (savedDrafts.length
              ? '<select id="vtSchedPickDraft" class="vt-sched-select"><option value="">' + esc(tr("sched_pick_draft", "Pick saved draft...")) + '</option>' + savedDrafts.map((d, i) => '<option value="' + i + '">' + esc((d.title || d.draft_text || "").slice(0, 48)) + '</option>').join("") + '</select>'
              : '') +
            '<button type="button" class="vt-act-btn is-primary" id="vtSchedAddBtn">' + esc(tr("sched_add_btn", "Add to queue")) + '</button>' +
          '</div>' +
        '</div>';

      let listHtml = "";
      if (mobile) {
        // Mobile = Calendar week layout
        const todayDow = new Date().getDay();
        const act = this.activeItems();
        listHtml =
          '<div class="vt-sched-cal vt-va-card">' +
            '<div class="vt-sched-cal-strip">' +
              WEEKDAYS.map((d, idx) => {
                const due = this.isDueOnDay(idx);
                const sel = idx === this.selectedMobileDay;
                return '<button type="button" class="vt-sched-cal-day ' + (sel ? "active" : "") + (idx === todayDow ? " is-today" : "") + '" data-sched-cal-day="' + idx + '">' +
                  '<span class="vt-cal-dow">' + d + '</span>' +
                  '<span class="vt-cal-dot ' + (due ? "has-item" : "") + '"></span>' +
                '</button>';
              }).join("") +
            '</div>' +
            '<div class="vt-sched-cal-body">' +
              (this.isDueOnDay(this.selectedMobileDay) && act.length
                ? (() => {
                    const item = act[this.selectedMobileDay % act.length];
                    return '<div class="vt-sched-cal-slot">' +
                      '<div class="vt-sched-cal-slot-meta"><span>' + WEEKDAYS[this.selectedMobileDay] + ' · ' + esc(c.smart_timing ? smartWindowTime(new Date()) : c.preferred_time) + '</span></div>' +
                      '<p>' + esc(item.body) + '</p>' +
                    '</div>';
                  })()
                : '<p class="vt-sched-empty">' + esc(tr("sched_no_day_post", "No rotation post scheduled for this day.")) + '</p>'
              ) +
            '</div>' +
          '</div>';
      }

      // Rotation queue list (always shown on desktop, compact list below calendar on mobile)
      const queueHtml =
        '<div class="vt-sched-queue">' +
          '<div class="vt-sched-q-head"><h3>' + esc(tr("sched_queue_title", "Rotation queue")) + ' (' + this.items.length + ')</h3><span>' + esc(tr("sched_drag_hint", "Drag to reorder")) + '</span></div>' +
          (this.items.length
            ? this.items.map((it, idx) =>
                '<article class="vt-va-card vt-sched-item ' + (it.paused ? "is-paused" : "") + '" draggable="true" data-sched-idx="' + idx + '">' +
                  '<div class="vt-sched-item-left">' +
                    '<span class="vt-sched-num">#' + (idx + 1) + '</span>' +
                    '<div class="vt-sched-item-body">' +
                      '<p>' + esc(it.body) + '</p>' +
                      ((it.image_urls && it.image_urls.length) ? '<div class="vt-sched-thumbs">' + it.image_urls.map(u => '<img src="' + esc(u) + '" alt="Attachment">').join("") + '</div>' : '') +
                    '</div>' +
                  '</div>' +
                  '<div class="vt-sched-item-acts">' +
                    '<button type="button" class="vt-sched-mini-btn" data-sched-move="up" data-sched-idx="' + idx + '" aria-label="Move up">↑</button>' +
                    '<button type="button" class="vt-sched-mini-btn" data-sched-move="down" data-sched-idx="' + idx + '" aria-label="Move down">↓</button>' +
                    '<button type="button" class="vt-sched-mini-btn" data-sched-pause="' + idx + '">' + esc(it.paused ? tr("sched_resume", "Resume") : tr("sched_pause", "Pause")) + '</button>' +
                    '<button type="button" class="vt-sched-mini-btn is-danger" data-sched-rm="' + idx + '" aria-label="Remove">×</button>' +
                  '</div>' +
                '</article>'
              ).join("")
            : '<div class="vt-va-card vt-sched-empty">' + esc(tr("sched_queue_empty", "Your rotation queue is empty. Add your first evergreen post above.")) + '</div>'
          ) +
        '</div>';

      container.innerHTML = '<div class="vt-sched-wrap ' + (mobile ? "is-mobile" : "is-desktop") + '">' + cadenceBar + (mobile ? listHtml : "") + composer + queueHtml + '</div>';
      this.bindViewEvents(container);
    },

    bindViewEvents(container) {
      if (container.__vtSchedBound) return;
      container.__vtSchedBound = true;
      container.addEventListener("click", (e) => {
        const modeBtn = e.target.closest("[data-sched-mode]");
        if (modeBtn) {
          this.collection.cadence_mode = modeBtn.getAttribute("data-sched-mode");
          this.persistCollection();
          this.renderView(container);
          return;
        }
        const wdBtn = e.target.closest("[data-sched-wd]");
        if (wdBtn) {
          const d = Number(wdBtn.getAttribute("data-sched-wd"));
          const set = new Set(this.collection.weekdays || []);
          if (set.has(d)) set.delete(d); else set.add(d);
          this.collection.weekdays = Array.from(set).sort((a, b) => a - b);
          this.persistCollection();
          this.renderView(container);
          return;
        }
        const calDay = e.target.closest("[data-sched-cal-day]");
        if (calDay) {
          this.selectedMobileDay = Number(calDay.getAttribute("data-sched-cal-day"));
          this.renderView(container);
          return;
        }
        const rmPrev = e.target.closest("[data-sched-rm-prev]");
        if (rmPrev) {
          this.pendingImages.splice(Number(rmPrev.getAttribute("data-sched-rm-prev")), 1);
          this.renderView(container);
          return;
        }
        if (e.target.closest("#vtSchedAddBtn")) {
          const ta = container.querySelector("#vtSchedBodyInput");
          const body = ta ? ta.value.trim() : "";
          if (!body) return;
          const urls = this.pendingImages.map(x => x.dataUrl).filter(Boolean);
          const paths = this.pendingImages.map(x => x.storagePath).filter(Boolean);
          this.pendingImages = [];
          this.addItem({ body, imageUrls: urls, imagePaths: paths });
          return;
        }
        const mv = e.target.closest("[data-sched-move]");
        if (mv) {
          const idx = Number(mv.getAttribute("data-sched-idx"));
          const dir = mv.getAttribute("data-sched-move");
          this.reorder(idx, dir === "up" ? idx - 1 : idx + 1);
          return;
        }
        const pauseBtn = e.target.closest("[data-sched-pause]");
        if (pauseBtn) { this.toggleItemPause(Number(pauseBtn.getAttribute("data-sched-pause"))); return; }
        const rmBtn = e.target.closest("[data-sched-rm]");
        if (rmBtn) { this.removeItem(Number(rmBtn.getAttribute("data-sched-rm"))); return; }
      });

      container.addEventListener("change", async (e) => {
        const chk = e.target.closest("[data-sched-toggle]");
        if (chk) {
          const k = chk.getAttribute("data-sched-toggle");
          this.collection[k] = !!chk.checked;
          this.persistCollection();
          this.refreshUI();
          return;
        }
        if (e.target && e.target.id === "vtSchedEveryN") {
          this.collection.every_n_days = Math.max(1, Math.min(30, Number(e.target.value) || 2));
          this.persistCollection();
          return;
        }
        if (e.target && e.target.id === "vtSchedPickDraft") {
          const idx = Number(e.target.value);
          const drafts = (window.VTVariantA && window.VTVariantA.forLater) || [];
          const d = drafts[idx];
          const ta = container.querySelector("#vtSchedBodyInput");
          if (d && ta) ta.value = d.draft_text || "";
          return;
        }
        if (e.target && e.target.id === "vtSchedImgInput" && e.target.files && e.target.files[0]) {
          const uploaded = await this.handleImageUpload(e.target.files[0]);
          if (uploaded) {
            this.pendingImages.push(uploaded);
            this.renderView(container);
          }
        }
      });

      container.addEventListener("dragstart", (e) => {
        const el = e.target.closest("[data-sched-idx]");
        if (!el) return;
        this.dragIdx = Number(el.getAttribute("data-sched-idx"));
        el.classList.add("dragging");
      });
      container.addEventListener("dragover", (e) => {
        const el = e.target.closest("[data-sched-idx]");
        if (!el || this.dragIdx === null) return;
        e.preventDefault();
        el.classList.add("drag-over");
      });
      container.addEventListener("dragleave", (e) => {
        const el = e.target.closest("[data-sched-idx]");
        if (el) el.classList.remove("drag-over");
      });
      container.addEventListener("drop", (e) => {
        const el = e.target.closest("[data-sched-idx]");
        if (!el || this.dragIdx === null) return;
        e.preventDefault();
        const to = Number(el.getAttribute("data-sched-idx"));
        const from = this.dragIdx;
        this.dragIdx = null;
        this.reorder(from, to);
      });
    },

    refreshUI() {
      this.renderSidebarWidget();
      if (window.VTVariantA && window.VTVariantA.initialized) {
        if (window.VTVariantA.nav === "scheduler" || window.VTVariantA.nav === "tray") {
          window.VTVariantA.renderMain();
        }
      }
    }
  };

  window.VTScheduler = VTScheduler;
})();
