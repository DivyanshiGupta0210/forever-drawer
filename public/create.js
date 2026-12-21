const state = { from_name: "", to_name: "", title: "", letter: "", items: [] };
let DRAFT_KEY = "fd_draft";
const GOODIE_HINT = {
  note: "Words from the heart",
  photo: "Upload or capture",
  video: "Upload or record",
  voice: "Upload or record",
  song: "Add a link",
  drawing: "Doodle something",
  place: "A spot that matters",
  coupon: "A promise to keep",
};
const COLORS = ["#12332E", "#14796B", "#F4A259", "#C0392B", "#3B5BDB", "#8E44AD"];

function saveDraft() {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(state));
  } catch {}
}
function loadDraft() {
  try {
    Object.assign(state, JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}"));
  } catch {}
}

boot({ requireLogin: true, requireTerms: true }).then((me) => {
  if (!me) return;
  DRAFT_KEY = "fd_draft_" + me.id;
  loadDraft();
  if (!state.from_name) state.from_name = me.name;
  $("#editor").hidden = false;
  for (const f of ["from_name", "to_name", "title", "letter"]) {
    const i = $("#" + f);
    i.value = state[f] || "";
    const c = $(`[data-for=${f}]`);
    const upd = () => (c.textContent = `${i.value.length}/${i.maxLength}`);
    upd();
    i.addEventListener("input", () => {
      state[f] = i.value;
      upd();
      saveDraft();
    });
  }
  for (const t of Object.keys(ICONS))
    $("#drawer").append(
      el(
        "button",
        { class: "goodie-btn", onclick: () => openItem(t) },
        el("span", { class: "ic" }, ICONS[t]),
        el("b", {}, LABELS[t]),
        el("small", {}, GOODIE_HINT[t]),
      ),
    );
  renderItems();
  $("#prev").onclick = preview;
  $("#send").onclick = send;
});

/* ---------- items list ---------- */
function renderItems() {
  const box = $("#items");
  box.replaceChildren();
  $("#cnt").textContent = `(${state.items.length}/${CONFIG.max_items})`;
  if (!state.items.length)
    box.append(
      el(
        "div",
        { class: "card dashed muted", style: "padding:16px" },
        "Nothing here yet. Tap a goodie above to add it.",
      ),
    );
  state.items.forEach((it, i) => {
    const sub = it.text || it.promise || it.place || it.link || it.caption || "";
    box.append(
      el(
        "div",
        { class: "item-row" },
        el("span", { class: "ic" }, ICONS[it.type]),
        el(
          "div",
          { class: "meta" },
          el("b", {}, it.title || LABELS[it.type]),
          el("small", {}, sub || LABELS[it.type]),
        ),
        el(
          "button",
          { class: "icon-btn", title: "Move up", disabled: i === 0, onclick: () => move(i, -1) },
          "↑",
        ),
        el(
          "button",
          {
            class: "icon-btn",
            title: "Move down",
            disabled: i === state.items.length - 1,
            onclick: () => move(i, 1),
          },
          "↓",
        ),
        el("button", { class: "icon-btn", title: "Edit", onclick: () => openItem(it.type, i) }, "✎"),
        el(
          "button",
          {
            class: "icon-btn danger",
            title: "Delete",
            onclick: () => {
              state.items.splice(i, 1);
              saveDraft();
              renderItems();
            },
          },
          "✕",
        ),
      ),
    );
  });
}
function move(i, d) {
  const j = i + d;
  [state.items[i], state.items[j]] = [state.items[j], state.items[i]];
  saveDraft();
  renderItems();
}

/* ---------- uploads ---------- */
async function uploadBlob(blob, kind) {
  const ct = (blob.type || "").split(";")[0];
  const r = await api("/upload-url", { method: "POST", body: { kind, content_type: ct, size: blob.size } });
  const put = await fetch(withApi(r.upload_url), {
    method: "PUT",
    headers: r.headers,
    body: blob,
    credentials: API_ORIGIN ? "include" : "same-origin",
  });
  if (!put.ok) throw new Error("Upload failed. Please try again.");
  return r.key;
}

function mediaPicker(kind, existingKey, cleanups) {
  let blob = null,
    stream = null,
    rec = null;
  const prev = el("div", { class: "media-prev" });
  const info = el(
    "div",
    { class: "muted", style: "font-size:13px;margin-top:6px" },
    `Max ${CONFIG.max_mb[kind]} MB`,
  );
  const show = (src) => {
    prev.replaceChildren(
      kind === "image"
        ? el("img", { src })
        : el(kind === "video" ? "video" : "audio", { src, controls: true, playsinline: true }),
    );
  };
  if (existingKey) show(mediaUrl(existingKey));
  const stopStream = () => {
    stream && stream.getTracks().forEach((t) => t.stop());
    stream = null;
  };
  cleanups.push(stopStream);
  const file = el("input", { type: "file", accept: kind + "/*" });
  file.onchange = () => {
    stopStream();
    blob = file.files[0] || null;
    if (blob) show(URL.createObjectURL(blob));
  };
  const ctrl = el("div", { style: "display:flex;gap:8px;margin-top:10px;flex-wrap:wrap" });
  const label = { image: "📷 Take a photo", video: "🔴 Record a video", audio: "🔴 Record a voice note" }[
    kind
  ];
  const startBtn = el("button", { class: "btn ghost small", type: "button" }, label);
  startBtn.onclick = async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia(
        kind === "audio"
          ? { audio: true }
          : kind === "video"
            ? { video: true, audio: true }
            : { video: { facingMode: "user" } },
      );
    } catch {
      info.textContent =
        "Couldn't access your camera or microphone. Check your browser permissions, or upload a file instead.";
      return;
    }
    startBtn.hidden = true;
    const live = kind === "audio" ? null : el("video", { autoplay: true, muted: true, playsinline: true });
    if (live) {
      live.srcObject = stream;
      live.muted = true;
      prev.replaceChildren(live);
    } else prev.replaceChildren(el("div", { class: "muted" }, "🎙️ Recording…"));
    const stop = el(
      "button",
      { class: "btn small", type: "button" },
      kind === "image" ? "📸 Snap" : "⏹ Stop",
    );
    ctrl.append(stop);
    const finish = (b) => {
      blob = b;
      stopStream();
      stop.remove();
      startBtn.hidden = false;
      show(URL.createObjectURL(b));
    };
    if (kind === "image") {
      stop.onclick = () => {
        const c = el("canvas");
        c.width = live.videoWidth;
        c.height = live.videoHeight;
        c.getContext("2d").drawImage(live, 0, 0);
        c.toBlob(finish, "image/jpeg", 0.9);
      };
    } else {
      const chunks = [];
      rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => finish(new Blob(chunks, { type: rec.mimeType }));
      rec.start();
      stop.onclick = () => rec.stop();
    }
  };
  ctrl.append(startBtn);
  return {
    node: el("div", {}, el("label", {}, "Upload a file"), file, ctrl, prev, info),
    async collect() {
      if (blob) return { key: await uploadBlob(blob, kind) };
      if (existingKey) return { key: existingKey };
      throw new Error("Please add a file first");
    },
  };
}

function drawingPad(existingKey, cleanups) {
  const cv = el("canvas", { class: "draw", width: 800, height: 500 });
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 800, 500);
  ctx.lineCap = ctx.lineJoin = "round";
  let color = COLORS[0],
    size = 6,
    drawing = false,
    dirty = false;
  const undo = [];
  if (existingKey) {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => ctx.drawImage(im, 0, 0, 800, 500);
    im.src = mediaUrl(existingKey);
  }
  const pos = (e) => {
    const r = cv.getBoundingClientRect();
    return [((e.clientX - r.left) * 800) / r.width, ((e.clientY - r.top) * 500) / r.height];
  };
  cv.onpointerdown = (e) => {
    cv.setPointerCapture(e.pointerId);
    undo.push(ctx.getImageData(0, 0, 800, 500));
    if (undo.length > 20) undo.shift();
    drawing = dirty = true;
    const [x, y] = pos(e);
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.01, y + 0.01);
    ctx.stroke();
  };
  cv.onpointermove = (e) => {
    if (!drawing) return;
    const [x, y] = pos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };
  cv.onpointerup = cv.onpointercancel = () => (drawing = false);
  const sizes = el(
    "div",
    { class: "seg" },
    [
      ["Thin", 3],
      ["Medium", 6],
      ["Thick", 14],
    ].map(([name, value]) =>
      el(
        "button",
        {
          type: "button",
          class: value === size ? "on" : "",
          onclick: (e) => {
            size = value;
            $$("button", sizes).forEach((b) => b.classList.remove("on"));
            e.target.classList.add("on");
          },
        },
        name,
      ),
    ),
  );
  const sw = el(
    "div",
    { class: "swatches" },
    COLORS.map((c, i) =>
      el("div", {
        class: "sw" + (i ? "" : " on"),
        style: `background:${c}`,
        onclick: (e) => {
          color = c;
          $$(".sw", sw).forEach((s) => s.classList.remove("on"));
          e.target.classList.add("on");
        },
      }),
    ),
    sizes,
    el(
      "button",
      {
        class: "btn ghost small",
        type: "button",
        onclick: () => undo.length && ctx.putImageData(undo.pop(), 0, 0),
      },
      "Undo",
    ),
    el(
      "button",
      {
        class: "btn ghost small",
        type: "button",
        onclick: () => {
          undo.push(ctx.getImageData(0, 0, 800, 500));
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, 800, 500);
          dirty = true;
        },
      },
      "Clear",
    ),
  );
  return {
    node: el("div", {}, cv, sw),
    async collect() {
      if (!dirty && existingKey) return { key: existingKey };
      const blob = await new Promise((r) => cv.toBlob(r, "image/png"));
      if (!blob) throw new Error("Couldn't save the drawing");
      return { key: await uploadBlob(blob, "image") };
    },
  };
}

/* ---------- item dialog ---------- */
const text = (id, label, val, ph = "", max = 300) => ({
  id,
  node: [
    el("label", {}, label),
    el("input", { type: "text", id, value: val || "", placeholder: ph, maxlength: max }),
  ],
});
function openItem(type, idx) {
  const ex = idx != null ? state.items[idx] : {};
  const cleanups = [];
  const parts = [];
  let collect;
  const area = (id, label, val, ph, max) => [
    el("label", {}, label),
    el("textarea", { id, maxlength: max }, val || ""),
  ];
  const caption = () => area("caption", "A little caption (optional)", ex.caption, "", 500);
  if (type === "note") {
    parts.push(...area("text", "Your note", ex.text, "Write something they can keep…", 2000));
    collect = () => ({ text: $("#text", dlg).value.trim() });
  }
  if (["photo", "video", "voice"].includes(type)) {
    const kind = { photo: "image", video: "video", voice: "audio" }[type];
    const mp = mediaPicker(kind, ex.key, cleanups);
    parts.push(mp.node, ...caption());
    collect = async () => ({ ...(await mp.collect()), caption: $("#caption", dlg).value.trim() });
  }
  if (type === "drawing") {
    const dp = drawingPad(ex.key, cleanups);
    parts.push(dp.node, ...caption());
    collect = async () => ({ ...(await dp.collect()), caption: $("#caption", dlg).value.trim() });
  }
  if (type === "song") {
    parts.push(
      text("link", "Song link (YouTube, Spotify, etc.)", ex.link, "https://…", 500).node,
      ...caption(),
    );
    collect = () => ({ link: $("#link", dlg).value.trim(), caption: $("#caption", dlg).value.trim() });
  }
  if (type === "place") {
    parts.push(
      text("place", "Place name", ex.place, "Where is it?", 200).node,
      text("address", "Address (optional)", ex.address, "", 300).node,
      text("link", "Map link (optional)", ex.link, "https://…", 500).node,
      ...caption(),
    );
    collect = () => ({
      place: $("#place", dlg).value.trim(),
      address: $("#address", dlg).value.trim(),
      link: $("#link", dlg).value.trim(),
      caption: $("#caption", dlg).value.trim(),
    });
  }
  if (type === "coupon") {
    parts.push(
      text("promise", "I promise to…", ex.promise, "e.g. cook your favourite dinner", 300).node,
      text("fine_print", "Fine print (optional)", ex.fine_print, "e.g. valid forever, no expiry", 300).node,
    );
    collect = () => ({
      promise: $("#promise", dlg).value.trim(),
      fine_print: $("#fine_print", dlg).value.trim(),
    });
  }

  const err = el("div", { class: "err" });
  const save = el("button", { class: "btn" }, idx != null ? "Save changes" : "Add to drawer");
  const cancel = el("button", { class: "btn ghost", onclick: () => dlg.close() }, "Cancel");
  const dlg = el(
    "dialog",
    {},
    el(
      "div",
      { class: "body" },
      el("h2", {}, `${ICONS[type]} ${LABELS[type]}`),
      el("label", {}, "Title (shown on the box)"),
      el("input", {
        type: "text",
        id: "ititle",
        maxlength: 80,
        value: ex.title || "",
        placeholder: LABELS[type],
      }),
      parts,
      err,
    ),
    el("div", { class: "foot" }, cancel, save),
  );
  dlg.addEventListener("close", () => {
    cleanups.forEach((f) => f());
    dlg.remove();
  });
  save.onclick = async () => {
    err.textContent = "";
    save.disabled = true;
    const old = save.textContent;
    save.textContent = "Saving…";
    try {
      const data = await collect();
      if (type === "note" && !data.text) throw new Error("Write your note first");
      if (type === "song" && !data.link) throw new Error("Add a song link");
      if (type === "place" && !data.place) throw new Error("Add the place name");
      if (type === "coupon" && !data.promise) throw new Error("Write your promise");
      const item = { type, title: $("#ititle", dlg).value.trim(), ...data };
      if (idx != null) state.items[idx] = item;
      else {
        if (state.items.length >= CONFIG.max_items)
          throw new Error(`A drawer holds up to ${CONFIG.max_items} goodies`);
        state.items.push(item);
      }
      saveDraft();
      renderItems();
      dlg.close();
    } catch (e) {
      err.textContent = e.message;
      save.disabled = false;
      save.textContent = old;
    }
  };
  document.body.append(dlg);
  dlg.showModal();
}

/* ---------- preview + send ---------- */
function checkReady() {
  if (!state.from_name.trim() || !state.to_name.trim() || !state.title.trim())
    return "Fill in who it's from, who it's for, and a title.";
  if (!state.items.length) return "Add at least one goodie to the drawer.";
  return "";
}
function preview() {
  const m = checkReady();
  $("#err").textContent = m;
  if (m) return;
  const root = el("div", { class: "stage", style: "min-height:0;padding:10px 0" });
  const dlg = el(
    "dialog",
    { class: "wide" },
    el("div", { class: "body", style: "background:var(--bg);max-height:80vh;overflow:auto" }, root),
    el("div", { class: "foot" }, el("button", { class: "btn", onclick: () => dlg.close() }, "Close preview")),
  );
  dlg.addEventListener("close", () => dlg.remove());
  renderBox({ ...state, items: state.items.map((i) => ({ ...i })) }, root);
  document.body.append(dlg);
  dlg.showModal();
}
async function send() {
  const m = checkReady();
  $("#err").textContent = m;
  if (m) return;
  const btn = $("#send");
  btn.disabled = true;
  btn.textContent = "Sending…";
  try {
    const { id } = await api("/boxes", { method: "POST", body: { ...state, items: state.items } });
    localStorage.removeItem(DRAFT_KEY);
    showDone(id);
  } catch (e) {
    $("#err").textContent = e.message;
    btn.disabled = false;
    btn.textContent = "Send your Forever Drawer ✉️";
  }
}
function showDone(id) {
  const link = boxLink(id);
  $("#editor").hidden = true;
  const d = $("#done");
  d.hidden = false;
  const copy = el("button", { class: "btn amber" }, "Copy link");
  copy.onclick = async () => {
    await copyText(link);
    toast("Link copied");
    api(`/boxes/${id}/shared`, { method: "POST" }).catch(() => {});
  };
  d.append(
    el(
      "div",
      { class: "card", style: "max-width:560px;margin:40px auto;text-align:center" },
      el("div", { style: "font-size:52px" }, "💌"),
      el("h1", { style: "font-size:2.2rem" }, "Your drawer is ready!"),
      el(
        "p",
        { class: "muted" },
        `Send this private link to your person. They can open it on any device for the next ${CONFIG.expiry_days || 60} days. It's also saved in your Sent page.`,
      ),
      el("input", { type: "text", readonly: true, value: link, onclick: (e) => e.target.select() }),
      el(
        "div",
        { style: "display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px" },
        copy,
        el("a", { class: "btn ghost", href: boxLink(id), target: "_blank" }, "Open the drawer"),
        el("a", { class: "btn ghost", href: "create.html" }, "Make another drawer"),
      ),
    ),
  );
}