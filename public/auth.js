let mode = "login";
const next = new URLSearchParams(location.search).get("next");
const dest = () => (location.href = next && /^[\w-]+(\.html)?$/.test(next) ? next : "create.html");
function setMode(m) {
  mode = m;
  $("#t-login").classList.toggle("on", m === "login");
  $("#t-signup").classList.toggle("on", m === "signup");
  $("#nm").hidden = m === "login";
  $("#go").textContent = m === "login" ? "Log in" : "Create account";
  $("#ttl").textContent = m === "login" ? "Welcome back" : "Join Forever Drawer";
  $("#pw").autocomplete = m === "login" ? "current-password" : "new-password";
}
$("#t-login").onclick = () => setMode("login");
$("#t-signup").onclick = () => setMode("signup");
$("#f").onsubmit = async (e) => {
  e.preventDefault();
  $("#err").textContent = "";
  try {
    await api("/auth/" + mode, {
      method: "POST",
      body: { name: $("#name").value, email: $("#email").value, password: $("#pw").value },
    });
    dest();
  } catch (x) {
    $("#err").textContent = x.message;
  }
};
boot().then(() => {
  if (ME) return dest();
  if (!CONFIG.google_client_id) return;
  $("#gwrap").hidden = false;
  const s = document.createElement("script");
  s.src = "https://accounts.google.com/gsi/client";
  s.async = true;
  s.onload = () => {
    google.accounts.id.initialize({
      client_id: CONFIG.google_client_id,
      callback: async (r) => {
        try {
          await api("/auth/google", { method: "POST", body: { credential: r.credential } });
          dest();
        } catch (x) {
          $("#err").textContent = x.message;
        }
      },
    });
    google.accounts.id.renderButton($("#gbtn"), {
      theme: "outline",
      size: "large",
      shape: "pill",
      text: "continue_with",
    });
  };
  document.head.append(s);
});
