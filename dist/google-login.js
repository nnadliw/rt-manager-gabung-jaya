"use strict";
window.RTGoogle = (() => {
  let scriptPromise,
    initialized = false,
    context = null;
  async function mount(container, { api, onSuccess, link = false }) {
    container.textContent = "Menyiapkan login Google…";
    try {
      const config = await api({ action: "auth.config" });
      if (!container.isConnected) return;
      if (!config.clientId) {
        container.textContent =
          "Login Google belum diaktifkan. Gunakan kode email di bawah.";
        return;
      }
      if (!scriptPromise)
        scriptPromise = new Promise((resolve, reject) => {
          const s = document.createElement("script");
          s.src = "https://accounts.google.com/gsi/client";
          s.async = true;
          s.onload = resolve;
          s.onerror = () => {
            scriptPromise = null;
            reject(Error("Google tidak dapat dimuat. Gunakan kode email."));
          };
          document.head.append(s);
        });
      await scriptPromise;
      if (!container.isConnected) return;
      context = { api, onSuccess, link, container };
      // A fresh nonce is needed each time the login panel is recreated.
      google.accounts.id.initialize({
        client_id: config.clientId,
        nonce: config.nonce,
        auto_select: false,
        ux_mode: "popup",
        callback: async (response) => {
          const c = context;
          if (!c?.container.isConnected) return;
          const message = document.getElementById("google-message");
          if (message) message.textContent = "Memeriksa akun Google…";
          try {
            await c.api({
              action: "auth.google",
              credential: response.credential,
              link: c.link,
            });
            await c.onSuccess();
          } catch (error) {
            if (message) message.textContent = error.message;
          }
        },
      });
      initialized = true;
      container.replaceChildren();
      google.accounts.id.renderButton(container, {
        type: "standard",
        theme: "outline",
        size: "large",
        text: link ? "continue_with" : "signin_with",
        shape: "pill",
        width: Math.min(360, Math.max(240, container.clientWidth)),
        locale: "id",
      });
    } catch (error) {
      if (container.isConnected) container.textContent = error.message;
    }
  }
  function logout() {
    if (initialized) google.accounts.id.disableAutoSelect();
    context = null;
  }
  return { mount, logout };
})();
