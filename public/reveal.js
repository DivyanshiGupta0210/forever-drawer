/* Receiver experience: envelope opening, goodie tiles and the goodie popup.
   Used by box.html (the real page) and by the Preview on create.html.
   Needs common.js (el, ICONS, LABELS, mediaUrl, embedFor) to be loaded first. */

const TINTS = ["tint-a", "tint-b", "tint-c"];
const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const pad2 = (n) => String(n).padStart(2, "0");

/* ---------- the content of one goodie ---------- */
function giftBody(it) {
  const body = el("div", { class: "gb" });
  const url = it.key ? mediaUrl(it.key) : "";

  if (it.type === "note") body.append(el("div", { class: "quote" }, it.text));
  if (it.type === "photo" || it.type === "drawing") body.append(el("img", { src: url, alt: it.title || "" }));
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
  return body;
}

/* ---------- popup that shows one goodie ---------- */
function openGift(it) {
  const dlg = el(
    "dialog",
    { class: "gmodal" },
    el(
      "div",
      { class: "gm-head" },
      el("span", { class: "gm-ic" }, ICONS[it.type]),
      el("div", { class: "gm-titles" }, el("small", {}, LABELS[it.type]), el("h3", {}, it.title || LABELS[it.type])),
      el("button", { class: "icon-btn", type: "button", "aria-label": "Close", onclick: () => dlg.close() }, "✕"),
    ),
    giftBody(it),
  );
  // removing the dialog also stops any audio / video / embed that is playing
  dlg.addEventListener("close", () => dlg.remove());
  dlg.addEventListener("click", (e) => e.target === dlg && dlg.close());
  document.body.append(dlg);
  dlg.showModal();
}

/* ---------- one square tile: wrapped gift -> unwrapped preview ---------- */
function tilePreview(it) {
  const title = it.title || LABELS[it.type];

  if ((it.type === "photo" || it.type === "drawing") && it.key) {
    return [
      el("span", { class: "t-cover", style: `background-image:url("${mediaUrl(it.key)}")` }),
      el("span", { class: "t-shade" }),
      el("span", { class: "t-foot" }, el("b", {}, title), el("small", {}, "Tap to view")),
    ];
  }

  const sub =
    {
      note: it.text,
      coupon: it.promise,
      place: it.place,
      song: "A song for you",
      video: "Tap to watch",
      voice: "Tap to listen",
    }[it.type] || "Tap to open";

  return [
    el("span", { class: "t-ic" }, ICONS[it.type]),
    el("b", { class: "t-title" }, title),
    el("span", { class: "t-sub" }, sub),
    el("small", { class: "t-type" }, LABELS[it.type]),
  ];
}

function buildTile(it, index, onUnwrap) {
  const tile = el("button", { class: `tile wrapped ${TINTS[index % TINTS.length]}`, type: "button" });
  tile.style.setProperty("--i", index);

  tile.append(
    el("span", { class: "ribbon h" }),
    el("span", { class: "ribbon v" }),
    el("span", { class: "knot" }, "🎁"),
    el("span", { class: "pill" }, `${pad2(index + 1)} · Tap to unwrap`),
  );

  const unwrap = () => {
    if (!tile.classList.contains("wrapped")) return false;
    tile.classList.replace("wrapped", "opened");
    tile.classList.add("pop");
    tile.replaceChildren(...tilePreview(it));
    onUnwrap();
    return true;
  };

  tile.addEventListener("click", () => {
    const justUnwrapped = unwrap();
    // let the unwrap animation play a moment before the popup appears
    setTimeout(() => openGift(it), justUnwrapped && !REDUCED_MOTION ? 420 : 0);
  });
  tile.unwrap = unwrap;
  return tile;
}

/* ---------- the letter card ---------- */
function buildLetter(box) {
  return el(
    "article",
    { class: "letter" },
    el("small", { class: "eyebrow" }, "A drawer for"),
    el("h2", { class: "to" }, box.to_name),
    el("hr"),
    el("h3", { class: "ltitle" }, box.title),
    box.letter ? el("p", { class: "ltext" }, box.letter) : null,
    el("p", { class: "from" }, el("span", {}), `sent with care by ${box.from_name}`),
  );
}

/* ---------- goodies section ---------- */
function buildGoodies(box) {
  const total = box.items.length;
  let opened = 0;

  const counter = el("span", { class: "counter" }, `0 / ${total} opened`);
  const all = el("button", { class: "btn ghost small", type: "button" }, "✨ Unwrap all");

  const onUnwrap = () => {
    opened += 1;
    counter.textContent = `${opened} / ${total} opened`;
    all.hidden = opened === total;
  };
  const tiles = box.items.map((it, i) => buildTile(it, i, onUnwrap));

  all.addEventListener("click", () =>
    tiles.forEach((t, i) => setTimeout(() => t.unwrap(), REDUCED_MOTION ? 0 : i * 140)),
  );

  return el(
    "section",
    { class: "goodies" },
    el(
      "div",
      { class: "goodies-head" },
      el(
        "div",
        {},
        el("small", { class: "eyebrow" }, "Your goodies have arrived"),
        el("h2", {}, "Inside your drawer"),
        el("p", { class: "muted" }, "Open the surprises in any order. Each one was chosen for you."),
      ),
      el("div", { class: "goodies-tools" }, counter, all),
    ),
    el("div", { class: "tiles" }, tiles),
  );
}

/* ---------- the envelope + opening animation ---------- */
function buildEnvelope(box, onDone) {
  const scene = el("div", { class: "scene" });
  const env = el(
    "button",
    { class: "env", type: "button", "aria-label": `Open the drawer for ${box.to_name}` },
    el("span", { class: "env-body" }),
    el("span", { class: "env-flap" }),
    el(
      "span",
      { class: "env-card" },
      el("small", {}, "For"),
      el("b", {}, box.to_name),
      el("small", {}, `from ${box.from_name}`),
    ),
    el("span", { class: "env-seal" }, "✉"),
  );
  const hint = el("p", { class: "hint" }, "Tap the envelope to open");
  scene.append(env, hint);

  /* little goodie chips that pop out of the envelope in an arc */
  const burst = () => {
    const icons = box.items.slice(0, 7).map((it) => ICONS[it.type]);
    const n = icons.length;
    const rx = Math.min(scene.clientWidth * 0.52, 250);
    const ry = 120;
    icons.forEach((icon, i) => {
      const a = n === 1 ? Math.PI / 2 : Math.PI - (i * Math.PI) / (n - 1); // left -> right
      const dx = Math.cos(a) * rx;
      const dy = -Math.sin(a) * ry - 30;
      const rot = (i % 2 ? 1 : -1) * (6 + (i % 3) * 3);
      const chip = el("span", { class: `chip ${TINTS[i % TINTS.length]}` }, icon);
      scene.append(chip);
      chip.animate(
        [
          { transform: "translate(-50%,-50%) scale(.2)", opacity: 0 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${rot}deg) scale(1.08)`, opacity: 1, offset: 0.7 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${rot}deg) scale(1)`, opacity: 1 },
        ],
        { duration: 900, delay: 250 + i * 70, easing: "cubic-bezier(.2,.9,.3,1.2)", fill: "both" },
      );
    });
  };

  let started = false;
  const open = () => {
    if (started) return;
    started = true;
    hint.classList.add("off");
    if (REDUCED_MOTION) return onDone();
    env.classList.add("open");
    burst();
    setTimeout(() => scene.classList.add("leaving"), 1900);
    setTimeout(onDone, 2350);
  };
  env.addEventListener("click", open);
  return scene;
}

/* ---------- public entry point ---------- */
function renderBox(box, root, { skipEnvelope = false, cta = false } = {}) {
  root.replaceChildren();

  const content = el("div", { class: "reveal" }, buildLetter(box), buildGoodies(box));
  const showContent = () => {
    root.replaceChildren(content);
    if (cta)
      content.append(
        el("p", { class: "cta" }, el("a", { class: "btn ghost small", href: "index.html" }, "Make a drawer of your own")),
      );
  };

  if (skipEnvelope) showContent();
  else root.append(buildEnvelope(box, showContent));
}