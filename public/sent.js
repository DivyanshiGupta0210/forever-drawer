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
  const days = CONFIG.expiry_days || 60;
  for (const b of boxes) {
    const expiresAt = b.expires_at
      ? new Date(b.expires_at)
      : new Date(new Date(b.created_at).getTime() + days * 864e5);
    const daysLeft = Math.ceil((expiresAt - Date.now()) / 864e5);
    const expired = daysLeft <= 0;
    const status = expired ? "Expired" : daysLeft === 1 ? "Expires tomorrow" : `${daysLeft} days left`;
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
            `To ${b.to_name} · ${b.item_count} goodies · ${new Date(b.created_at).toLocaleDateString()} · ${status}`,
          ),
        ),
        el(
          "button",
          {
            class: "btn small ghost",
            disabled: expired,
            onclick: async () => {
              await copyText(boxLink(b.id));
              toast("Link copied");
              api(`/boxes/${b.id}/shared`, { method: "POST" }).catch(() => {});
            },
          },
          "Copy link",
        ),
        expired
          ? el("span", { class: "muted", style: "font-size:13px" }, "Expired")
          : el("a", { class: "btn small", href: boxLink(b.id), target: "_blank" }, "Open"),
      ),
    );
  }
});
