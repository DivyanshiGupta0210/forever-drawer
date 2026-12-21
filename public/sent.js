boot({ requireLogin: true, requireTerms: true }).then(async (me) => {
  if (!me) return;
  const { boxes } = await api("/sent");
  const l = $("#list");
  if (!boxes.length)
    return l.append(
      el(
        "div",
        { class: "card dashed" },
        "Nothing sent yet. ",
        el("a", { href: "create.html" }, "Make your first drawer."),
      ),
    );
  for (const b of boxes) {
    l.append(
      el(
        "div",
        { class: "item-row", style: "padding:16px" },
        el("span", { class: "ic" }, "💌"),
        el(
          "div",
          { class: "meta" },
          el("b", {}, b.title),
          el(
            "small",
            {},
            `To ${b.to_name} · ${b.item_count} goodies · ${new Date(b.created_at).toLocaleDateString()}`,
          ),
        ),
        el(
          "button",
          {
            class: "btn small ghost",
            onclick: async () => {
              await copyText(boxLink(b.id));
              toast("Link copied");
              api(`/boxes/${b.id}/shared`, { method: "POST" }).catch(() => {});
            },
          },
          "Copy link",
        ),
        el("a", { class: "btn small", href: boxLink(b.id), target: "_blank" }, "Open"),
      ),
    );
  }
});
