boot().then(async () => {
  const id = new URLSearchParams(location.search).get("id") || "";
  const root = $("#root");
  try {
    const box = await api("/boxes/" + encodeURIComponent(id));
    document.title = `${box.title} — a drawer from ${box.from_name}`;
    renderBox(box, root, { cta: true });
  } catch (e) {
    const expired = e.status === 410;
    root.replaceChildren(
      el(
        "div",
        { class: "card", style: "max-width:420px;text-align:center" },
        el("div", { style: "font-size:44px" }, expired ? "⏳" : "🔍"),
        el("h2", {}, expired ? "This drawer has expired" : "Drawer not found"),
        el(
          "p",
          { class: "muted" },
          expired
            ? "Drawers stay open for a limited time and then are deleted. Ask the sender to make you a new one."
            : "Check that the link is complete.",
        ),
      ),
    );
  }
});