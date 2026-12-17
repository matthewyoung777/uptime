/* Shared accounts and backend for the Games section.
   Uses the same Supabase project, players and logins as Uptime, so one account works everywhere on the site.
   Each game page loads supabase-js, then this file, and calls BG.init() / BG.ensurePlayer(). */
(function () {
  const SB_URL = "https://wivnbhsowhojhtsoybnc.supabase.co";
  const SB_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indpdm5iaHNvd2hvamh0c295Ym5jIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTczNjg5NjcsImV4cCI6MjExMjk0NDk2N30.EXFfO22AzoXcxVTACaJKJKQybrXWlCEl1FuCbv7rMI8";
  const PKEY = "uptime_player_id"; // same key Uptime uses
  const ROOT = new URL("../", document.currentScript.src).href; // the site root (Uptime)
  const ls = {
    get(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let SB = null, PLAYER = null, ACCT = null, readyP = null;
  const subs = [];

  function init() {
    if (readyP) return readyP;
    readyP = (async () => {
      if (!window.supabase || !window.supabase.createClient) throw new Error("Couldn't load the game server.");
      SB = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "uptime_auth" } });
      const { data: { session } } = await SB.auth.getSession();
      const legacy = ls.get(PKEY);
      if (session) {
        ACCT = session.user;
        try { PLAYER = await claim(false); } catch (e) { PLAYER = legacy && legacy.token ? legacy : null; }
      } else if (legacy && legacy.token) PLAYER = legacy; // Uptime device player without an account
      renderBars();
      return { SB, player: PLAYER, acct: ACCT };
    })();
    return readyP;
  }

  /* find or make the player for the signed-in account */
  async function claim(interactive) {
    const legacy = ls.get(PKEY);
    const r = await SB.rpc("my_player");
    if (r.error) throw r.error;
    if (r.data && r.data.id) {
      const p = { id: r.data.id, name: r.data.name, token: legacy && legacy.id === r.data.id ? legacy.token : null };
      ls.set(PKEY, p); return p;
    }
    if (legacy && legacy.token) {
      const l = await SB.rpc("link_my_account", { p_id: legacy.id, p_token: legacy.token });
      if (!l.error) { const p = { id: l.data.id, name: l.data.name, token: legacy.token }; ls.set(PKEY, p); return p; }
    }
    if (!interactive) return null;
    let err = "";
    for (;;) {
      const name = await ask("name", err);
      if (!name) return null;
      const c = await SB.rpc("create_my_player", { p_name: name });
      if (!c.error) { const p = { id: c.data.id, name: c.data.name, token: null }; ls.set(PKEY, p); return p; }
      err = "Couldn't save that name. Try again.";
    }
  }

  async function ensurePlayer(mode) {
    await init();
    if (PLAYER) return PLAYER;
    for (;;) {
      const { data: { session } } = await SB.auth.getSession();
      if (!session) { const v = await ask(mode || "signup"); if (v !== "ok") return null; continue; }
      ACCT = session.user;
      PLAYER = await claim(true);
      if (PLAYER) { subs.forEach(f => { try { f(PLAYER); } catch (e) {} }); renderBars(); }
      return PLAYER;
    }
  }

  async function signOut() {
    try { await SB.auth.signOut(); } catch (e) {}
    ls.del(PKEY); location.reload();
  }

  /* ---------- sign-in dialog ---------- */
  let M = null;
  function modal() {
    if (M) return M;
    M = document.createElement("div");
    M.className = "bgm"; M.hidden = true;
    M.innerHTML = `<form class="bgm-card" role="dialog" aria-modal="true" aria-labelledby="bgmT" novalidate>
      <h2 id="bgmT"></h2><p id="bgmS" class="bgm-sub"></p>
      <label id="bgmEL" for="bgmE">Email</label><input id="bgmE" type="email" autocomplete="email" inputmode="email">
      <label id="bgmPL" for="bgmP">Password</label><input id="bgmP" type="password">
      <label id="bgmNL" for="bgmN">Your name</label><input id="bgmN" maxlength="24" autocomplete="nickname">
      <p id="bgmErr" class="bgm-err" role="alert"></p>
      <button id="bgmGo" class="bgm-go" type="submit"></button>
      <div class="bgm-links"><button type="button" id="bgmAlt"></button><button type="button" id="bgmForgot">Forgot password?</button><button type="button" id="bgmX">Not now</button></div>
    </form>`;
    document.body.appendChild(M);
    return M;
  }
  function ask(mode, startErr) {
    const m = modal(), $ = id => m.querySelector("#" + id);
    return new Promise(res => {
      const set = () => {
        const su = mode === "signup", lo = mode === "login", nm = mode === "name";
        $("bgmT").textContent = su ? "Create your account" : lo ? "Log in" : "What should people call you?";
        $("bgmS").textContent = su ? "One account for every game on this site, including Uptime. Play from any device."
          : lo ? "Use the same email and password as Uptime." : "This name shows to other players.";
        for (const id of ["bgmEL", "bgmE", "bgmPL", "bgmP"]) $(id).hidden = nm;
        for (const id of ["bgmNL", "bgmN"]) $(id).hidden = !nm;
        $("bgmP").autocomplete = lo ? "current-password" : "new-password";
        $("bgmP").placeholder = lo ? "" : "At least 8 characters";
        $("bgmGo").textContent = su ? "Create account" : lo ? "Log in" : "Save name";
        $("bgmAlt").hidden = nm; $("bgmAlt").textContent = su ? "I already have an account" : "Create an account instead";
        $("bgmForgot").hidden = !lo;
        $("bgmX").textContent = nm ? "Cancel" : "Not now";
        err(startErr || ""); startErr = "";
        setTimeout(() => (nm ? $("bgmN") : $("bgmE")).focus(), 50);
      };
      const err = (t, good) => { $("bgmErr").textContent = t; $("bgmErr").className = good ? "bgm-err good" : "bgm-err"; };
      const done = v => { m.hidden = true; $("bgmP").value = ""; m.querySelector("form").onsubmit = $("bgmAlt").onclick = $("bgmX").onclick = $("bgmForgot").onclick = m.onkeydown = null; res(v); };
      m.hidden = false; set();
      m.onkeydown = e => { if (e.key === "Escape") done(null); };
      $("bgmX").onclick = () => done(null);
      $("bgmAlt").onclick = () => { mode = mode === "signup" ? "login" : "signup"; set(); };
      $("bgmForgot").onclick = async () => {
        const email = $("bgmE").value.trim();
        if (!email) return err("Type your email first, then tap Forgot password.");
        const { error } = await SB.auth.resetPasswordForEmail(email, { redirectTo: ROOT });
        err(error ? "Couldn't send the reset email: " + error.message : "If that email has an account, a reset link is on its way.", !error);
      };
      m.querySelector("form").onsubmit = async e => {
        e.preventDefault();
        const go = $("bgmGo");
        if (mode === "name") {
          const v = $("bgmN").value.trim();
          if (!v || v.length > 24) return err("Use 1 to 24 characters.");
          return done(v);
        }
        const email = $("bgmE").value.trim(), password = $("bgmP").value;
        if (!/^\S+@\S+\.\S+$/.test(email)) return err("Enter a valid email address.");
        if (password.length < (mode === "login" ? 1 : 8)) return err(mode === "login" ? "Enter your password." : "Use at least 8 characters.");
        go.disabled = true;
        try {
          if (mode === "login") { const { error } = await SB.auth.signInWithPassword({ email, password }); if (error) throw error; return done("ok"); }
          const { data, error } = await SB.auth.signUp({ email, password, options: { emailRedirectTo: location.href.split("#")[0] } });
          if (error) throw error;
          if (!data.session) { mode = "login"; set(); return err("Check your email for a confirmation link, then log in here.", true); }
          done("ok");
        } catch (x) {
          const t = String(x?.message || x);
          err(/already registered|already been registered|exists/i.test(t) ? "That email already has an account. Log in instead."
            : /invalid login/i.test(t) ? "Wrong email or password."
            : /rate limit/i.test(t) ? "Too many attempts. Wait a few minutes and try again." : t);
        } finally { go.disabled = false; }
      };
    });
  }

  /* ---------- site bar: put <nav class="bgbar" data-bg-bar></nav> on a page ---------- */
  function renderBars() {
    document.querySelectorAll("[data-bg-bar]").forEach(n => {
      const who = PLAYER ? `<span class="bgbar-who">${esc(PLAYER.name)}</span>` : "";
      const btn = ACCT ? `<button type="button" data-bg="out">Log out</button>`
        : PLAYER ? `<button type="button" data-bg="signup">Save to an account</button>`
        : `<button type="button" data-bg="login">Log in</button>`;
      n.innerHTML = `<a href="${ROOT}">Uptime</a><a href="${ROOT}games/">Games</a><span class="bgbar-sp"></span>${who}${btn}`;
    });
  }
  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-bg]");
    if (!b) return;
    const a = b.dataset.bg;
    if (a === "out") return signOut();
    await init();
    const before = PLAYER?.id;
    if (a === "signup" && PLAYER && !ACCT) {
      const v = await ask("signup");
      if (v !== "ok") return;
      const { data: { session } } = await SB.auth.getSession();
      if (!session) return;
      ACCT = session.user; PLAYER = await claim(true);
      if (PLAYER?.id !== before) return location.reload();
      return renderBars();
    }
    const p = await ensurePlayer(a);
    if (p && p.id !== before) location.reload();
  });

  window.BG = {
    init, ensurePlayer, signOut, onPlayer: f => subs.push(f),
    get SB() { return SB; }, get player() { return PLAYER; }, get account() { return ACCT; },
    /* auth arguments every board-game function needs */
    auth: () => ({ p_id: PLAYER.id, p_token: PLAYER.token || null }),
    root: ROOT, esc
  };
  document.addEventListener("DOMContentLoaded", renderBars);
})();
