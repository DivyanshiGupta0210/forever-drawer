boot();
const g = $("#goodies");
for (const t of Object.keys(ICONS))
  g.append(
    el(
      "div",
      { class: "card", style: "padding:18px" },
      el("div", { style: "font-size:30px" }, ICONS[t]),
      el("b", {}, LABELS[t]),
    ),
  );
