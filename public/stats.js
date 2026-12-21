boot().then(async () => {
  const d = await api("/stats");
  const m = {
    users: "People signed up",
    logins: "Total log-ins",
    boxes_created: "Drawers made",
    links_shared: "Links shared",
  };
  for (const k in m) $("#s").append(el("div", { class: "card statbox" }, el("b", {}, String(d[k])), m[k]));
});
