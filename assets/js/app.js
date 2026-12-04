(() => {
  // src/js/storage.js
  function read(key, fallback = null) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (e) {
      return fallback;
    }
  }
  function write(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch (e) {
    }
  }
  function readJSON(key, fallback = null) {
    const raw = read(key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }
  function writeJSON(key, value) {
    write(key, value === null ? null : JSON.stringify(value));
  }

  // src/js/theme.js
  var KEY = "nightshift-theme";
  function initTheme() {
    const root = document.documentElement;
    const buttons = document.querySelectorAll("[data-theme-toggle]");
    if (!buttons.length) return;
    const sync = () => {
      const day = root.getAttribute("data-theme") === "day";
      buttons.forEach((button) => {
        button.setAttribute("aria-pressed", String(day));
        button.setAttribute("aria-label", day ? "Night theme" : "Day theme");
        button.title = day ? "Switch to the Night theme" : "Switch to the Day theme";
      });
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.content = day ? "#f6efe4" : "#110d14";
    };
    buttons.forEach(
      (button) => button.addEventListener("click", () => {
        const day = root.getAttribute("data-theme") !== "day";
        if (day) root.setAttribute("data-theme", "day");
        else root.removeAttribute("data-theme");
        write(KEY, day ? "day" : "night");
        sync();
      })
    );
    sync();
  }

  // src/js/header.js
  function initHeader() {
    const header = document.querySelector("[data-header]");
    if (header) {
      const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 12);
      onScroll();
      window.addEventListener("scroll", onScroll, { passive: true });
    }
    const toggle = document.getElementById("nav-toggle");
    const nav = document.getElementById("site-nav");
    if (toggle && nav) {
      nav.querySelectorAll("a").forEach(
        (link) => link.addEventListener("click", () => {
          toggle.checked = false;
        })
      );
    }
    const dropdowns = document.querySelectorAll("[data-dropdown]");
    document.addEventListener("click", (event) => {
      dropdowns.forEach((d) => {
        if (d.open && !d.contains(event.target)) d.open = false;
      });
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      dropdowns.forEach((d) => {
        if (d.open) {
          d.open = false;
          d.querySelector("summary")?.focus();
        }
      });
      if (toggle && toggle.checked) {
        toggle.checked = false;
        toggle.focus();
      }
    });
  }

  // src/js/reveal.js
  function initReveal() {
    const root = document.documentElement;
    if (new URLSearchParams(location.search).get("motion") === "off") root.setAttribute("data-motion", "off");
    const items = document.querySelectorAll("[data-reveal]");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || root.getAttribute("data-motion") === "off" || !("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "0px 0px -40px 0px", threshold: 0.08 }
    );
    items.forEach((el) => io.observe(el));
  }

  // src/js/player.js
  var SPEEDS = [1, 1.25, 1.5, 2, 0.75];
  var KEY_PLACES = "nightshift-places";
  var KEY_LAST = "nightshift-last";
  var KEY_SPEED = "nightshift-speed";
  function clock(seconds) {
    const s = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor(s % 3600 / 60);
    const sec = String(s % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
  }
  function episodeFrom(el) {
    const d = el.dataset;
    const number = Number(d.episode || d.play);
    return {
      number,
      src: d.src,
      title: d.title,
      guest: d.guest,
      duration: Number(d.duration) || 0,
      url: d.url || "episode.html",
      tile: d.tile || "tangerine"
    };
  }
  function initPlayer() {
    const cards = [...document.querySelectorAll("[data-player]")];
    const playButtons = [...document.querySelectorAll("[data-play]")];
    const seekButtons = [...document.querySelectorAll("[data-seek]")];
    const mini = document.querySelector("[data-mini-player]");
    if (!cards.length && !playButtons.length && !mini) return;
    const audio = new Audio();
    audio.preload = "none";
    const places = readJSON(KEY_PLACES, {}) || {};
    let current = null;
    let pendingSeek = null;
    let speedIndex = Math.max(0, SPEEDS.indexOf(Number(read(KEY_SPEED, "1"))));
    let lastSaved = 0;
    let miniDismissed = false;
    const visibleCards = /* @__PURE__ */ new Set();
    const known = /* @__PURE__ */ new Map();
    [...cards, ...playButtons].forEach((el) => {
      const ep = episodeFrom(el);
      if (ep.number && !known.has(ep.number)) known.set(ep.number, ep);
    });
    const duration = () => Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : current ? current.duration : 0;
    const placeOf = (number) => Number(places[number]) || 0;
    function savePlace(force = false) {
      if (!current) return;
      const now = Date.now();
      if (!force && now - lastSaved < 4e3) return;
      lastSaved = now;
      const t = audio.currentTime;
      const end = duration();
      if (end && t > end - 10) delete places[current.number];
      else if (t > 3) places[current.number] = Math.floor(t);
      writeJSON(KEY_PLACES, places);
      writeJSON(KEY_LAST, places[current.number] ? { ...current, at: places[current.number] } : null);
    }
    function load(ep) {
      if (current && current.number === ep.number) return;
      savePlace(true);
      current = ep;
      audio.src = ep.src;
      audio.playbackRate = SPEEDS[speedIndex];
      pendingSeek = placeOf(ep.number) || null;
      if ("mediaSession" in navigator && window.MediaMetadata) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: ep.title,
          artist: `Night Shift, episode ${ep.number}`,
          album: ep.guest ? `with ${ep.guest}` : "Night Shift"
        });
      }
    }
    function play(ep) {
      if (ep) load(ep);
      if (!current) return;
      miniDismissed = false;
      const p = audio.play();
      if (p && p.catch) p.catch(() => render());
      render();
    }
    function pause() {
      audio.pause();
    }
    function toggle(ep) {
      if (ep && (!current || current.number !== ep.number)) return play(ep);
      if (audio.paused) play();
      else pause();
    }
    function seek(seconds, ep) {
      if (ep) load(ep);
      if (!current) return;
      const end = duration();
      const t = Math.max(0, end ? Math.min(seconds, end - 0.5) : seconds);
      if (audio.readyState >= 1) audio.currentTime = t;
      else {
        pendingSeek = t;
        audio.load();
      }
      render(t);
    }
    function skip(delta) {
      if (!current) return;
      seek((pendingSeek ?? audio.currentTime) + delta);
    }
    function setSpeed(next) {
      speedIndex = next % SPEEDS.length;
      audio.playbackRate = SPEEDS[speedIndex];
      write(KEY_SPEED, String(SPEEDS[speedIndex]));
      render();
    }
    function paintCard(card, t, total, active, playing) {
      const fraction = total ? Math.min(1, t / total) : 0;
      const wave = card.querySelector("[data-wave]");
      if (wave) {
        wave.style.setProperty("--progress", `${(fraction * 100).toFixed(2)}%`);
        wave.setAttribute("aria-valuemax", String(Math.round(total)));
        wave.setAttribute("aria-valuenow", String(Math.round(t)));
        wave.setAttribute("aria-valuetext", `${clock(t)} of ${clock(total)}`);
      }
      const cur = card.querySelector("[data-current]");
      if (cur) cur.textContent = clock(t);
      const tot = card.querySelector("[data-total]");
      if (tot) tot.textContent = clock(total);
      const btn = card.querySelector("[data-toggle]");
      if (btn) {
        btn.setAttribute("aria-pressed", String(active && playing));
        btn.setAttribute("aria-label", `${active && playing ? "Pause" : "Play"} episode ${card.dataset.episode}`);
      }
      const speed = card.querySelector("[data-speed]");
      if (speed) {
        speed.textContent = `${SPEEDS[speedIndex]}x`;
        speed.setAttribute("aria-label", `Playback speed, ${SPEEDS[speedIndex]} times`);
      }
      const resume = card.querySelector("[data-resume]");
      if (resume) {
        const show = !(active && playing) && t > 3 && (!active || pendingSeek !== null);
        resume.hidden = !show;
        if (show) resume.querySelector("span").textContent = `You stopped at ${clock(t)}. Press play to continue.`;
      }
      card.classList.toggle("is-playing", active && playing);
    }
    function paintChapters(t, number) {
      document.querySelectorAll("[data-chapters]").forEach((list) => {
        const mine = current && Number(list.dataset.episode) === number;
        const items = [...list.querySelectorAll("[data-seek]")];
        let index = -1;
        if (mine) items.forEach((b, i) => {
          if (Number(b.dataset.seek) <= t + 0.5) index = i;
        });
        items.forEach((b, i) => {
          const li = b.closest("li") || b;
          li.classList.toggle("is-played", mine && i < index);
          li.classList.toggle("is-current", mine && i === index);
          if (mine && i === index) b.setAttribute("aria-current", "true");
          else b.removeAttribute("aria-current");
        });
        const bar = list.querySelector("[data-chapters-progress]");
        if (bar) {
          const total = mine ? duration() : 0;
          bar.style.setProperty("--progress", total ? `${Math.min(100, t / total * 100)}%` : "0%");
        }
      });
      document.querySelectorAll("[data-transcript]").forEach((box) => {
        const mine = current && Number(box.dataset.episode) === number;
        const lines = [...box.querySelectorAll("[data-seek]")];
        let index = -1;
        if (mine) lines.forEach((b, i) => {
          if (Number(b.dataset.seek) <= t + 0.5) index = i;
        });
        lines.forEach((b, i) => b.closest(".transcript-line")?.classList.toggle("is-current", mine && i === index));
      });
    }
    function paintMini(t, total, playing) {
      if (!mini) return;
      const onScreen = current && [...visibleCards].some((c) => Number(c.dataset.episode) === current.number);
      const started = current && (playing || t > 0);
      mini.hidden = !started || onScreen || miniDismissed;
      if (!current) return;
      mini.querySelector("[data-mini-num]").textContent = String(current.number).padStart(3, "0");
      const tile = mini.querySelector("[data-mini-tile]");
      tile.className = `tile tile--micro tile--${current.tile}`;
      const title = mini.querySelector("[data-mini-title]");
      title.textContent = current.title;
      title.href = current.url;
      mini.querySelector("[data-mini-kicker]").textContent = playing ? `Now playing, episode ${current.number}` : `Paused, episode ${current.number}`;
      mini.querySelector("[data-mini-current]").textContent = clock(t);
      mini.querySelector("[data-mini-total]").textContent = clock(total);
      const btn = mini.querySelector("[data-mini-toggle]");
      btn.setAttribute("aria-pressed", String(playing));
      btn.setAttribute("aria-label", playing ? "Pause" : "Play");
      const track = mini.querySelector("[data-mini-track]");
      track.style.setProperty("--progress", total ? `${Math.min(100, t / total * 100)}%` : "0%");
      track.setAttribute("aria-valuemax", String(Math.round(total)));
      track.setAttribute("aria-valuenow", String(Math.round(t)));
      track.setAttribute("aria-valuetext", `${clock(t)} of ${clock(total)}`);
    }
    function render(at) {
      const playing = !audio.paused && !audio.ended;
      const t = at ?? (pendingSeek ?? audio.currentTime ?? 0);
      const number = current ? current.number : null;
      cards.forEach((card) => {
        const n = Number(card.dataset.episode);
        const active = n === number;
        const total = active ? duration() : Number(card.dataset.duration);
        paintCard(card, active ? t : placeOf(n), total, active, playing);
      });
      playButtons.forEach((b) => {
        const active = Number(b.dataset.play) === number && playing;
        b.setAttribute("aria-pressed", String(active));
        b.setAttribute("aria-label", `${active ? "Pause" : "Play"} episode ${b.dataset.play}, ${b.dataset.title}`);
      });
      paintChapters(t, number);
      paintMini(t, duration(), playing);
    }
    audio.addEventListener("loadedmetadata", () => {
      if (pendingSeek !== null) {
        audio.currentTime = Math.min(pendingSeek, Math.max(0, audio.duration - 0.5));
        pendingSeek = null;
      }
      render();
    });
    audio.addEventListener("timeupdate", () => {
      if (pendingSeek === null) {
        savePlace();
        render();
      }
    });
    ["play", "pause", "ended", "ratechange"].forEach(
      (type) => audio.addEventListener(type, () => {
        if (type !== "play") savePlace(true);
        render();
      })
    );
    audio.addEventListener("error", () => {
      if (!current || !audio.src) return;
      if (mini) {
        mini.hidden = false;
        mini.querySelector("[data-mini-kicker]").textContent = "The audio file could not be loaded";
      }
    });
    window.addEventListener("pagehide", () => savePlace(true));
    if ("mediaSession" in navigator) {
      try {
        navigator.mediaSession.setActionHandler("play", () => play());
        navigator.mediaSession.setActionHandler("pause", () => pause());
        navigator.mediaSession.setActionHandler("seekbackward", () => skip(-15));
        navigator.mediaSession.setActionHandler("seekforward", () => skip(15));
      } catch (e) {
      }
    }
    function bindTrack(el, getEpisode) {
      const fractionAt = (event) => {
        const r = el.getBoundingClientRect();
        const x = event.clientX - r.left;
        const f = Math.min(1, Math.max(0, x / r.width));
        return document.documentElement.dir === "rtl" ? 1 - f : f;
      };
      const totalFor = (ep) => current && current.number === ep.number ? duration() : ep.duration;
      let dragging = false;
      el.addEventListener("pointerdown", (event) => {
        const ep = getEpisode();
        if (!ep) return;
        dragging = true;
        el.setPointerCapture?.(event.pointerId);
        seek(fractionAt(event) * totalFor(ep), ep);
      });
      el.addEventListener("pointermove", (event) => {
        if (!dragging) return;
        const ep = getEpisode();
        seek(fractionAt(event) * totalFor(ep), ep);
      });
      const stop = () => {
        dragging = false;
      };
      el.addEventListener("pointerup", stop);
      el.addEventListener("pointercancel", stop);
      el.addEventListener("keydown", (event) => {
        const ep = getEpisode();
        if (!ep) return;
        const base = current && current.number === ep.number ? pendingSeek ?? audio.currentTime : placeOf(ep.number);
        const total = totalFor(ep);
        const steps = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5, PageUp: 60, PageDown: -60 };
        let target = null;
        if (event.key in steps) target = base + steps[event.key];
        else if (event.key === "Home") target = 0;
        else if (event.key === "End") target = total - 1;
        if (target === null) return;
        event.preventDefault();
        seek(target, ep);
      });
    }
    cards.forEach((card) => {
      const ep = episodeFrom(card);
      card.querySelector("[data-toggle]")?.addEventListener("click", () => toggle(ep));
      card.querySelectorAll("[data-skip]").forEach(
        (b) => b.addEventListener("click", () => {
          if (!current || current.number !== ep.number) load(ep);
          skip(Number(b.dataset.skip));
        })
      );
      card.querySelector("[data-speed]")?.addEventListener("click", () => setSpeed(speedIndex + 1));
      const wave = card.querySelector("[data-wave]");
      if (wave) bindTrack(wave, () => ep);
    });
    playButtons.forEach((b) => b.addEventListener("click", () => toggle(episodeFrom(b))));
    seekButtons.forEach(
      (b) => b.addEventListener("click", () => {
        const ep = known.get(Number(b.dataset.seekEpisode)) || current;
        if (!ep) return;
        seek(Number(b.dataset.seek), ep);
        play();
      })
    );
    if (mini) {
      mini.querySelector("[data-mini-toggle]").addEventListener("click", () => toggle());
      mini.querySelectorAll("[data-mini-skip]").forEach((b) => b.addEventListener("click", () => skip(Number(b.dataset.miniSkip))));
      mini.querySelector("[data-mini-close]").addEventListener("click", () => {
        pause();
        miniDismissed = true;
        mini.hidden = true;
      });
      bindTrack(mini.querySelector("[data-mini-track]"), () => current);
    }
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((e) => e.isIntersecting ? visibleCards.add(e.target) : visibleCards.delete(e.target));
        render();
      });
      cards.forEach((c) => io.observe(c));
    }
    const last = readJSON(KEY_LAST);
    if (last && last.number && last.src && last.at > 3) {
      const onPage = known.get(Number(last.number));
      load(onPage || last);
    }
    render();
  }

  // src/js/forms.js
  var MESSAGES = {
    valueMissing: "Please fill in this field.",
    typeMismatch: "Please enter a valid email address.",
    tooShort: "Please write a little more.",
    patternMismatch: "Please check the format."
  };
  function errorFor(field) {
    const v = field.validity;
    if (v.valid) return "";
    if (field.dataset.error) return field.dataset.error;
    if (v.valueMissing && (field.type === "checkbox" || field.type === "radio")) return "Please choose one.";
    if (v.typeMismatch && field.type !== "email") return "Please check the format.";
    for (const key of Object.keys(MESSAGES)) if (v[key]) return MESSAGES[key];
    return "Please check this field.";
  }
  function showError(field, message) {
    const wrap = field.closest(".field") || field.parentElement;
    let el = wrap.querySelector(".field-error");
    if (!message) {
      wrap.classList.remove("is-invalid");
      field.removeAttribute("aria-invalid");
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement("p");
      el.className = "field-error";
      el.id = `${field.id || field.name}-error`;
      wrap.appendChild(el);
    }
    el.innerHTML = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4"/><path d="M12 16v.01"/><path d="M5 19h14a2 2 0 0 0 1.84 -2.75l-7.1 -12.25a2 2 0 0 0 -3.5 0l-7.1 12.25a2 2 0 0 0 1.75 2.75"/></svg>';
    el.append(document.createTextNode(message));
    wrap.classList.add("is-invalid");
    field.setAttribute("aria-invalid", "true");
    const described = (field.getAttribute("aria-describedby") || "").split(" ").filter(Boolean);
    if (!described.includes(el.id)) field.setAttribute("aria-describedby", [...described, el.id].join(" "));
  }
  function setStatus(form, type, text) {
    const status = form.querySelector("[data-form-status]");
    if (!status) return;
    status.hidden = false;
    status.className = `form-status${type === "error" ? " form-status--error" : ""}`;
    const icon = type === "error" ? '<path d="M12 9v4"/><path d="M12 16v.01"/><path d="M5 19h14a2 2 0 0 0 1.84 -2.75l-7.1 -12.25a2 2 0 0 0 -3.5 0l-7.1 12.25a2 2 0 0 0 1.75 2.75"/>' : '<path d="M5 12l5 5l10 -10"/>';
    status.innerHTML = `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg>`;
    const span = document.createElement("span");
    span.textContent = text;
    status.append(span);
  }
  function initForms() {
    document.querySelectorAll("form[data-form]").forEach((form) => {
      const fields = [...form.querySelectorAll("input, select, textarea")].filter((f) => f.willValidate);
      fields.forEach((field) => {
        field.addEventListener("blur", () => {
          if (field.value || field.getAttribute("aria-invalid")) showError(field, errorFor(field));
        });
        field.addEventListener("input", () => {
          if (field.getAttribute("aria-invalid")) showError(field, errorFor(field));
        });
      });
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        let first = null;
        fields.forEach((field) => {
          const message = errorFor(field);
          showError(field, message);
          if (message && !first) first = field;
        });
        if (first) {
          first.focus();
          setStatus(form, "error", "Please check the highlighted fields.");
          return;
        }
        const button = form.querySelector('[type="submit"]');
        button?.classList.add("is-loading");
        button?.setAttribute("aria-disabled", "true");
        const success = form.dataset.success || "Thanks. You are on the list. Check your inbox to confirm.";
        try {
          if (form.dataset.endpoint) {
            const response = await fetch(form.dataset.endpoint, {
              method: "POST",
              body: new FormData(form),
              headers: { Accept: "application/json" }
            });
            if (!response.ok) throw new Error(String(response.status));
          } else {
            await new Promise((resolve) => setTimeout(resolve, 700));
          }
          form.reset();
          setStatus(form, "success", success);
        } catch (e) {
          setStatus(form, "error", "Something went wrong. Please try again in a minute.");
        } finally {
          button?.classList.remove("is-loading");
          button?.removeAttribute("aria-disabled");
        }
      });
    });
  }

  // src/js/filters.js
  function initFilters() {
    const root = document.querySelector("[data-archive]");
    if (!root) return;
    const cards = [...root.querySelectorAll("[data-episode-card]")];
    const search = root.querySelector("[data-archive-search]");
    const count = root.querySelector("[data-archive-count]");
    const empty = root.querySelector("[data-archive-empty]");
    const more = root.querySelector("[data-archive-more]");
    const pageSize = Number(root.dataset.pageSize) || 9;
    const state = { season: "all", topic: "all", q: "", limit: pageSize };
    root.querySelectorAll("[data-filter]").forEach(
      (button) => button.addEventListener("click", () => {
        const kind = button.dataset.filter;
        state[kind] = button.dataset.value;
        state.limit = pageSize;
        root.querySelectorAll(`[data-filter="${kind}"]`).forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
        apply();
      })
    );
    search?.addEventListener("input", () => {
      state.q = search.value.trim().toLowerCase();
      state.limit = pageSize;
      apply();
    });
    search?.closest("form")?.addEventListener("submit", (event) => event.preventDefault());
    more?.addEventListener("click", () => {
      state.limit += pageSize;
      apply();
    });
    root.querySelectorAll("[data-archive-reset]").forEach((b) => b.addEventListener("click", () => {
      state.season = "all";
      state.topic = "all";
      state.q = "";
      state.limit = pageSize;
      if (search) search.value = "";
      root.querySelectorAll("[data-filter]").forEach((b2) => b2.setAttribute("aria-pressed", String(b2.dataset.value === "all")));
      apply();
    }));
    function apply() {
      const matches = cards.filter(
        (c) => (state.season === "all" || c.dataset.season === state.season) && (state.topic === "all" || c.dataset.topic === state.topic) && (!state.q || c.dataset.search.includes(state.q))
      );
      cards.forEach((c) => {
        c.hidden = true;
        c.classList.add("is-in");
      });
      matches.slice(0, state.limit).forEach((c) => c.hidden = false);
      const shown = Math.min(matches.length, state.limit);
      if (count) count.textContent = `Showing ${shown} of ${matches.length} episode${matches.length === 1 ? "" : "s"}`;
      if (empty) empty.hidden = matches.length > 0;
      if (more) more.hidden = matches.length <= state.limit;
    }
    apply();
  }

  // src/js/countdown.js
  function initCountdown() {
    document.querySelectorAll("[data-countdown]").forEach((el) => {
      const target = Date.parse(el.dataset.countdown);
      if (Number.isNaN(target)) return;
      const units = {
        days: el.querySelector('[data-unit="days"]'),
        hours: el.querySelector('[data-unit="hours"]'),
        minutes: el.querySelector('[data-unit="minutes"]'),
        seconds: el.querySelector('[data-unit="seconds"]')
      };
      const done = el.querySelector("[data-countdown-done]");
      const tick = () => {
        const left = Math.max(0, target - Date.now());
        const s = Math.floor(left / 1e3);
        const values = {
          days: Math.floor(s / 86400),
          hours: Math.floor(s % 86400 / 3600),
          minutes: Math.floor(s % 3600 / 60),
          seconds: s % 60
        };
        Object.entries(units).forEach(([key, node]) => {
          if (node) node.textContent = String(values[key]).padStart(2, "0");
        });
        if (left === 0) {
          el.classList.add("is-done");
          if (done) done.hidden = false;
          clearInterval(timer);
        }
      };
      const timer = setInterval(tick, 1e3);
      tick();
    });
  }

  // src/js/copy.js
  function initCopy() {
    document.querySelectorAll("[data-copy]").forEach((button) => {
      const label = button.textContent;
      button.addEventListener("click", async () => {
        const text = button.getAttribute("data-copy");
        let ok = false;
        try {
          await navigator.clipboard.writeText(text);
          ok = true;
        } catch (e) {
          const area = document.createElement("textarea");
          area.value = text;
          area.setAttribute("readonly", "");
          area.style.position = "fixed";
          area.style.opacity = "0";
          document.body.appendChild(area);
          area.select();
          try {
            ok = document.execCommand("copy");
          } catch (err) {
            ok = false;
          }
          area.remove();
        }
        button.textContent = ok ? "Copied" : "Not copied";
        setTimeout(() => {
          button.textContent = label;
        }, 2e3);
      });
    });
  }

  // src/js/main.js
  function start() {
    initTheme();
    initHeader();
    initFilters();
    initReveal();
    initPlayer();
    initForms();
    initCountdown();
    initCopy();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
