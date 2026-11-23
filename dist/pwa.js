"use strict";
window.RTPWA = (() => {
  let installPrompt = null;
  let applyingUpdate = false;
  let registration = null;
  const installed = () =>
    matchMedia("(display-mode: standalone)").matches ||
    navigator.standalone === true;
  function explain(title, message) {
    const panel = document.getElementById("dialog");
    const body = document.getElementById("dialog-body");
    // Keep an open form intact.
    if (panel.open) {
      window.alert(message);
      return;
    }
    body.replaceChildren();
    const head = document.createElement("div");
    head.className = "dialog-head";
    const h = document.createElement("h2");
    h.id = "dialog-title";
    h.textContent = title;
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Tutup";
    close.onclick = () => panel.close();
    head.append(h, close);
    const p = document.createElement("p");
    p.textContent = message;
    p.style.lineHeight = "1.7";
    body.append(head, p);
    panel.showModal();
  }
  async function install() {
    if (installed())
      return explain(
        "Aplikasi sudah terpasang",
        "RT Manager sudah dibuka dalam mode aplikasi.",
      );
    if (installPrompt) {
      const prompt = installPrompt;
      installPrompt = null;
      await prompt.prompt();
      await prompt.userChoice;
      return;
    }
    const ios =
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    explain(
      "Pasang RT Manager",
      ios
        ? "Buka alamat RT Manager di Safari. Ketuk Bagikan, pilih Tambahkan ke Layar Utama, lalu Tambah. Ikon RT Manager akan tersedia di layar utama."
        : "Buka menu browser, lalu pilih Instal aplikasi atau Tambahkan ke layar utama. Bila pilihan belum muncul, muat ulang setelah koneksi tersedia atau buka melalui Chrome atau Edge yang mendukung pemasangan aplikasi.",
    );
  }
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installPrompt = e;
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
  });
  function connectivity() {
    const banner = document.getElementById("connection-status");
    banner.hidden = navigator.onLine;
    banner.textContent =
      "Sedang offline · Sambungkan internet untuk memuat dan menyimpan data.";
  }
  function offerUpdate(worker) {
    if (!worker || !navigator.serviceWorker.controller) return;
    const banner = document.getElementById("pwa-update");
    banner.replaceChildren();
    const label = document.createElement("span");
    label.textContent = "Versi baru RT Manager tersedia.";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Perbarui";
    button.onclick = () => {
      if (
        document.querySelector("dialog[open] form") ||
        document.querySelector("#page form") ||
        [...document.querySelectorAll("#login-form input")].some(
          (input) => input.value,
        )
      ) {
        label.textContent =
          "Selesaikan formulir dan kembali ke beranda sebelum memperbarui.";
        return;
      }
      if (!navigator.onLine) {
        label.textContent = "Sambungkan internet untuk memperbarui aplikasi.";
        return;
      }
      applyingUpdate = true;
      button.disabled = true;
      worker.postMessage({ type: "SKIP_WAITING" });
    };
    banner.append(label, button);
    banner.hidden = false;
  }
  window.addEventListener("online", connectivity);
  window.addEventListener("offline", connectivity);
  window.addEventListener("load", async () => {
    connectivity();
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (applyingUpdate) location.reload();
    });
    try {
      registration = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      });
      offerUpdate(registration.waiting);
      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        if (worker)
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed") offerUpdate(registration.waiting);
          });
      });
    } catch (error) {
      console.warn("Pemasangan cache aplikasi belum berhasil.", error);
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (
      document.visibilityState === "visible" &&
      navigator.onLine &&
      registration
    )
      registration.update().catch(() => {});
  });
  return { install };
})();
