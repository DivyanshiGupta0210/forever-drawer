/* Shared helpers for every page */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
let CONFIG = {
  google_client_id: "",
  max_items: 20,
  max_mb: { image: 8, video: 30, audio: 8 },
  public_base: "/api/dev-file",
};

/* When the pages are opened from Live Server / a file (not from FastAPI itself), talk to FastAPI on port 8000. */
const API_ORIGIN =
  location.protocol === "file:" ||
  (["localhost", "127.0.0.1"].includes(location.hostname) && location.port && location.port !== "8000")
    ? `http://${location.hostname || "127.0.0.1"}:8000`
    : "";
const withApi = (u) => (u.startsWith("/") ? API_ORIGIN + u : u);
const pageUrl = (name) => new URL(name, location.href).href;

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity))
    if (kid != null) e.append(kid.nodeType ? kid : document.createTextNode(kid));
  return e;
}

async function api(path, { method = "GET", body } = {}) {
  const r = await fetch(API_ORIGIN + "/api" + path, {
    method,
    credentials: API_ORIGIN ? "include" : "same-origin",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  let d = null;
  try {
    d = await r.json();
  } catch {}
  if (!r.ok) {
    const err = new Error((d && typeof d.detail === "string" && d.detail) || "Something went wrong");
    err.status = r.status;
    throw err;
  }
  return d;
}

function toast(msg) {
  const t = el("div", { class: "toast" }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 2200);
}

const mediaUrl = (key) => `${withApi(CONFIG.public_base)}/${key}`;
const boxLink = (id) => pageUrl(`box.html?id=${encodeURIComponent(id)}`);

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const t = el("textarea", { style: "position:fixed;opacity:0" }, text);
    document.body.append(t);
    t.select();
    document.execCommand("copy");
    t.remove();
  }
}

const ICONS = {
  note: "📝",
  photo: "📷",
  video: "🎬",
  voice: "🎙️",
  song: "🎵",
  drawing: "🎨",
  place: "📍",
  coupon: "🎟️",
};
const LABELS = {
  note: "A note",
  photo: "A photo",
  video: "A video",
  voice: "A voice note",
  song: "A song",
  drawing: "A drawing",
  place: "A special place",
  coupon: "A promise coupon",
};

/* ---- header ---- */
let ME = null;
async function boot({ requireLogin = false, requireTerms = false } = {}) {
  try {
    CONFIG = await api("/config");
  } catch {}
  try {
    ME = (await api("/me")).user;
  } catch {
    ME = null;
  }
  renderNav();
  if (requireLogin && !ME) {
    location.href =
      "auth.html?next=" + encodeURIComponent(location.pathname.split("/").pop() || "index.html");
    return null;
  }
  if (requireTerms && ME && !ME.terms_accepted) await showTerms();
  return ME;
}

function renderNav() {
  const nav = el(
    "nav",
    {},
    el("a", { class: "link", href: "create.html" }, "Make a drawer"),
    el("a", { class: "link", href: "sent.html" }, "Sent"),
    el("a", { class: "link", href: "stats.html" }, "Usage"),
    ME
      ? el(
          "a",
          {
            class: "btn small ghost",
            href: "#",
            onclick: async (e) => {
              e.preventDefault();
              await api("/auth/logout", { method: "POST" });
              location.href = "index.html";
            },
          },
          `Log out (${ME.name.split(" ")[0]})`,
        )
      : el("a", { class: "btn small", href: "auth.html" }, "Log in"),
  );
  const h = el(
    "header",
    { class: "nav" },
    el(
      "div",
      { class: "wrap" },
      el(
        "a",
        { class: "brand", href: "index.html" },
        el("img", { src: "logo.svg", alt: "" }),
        "Forever Drawer",
      ),
      nav,
    ),
  );
  document.body.prepend(h);
}

/* ---- mandatory terms popup (cannot be dismissed without ticking) ---- */
function showTerms() {
  return new Promise((resolve) => {
    const cb = el("input", { type: "checkbox", id: "tc" });
    const go = el("button", { class: "btn", disabled: true }, "Continue");
    const err = el("div", { class: "err" });
    cb.addEventListener("change", () => (go.disabled = !cb.checked));
    const dlg = el(
      "dialog",
      {},
      el(
        "div",
        { class: "body" },
        el("h2", {}, "Before you begin"),
        el("p", { class: "muted" }, "Please read and accept these terms of use to continue."),
        el(
          "ol",
          { class: "terms-list" },
          el(
            "li",
            {},
            el("b", {}, "Your privacy. "),
            "We keep your login details, plus simple usage counts (how many times you log in and share a link). What you put in a drawer is strictly private: we never store it in our database, and no one except the person you send it to can see it.",
          ),
          el(
            "li",
            {},
            el("b", {}, `Links last ${CONFIG.expiry_days || 60} days. `),
            `The contents of a drawer are visible to everyone who has its link for ${CONFIG.expiry_days || 60} days after you send it, then they are deleted for good. Anyone with the link can open it, so only share it with the person you mean it for.`,
          ),
        ),
        el(
          "label",
          { class: "check", for: "tc" },
          cb,
          el("span", {}, "I have read and agree to the terms of use."),
        ),
        err,
      ),
      el("div", { class: "foot" }, go),
    );
    dlg.addEventListener("cancel", (e) => e.preventDefault());
    go.addEventListener("click", async () => {
      try {
        await api("/terms/accept", { method: "POST" });
        ME.terms_accepted = true;
        dlg.close();
        dlg.remove();
        resolve();
      } catch (e) {
        err.textContent = e.message;
      }
    });
    document.body.append(dlg);
    dlg.showModal();
  });
}

/* ---- render a box (used by the public page and by Preview) ---- */
function embedFor(link) {
  try {
    const u = new URL(link);
    if (/youtube\.com|youtu\.be/.test(u.host)) {
      const id = u.host.includes("youtu.be") ? u.pathname.slice(1) : u.searchParams.get("v");
      if (id) return `https://www.youtube.com/embed/${encodeURIComponent(id)}`;
    }
    if (u.host.includes("open.spotify.com")) return `https://open.spotify.com/embed${u.pathname}`;
  } catch {}
  return null;
}

function renderGift(it) {
  const body = el("div", { class: "gb" });
  const url = it.key ? mediaUrl(it.key) : "";
  if (it.type === "note") body.append(el("div", { class: "quote" }, it.text));
  if (it.type === "photo" || it.type === "drawing") body.append(el("img", { src: url, alt: it.title }));
  if (it.type === "video") body.append(el("video", { src: url, controls: true, playsinline: true }));
  if (it.type === "voice") body.append(el("audio", { src: url, controls: true }));
  if (it.type === "song") {
    const emb = embedFor(it.link);
    if (emb)
      body.append(
        el("iframe", { class: "embed", src: emb, allow: "autoplay; encrypted-media", loading: "lazy" }),
      );
    body.append(
      el(
        "p",
        {},
        el("a", { href: it.link, target: "_blank", rel: "noopener noreferrer" }, "Open the song ↗"),
      ),
    );
  }
  if (it.type === "place") {
    body.append(el("b", {}, it.place));
    if (it.address) body.append(el("div", { class: "muted" }, it.address));
    const href =
      it.link ||
      "https://www.google.com/maps/search/?api=1&query=" +
        encodeURIComponent(it.place + " " + (it.address || ""));
    body.append(
      el("p", {}, el("a", { href, target: "_blank", rel: "noopener noreferrer" }, "See it on the map ↗")),
    );
  }
  if (it.type === "coupon")
    body.append(
      el(
        "div",
        { class: "coupon" },
        el("small", {}, "THIS COUPON ENTITLES YOU TO"),
        el("b", {}, it.promise),
        it.fine_print ? el("small", {}, it.fine_print) : null,
      ),
    );
  if (it.caption) body.append(el("p", { class: "muted" }, it.caption));
  return el(
    "div",
    { class: "gift" },
    el(
      "div",
      { class: "gh" },
      el("span", { class: "ic", style: "font-size:22px" }, ICONS[it.type]),
      el("h3", { style: "margin:0" }, it.title || LABELS[it.type]),
    ),
    body,
  );
}

function renderBox(box, root, { skipEnvelope = false } = {}) {
  root.replaceChildren();
  const letter = el(
    "div",
    { class: "letter", hidden: !skipEnvelope },
    el("p", { class: "muted", style: "margin:0" }, `Dear ${box.to_name},`),
    el("h2", {}, box.title),
    box.letter ? el("p", {}, box.letter) : null,
    el("p", { style: "text-align:right;margin:0" }, `— ${box.from_name}`),
  );
  const gifts = el("div", { class: "gifts", hidden: !skipEnvelope });
  const wrappers = box.items.map((it) => {
    const w = el(
      "div",
      { class: "gift wrapped" },
      el("div", { style: "font-size:34px" }, ICONS[it.type]),
      el("b", {}, it.title || LABELS[it.type]),
      el("div", { class: "muted" }, "Tap to unwrap"),
    );
    w.addEventListener("click", () => w.replaceWith(renderGift(it)));
    return w;
  });
  gifts.append(...wrappers);
  const all = el(
    "button",
    {
      class: "btn ghost small",
      style: "margin:0 auto 16px",
      onclick: () => wrappers.forEach((w) => w.isConnected && w.click()),
    },
    "Unwrap everything",
  );
  const env = el(
    "div",
    { class: "envelope", role: "button", tabindex: "0" },
    el(
      "div",
      { class: "tag" },
      el("small", {}, "For"),
      el("b", { style: "font-size:1.4rem;font-family:Fraunces,serif" }, box.to_name),
      el("small", {}, `from ${box.from_name}`),
      el("small", { style: "margin-top:8px" }, "Tap to open"),
    ),
  );
  const open = () => {
    env.classList.add("gone");
    letter.hidden = false;
    gifts.hidden = false;
    all.hidden = false;
  };
  env.addEventListener("click", open);
  env.addEventListener("keydown", (e) => e.key === "Enter" && open());
  all.hidden = !skipEnvelope;
  root.append(...(skipEnvelope ? [] : [env]), letter, all, gifts);
}