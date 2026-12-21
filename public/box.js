boot().then(async () => {
  const id = new URLSearchParams(location.search).get("id") || "";
  const root = $("#root");
  try {
    const box = await api("/boxes/" + encodeURIComponent(id));
    document.title = `${box.title} — a drawer from ${box.from_name}`;
    renderBox(box, root);
    root.append(
      el(
        "p",
        { style: "margin-top:40px" },
        el("a", { class: "btn ghost small", href: "index.html" }, "Make a drawer of your own"),
      ),
    );
  } catch (e) {
    root.replaceChildren(
      el(
        "div",
        { class: "card", style: "max-width:420px;text-align:center" },
        el("h2", {}, "Drawer not found"),
        el("p", { class: "muted" }, "Check that the link is complete."),
      ),
    );
  }
});
