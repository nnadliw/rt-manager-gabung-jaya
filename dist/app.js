"use strict";
const $ = (id) => document.getElementById(id);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const money = (n) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n || 0);
const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" }).format(
    new Date(),
  );
const monthLabel = (m) =>
  m
    ? new Date(m + "-01T12:00:00").toLocaleDateString("id-ID", {
        month: "long",
        year: "numeric",
      })
    : "—";
const dateLabel = (d) =>
  d
    ? new Date(d.slice(0, 10) + "T12:00:00").toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "—";
const demo = new URLSearchParams(location.search).get("demo") === "1";
let state,
  route = location.hash.slice(1) || "dashboard",
  filter = "",
  toastTimer;
const titles = {
  dashboard: "Beranda",
  more: "Menu",
  account: "Akun saya",
  finance: "Keuangan",
  cash: "Saldo kas RT",
  services: "Layanan",
  KK: "Kartu keluarga",
  Warga: "Data warga",
  iuran: "Iuran keluarga",
  Transaksi: "Kas & transaksi",
  Dompet: "Dompet kas",
  Tarif: "Tarif iuran",
  Surat: "Layanan surat",
  Info: "Kabar & info RT",
  Laporan: "Laporan warga",
  Aset: "Inventaris RT",
  Pinjaman: "Peminjaman aset",
  Ronda: "Jadwal ronda",
  Tamu: "Buku tamu",
  Akun: "Akun & undangan",
  Pengaturan: "Pengaturan RT",
  audit: "Riwayat aktivitas",
};
const descriptions = {
  dashboard: "Kabar lingkungan dan administrasi dalam satu tempat.",
  KK: "Kelola keluarga dan alamat tempat tinggal.",
  Warga: "Data anggota keluarga di lingkungan RT.",
  iuran: "Pantau pembayaran dan kewajiban iuran keluarga.",
  Transaksi: "Catatan pemasukan dan pengeluaran setiap dompet kas.",
  Surat: "Ajukan, periksa, dan terbitkan surat warga.",
  Info: "Pengumuman, agenda, tata tertib, dan struktur pengurus.",
  Laporan: "Sampaikan dan tindak lanjuti kebutuhan lingkungan.",
  Pengaturan: "Identitas RT dan format surat yang digunakan bersama.",
};
function toast(message) {
  $("toast").textContent = message;
  $("toast").style.display = "block";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").style.display = "none"), 5000);
}
function badge(value) {
  return (
    '<span class="badge ' +
    ([
      "Diajukan",
      "Perbaikan",
      "Masuk",
      "Diproses",
      "Belum lunas",
      "Draf",
      "Dipinjam",
    ].includes(value)
      ? "warn"
      : ["Batal", "Ditolak", "Dicabut", "Nonaktif"].includes(value)
        ? "red"
        : "") +
    '">' +
    esc(value) +
    "</span>"
  );
}
function button(label, action, id = "", table = "", css = "") {
  return (
    '<button type="button" class="' +
    css +
    '" data-action="' +
    action +
    '" data-id="' +
    esc(id) +
    '" data-table="' +
    esc(table) +
    '">' +
    esc(label) +
    "</button>"
  );
}
function allowed(group) {
  return group.includes(state.me.role);
}
function name(table, id) {
  return state[table]?.find((x) => x.id === id)?.nama || id || "—";
}
const scriptLoads = {};
function loadScript(src) {
  if (!scriptLoads[src])
    scriptLoads[src] = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.onload = resolve;
      script.onerror = () => {
        delete scriptLoads[src];
        script.remove();
        reject(
          new Error(
            "Berkas aplikasi gagal dimuat. Periksa koneksi lalu coba lagi.",
          ),
        );
      };
      document.head.append(script);
    });
  return scriptLoads[src];
}
async function api(input) {
  if (demo) {
    await loadScript("views.js");
    await loadScript("demo.js");
    return RTDemo.api(input);
  }
  if (!navigator.onLine)
    throw new Error(
      "Koneksi terputus. Sambungkan internet lalu coba lagi. Isian Anda tetap tersedia.",
    );
  const res = await fetch("/api/rt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  let body;
  try {
    body = await res.json();
  } catch {
    throw new Error(
      "Koneksi backend belum tersedia. Periksa langkah pemasangan.",
    );
  }
  if (
    res.status === 401 &&
    !input.action.startsWith("auth.") &&
    (input.action !== "boot" || state)
  ) {
    closePanel(true);
    state = null;
    generation++;
    loadedGroups.clear();
    pendingGroups.clear();
    login("Sesi berakhir. Silakan masuk kembali.");
  }
  if (!res.ok || body.error) {
    const error = new Error(body.error || "Permintaan gagal.");
    error.status = res.status;
    throw error;
  }
  return body.data;
}
function dialog(title, body) {
  $("dialog-body").innerHTML =
    '<div class="dialog-head"><h2 id="dialog-title">' +
    esc(title) +
    "</h2>" +
    button("Tutup", "close") +
    "</div>" +
    body;
  formDirty = false;
  $("dialog").classList.toggle("full-form", body.includes("<form"));
  if (!$("dialog").open) $("dialog").showModal();
  $("dialog").scrollTop = 0;
  $("dialog-body").scrollTop = 0;
}
function canCreate(table) {
  if (
    ["KK", "Warga", "Info", "Aset", "Pinjaman", "Ronda", "Tamu"].includes(table)
  )
    return allowed(RTCore.managers);
  if (["Transaksi", "Tarif", "Dompet"].includes(table))
    return allowed(RTCore.finance);
  if (table === "Akun") return state.me.role === "admin";
  return ["Surat", "Laporan"].includes(table) && state.me.role !== "bendahara";
}
const iconPaths = {
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
  wallet:
    '<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 9h18m-5 4h5m-4 3h.01M7 5V3h10"/>',
  letter:
    '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6M8 13h8m-8 4h5"/>',
  people:
    '<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m1-16a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 4v2"/>',
  news: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8m-8 4h4m3 0h1m-8 3h8"/>',
  chat: '<path d="M21 11a8 8 0 0 1-8 8H7l-4 3V7a4 4 0 0 1 4-4h6a8 8 0 0 1 8 8Z"/><path d="M7 8h9m-9 4h6"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  refresh: '<path d="M20 7a9 9 0 1 0 1 8M20 3v5h-5"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  back: '<path d="m14 5-7 7 7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  install: '<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
  shield:
    '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z"/><path d="m8 12 3 3 5-6"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v5m10-5v5M3 11h18m-14 4h3m4 0h3"/>',
  box: '<path d="m12 3 9 5-9 5-9-5Z M3 8v10l9 5 9-5V8M12 13v10m-5-18 10 5"/>',
  settings:
    '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="18" r="2"/>',
  logout: '<path d="M9 4H4v16h5m5-13 5 5-5 5M8 12h11"/>',
};
function icon(name) {
  return (
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    (iconPaths[name] || iconPaths.grid) +
    "</svg>"
  );
}
function routeIcon(value) {
  return (
    {
      dashboard: "home",
      finance: "wallet",
      cash: "wallet",
      services: "grid",
      account: "people",
      KK: "people",
      Warga: "people",
      iuran: "wallet",
      Transaksi: "wallet",
      Dompet: "wallet",
      Tarif: "wallet",
      Surat: "letter",
      Info: "news",
      Laporan: "chat",
      Aset: "box",
      Pinjaman: "box",
      Ronda: "shield",
      Tamu: "people",
      Akun: "people",
      Pengaturan: "settings",
      audit: "calendar",
    }[value] || "grid"
  );
}
const routeGroups = {
  Warga: "people",
  KK: "people",
  finance: "money",
  iuran: "money",
  Transaksi: "money",
  Tarif: "money",
  Dompet: "money",
  cash: "money",
  Surat: "letters",
  Laporan: "reports",
  Info: "info",
  Ronda: "info",
  Aset: "assets",
  Pinjaman: "assets",
  Tamu: "guests",
  Akun: "accounts",
  Pengaturan: "settings",
  audit: "audit",
  dashboard: "home",
};
const pageMemory = {};
let loadedGroups = new Set(),
  pendingGroups = new Map(),
  generation = 0,
  paintVersion = 0,
  formDirty = false,
  savingForm = false;
function skeleton() {
  return '<div class="skeleton" role="status" aria-label="Memuat data"><span class="sr-only">Sedang mengambil data RT…</span><div class="sk sk-hero"></div><div class="sk-grid"><div class="sk"></div><div class="sk"></div></div><div class="sk sk-row"></div><div class="sk sk-row"></div></div>';
}
function mergeData(data) {
  const settings = data.Pengaturan;
  Object.assign(state, {
    ...data,
    Pengaturan: settings?.length
      ? [{ ...(state.Pengaturan[0] || {}), ...settings[0] }]
      : state.Pengaturan,
  });
}
async function ensureGroup(group, force = false) {
  if (!group || (!force && loadedGroups.has(group))) return;
  if (pendingGroups.has(group)) return pendingGroups.get(group);
  const token = generation;
  const pending = api({ action: "module", group }).then((data) => {
    if (token !== generation) return;
    mergeData(data);
    loadedGroups.add(group);
  });
  pendingGroups.set(group, pending);
  try {
    await pending;
  } finally {
    if (pendingGroups.get(group) === pending) pendingGroups.delete(group);
  }
}
async function refresh() {
  generation++;
  loadedGroups.clear();
  pendingGroups.clear();
  const boot = await api({ action: "boot" });
  state = { ...RTCore.empty(), audit: [], kas: [], ...boot };
  render();
  await loadPage();
}
function navItems() {
  const r = state.me.role;
  if (r === "warga")
    return [
      "dashboard",
      "iuran",
      "cash",
      "services",
      "Surat",
      "Laporan",
      "Info",
      "Ronda",
      "Aset",
      "Pinjaman",
      "account",
      "Warga",
      "KK",
    ];
  if (r === "bendahara")
    return [
      "dashboard",
      "finance",
      "iuran",
      "Transaksi",
      "Tarif",
      "Dompet",
      "Info",
      "account",
    ];
  return [
    "dashboard",
    "Warga",
    "KK",
    "finance",
    "iuran",
    "Transaksi",
    "Tarif",
    "Dompet",
    "services",
    "Surat",
    "Laporan",
    "Info",
    "Aset",
    "Pinjaman",
    "Ronda",
    "Tamu",
    "more",
    "account",
    ...(r === "admin" ? ["Akun", "audit"] : []),
    ...(["admin", "ketua"].includes(r) ? ["Pengaturan"] : []),
  ];
}
function primaryRoutes() {
  return state.me.role === "warga"
    ? ["dashboard", "iuran", "services", "Info", "account"]
    : state.me.role === "bendahara"
      ? ["dashboard", "finance", "Info", "account"]
      : ["dashboard", "Warga", "finance", "services", "more"];
}
function navParent(value) {
  if (["Surat", "Laporan", "services"].includes(value)) return "services";
  if (
    ["finance", "iuran", "Transaksi", "Tarif", "Dompet", "cash"].includes(value)
  )
    return state.me.role === "warga" ? "iuran" : "finance";
  if (["KK", "Warga"].includes(value))
    return state.me.role === "warga" ? "account" : "Warga";
  if (["Info", "Ronda"].includes(value))
    return primaryRoutes().includes("Info") ? "Info" : "more";
  if (["Aset", "Pinjaman"].includes(value))
    return state.me.role === "warga" ? "services" : "more";
  if (["Akun", "audit", "Pengaturan", "Tamu"].includes(value)) return "more";
  return value;
}
function navButton(value, compact = false) {
  const labels = {
    dashboard: "Beranda",
    Warga: "Warga",
    finance: "Keuangan",
    iuran: "Iuran",
    services: "Layanan",
    Info: "Info RT",
    account: "Akun",
    more: "Menu",
  };
  const active = navParent(route) === value;
  return (
    '<button type="button" data-action="nav" data-id="' +
    value +
    '" class="' +
    (active ? "active" : "") +
    '"' +
    (active ? ' aria-current="page"' : "") +
    ">" +
    icon(routeIcon(value)) +
    "<span>" +
    esc(compact ? labels[value] || titles[value] : titles[value]) +
    "</span></button>"
  );
}
function closePanel(force = false) {
  if (savingForm && !force) return false;
  if (
    formDirty &&
    !force &&
    !confirm("Isian belum disimpan. Tutup formulir ini?")
  )
    return false;
  formDirty = false;
  $("dialog").close();
  return true;
}
async function navigate(value, push = true) {
  if (!state || savingForm) return;
  if (!navItems().includes(value)) value = "dashboard";
  if ($("dialog").open && !closePanel()) return;
  if (
    formDirty &&
    !confirm("Perubahan belum disimpan. Tinggalkan halaman ini?")
  )
    return;
  formDirty = false;
  pageMemory[route] = {
    ...(pageMemory[route] || {}),
    filter,
    scroll: window.scrollY,
  };
  route = value;
  filter = pageMemory[route]?.filter || "";
  if (push) history.pushState({ rtRoute: value }, "", "#" + value);
  render();
  await loadPage();
  window.scrollTo(0, pageMemory[route]?.scroll || 0);
}
function menuSection(title, items) {
  return (
    '<section class="menu-section"><h2>' +
    title +
    '</h2><div class="service-menu">' +
    items
      .filter((r) => navItems().includes(r))
      .map(
        (r) =>
          '<button type="button" data-action="nav" data-id="' +
          r +
          '">' +
          icon(routeIcon(r)) +
          "<span>" +
          titles[r] +
          "</span>" +
          icon("chevron") +
          "</button>",
      )
      .join("") +
    "</div></section>"
  );
}
function morePage() {
  return (
    menuSection("Informasi RT", ["Info", "Ronda"]) +
    menuSection("Operasional", ["Aset", "Pinjaman", "Tamu"]) +
    menuSection("Administrasi", ["Akun", "Pengaturan", "audit"]) +
    menuSection("Aplikasi", ["account"])
  );
}
function accountPage() {
  return (
    '<div class="profile-card"><span class="profile-avatar">' +
    esc(state.me.nama.charAt(0)) +
    "</span><div><strong>" +
    esc(state.me.nama) +
    "</strong><small>" +
    esc(state.me.email) +
    '</small><span class="role-label">' +
    esc(state.me.role) +
    "</span></div></div>" +
    (state.me.role === "warga"
      ? menuSection("Keluarga saya", ["KK", "Warga"])
      : "") +
    '<section class="menu-section"><h2>Akses & bantuan</h2><div class="service-menu"><button data-action="google-link" type="button">' +
    icon("shield") +
    "<span>" +
    (state.me.googleLinked
      ? "Google sudah terhubung"
      : "Hubungkan akun Google") +
    '</span></button><button data-action="install" type="button">' +
    icon("install") +
    '<span>Pasang ke layar utama</span></button><button data-action="refresh" type="button">' +
    icon("refresh") +
    '<span>Perbarui data</span></button><button data-action="logout" type="button" class="danger">' +
    icon("logout") +
    '<span>Keluar dari akun</span></button></div><p class="muted-caption">Untuk perubahan data keluarga atau bantuan akses, hubungi pengurus RT.</p><p class="app-version">RT Manager · versi 1.2</p></section>'
  );
}
function servicesPage() {
  return (
    '<div class="service-cards">' +
    [
      ["Surat", "letter", "Urus surat", "Ajukan surat dan pantau hasilnya."],
      [
        "Laporan",
        "chat",
        "Laporan warga",
        "Sampaikan masalah dan lihat tindak lanjut.",
      ],
      ...(state.me.role === "warga"
        ? [
            [
              "Aset",
              "box",
              "Aset lingkungan",
              "Lihat inventaris dan ketersediaan.",
            ],
            [
              "Pinjaman",
              "box",
              "Pinjaman keluarga",
              "Pantau barang yang sedang dipinjam.",
            ],
          ]
        : []),
    ]
      .map(
        ([r, i, label, sub]) =>
          '<button type="button" class="service-tile" data-action="nav" data-id="' +
          r +
          '"><span class="quick-icon">' +
          icon(i) +
          "</span><strong>" +
          label +
          "</strong><span>" +
          sub +
          "</span></button>",
      )
      .join("") +
    "</div>"
  );
}
function render() {
  if (!navItems().includes(route)) route = "dashboard";
  const title = titles[route],
    home = route === "dashboard";
  const banner = demo
    ? '<div class="demo-banner"><strong>Mode contoh</strong><select id="demo-role" aria-label="Peran demo">' +
      ["admin", "ketua", "sekretaris", "bendahara", "warga"]
        .map(
          (r) =>
            "<option " +
            (r === RTDemo.getRole() ? "selected" : "") +
            ">" +
            r +
            "</option>",
        )
        .join("") +
      "</select>" +
      button("Ulangi", "reset") +
      "</div>"
    : "";
  const primary = primaryRoutes();
  $("app").innerHTML =
    banner +
    '<div class="shell"><aside class="sidebar"><a class="brand" href="' +
    (demo ? "?demo=1" : "/") +
    '"><img src="icons/icon-192.png" alt="">RT Manager</a><p class="sidebar-label">' +
    esc(state.Pengaturan[0]?.nama || "Lingkungan kita") +
    '</p><nav aria-label="Navigasi utama">' +
    primary.map((r) => navButton(r)).join("") +
    '</nav><p class="sidebar-label sidebar-foot">Administrasi lebih mudah.<br>Lingkungan lebih dekat.</p></aside><div class="workspace"><header class="topbar"><div class="app-bar-title">' +
    (home
      ? '<img src="icons/icon-192.png" alt="" class="app-logo"><span>RT Manager</span>'
      : '<button type="button" class="icon-button" data-action="back" aria-label="Kembali">' +
        icon("back") +
        "</button><span>" +
        esc(title) +
        "</span>") +
    '</div><div class="actions"><button type="button" class="icon-button" data-action="refresh" aria-label="Muat ulang data">' +
    icon("refresh") +
    '</button><button type="button" data-action="nav" data-id="account" class="avatar-button" aria-label="Akun saya">' +
    esc(state.me.nama.charAt(0)) +
    '</button></div></header><main class="content" id="main-content"><div class="pagehead">' +
    (home
      ? '<div class="welcome"><small>' +
        (state.me.role === "warga" ? "Ruang warga" : "Ruang pengurus") +
        "</small><h1>Halo, " +
        esc(state.me.nama.split(" ")[0]) +
        "</h1><p>" +
        esc(state.Pengaturan[0]?.nama) +
        "</p></div>"
      : "<div><h1>" +
        esc(title) +
        '</h1><p class="muted">' +
        esc(descriptions[route] || "") +
        "</p></div>") +
    '<div class="actions">' +
    (canCreate(route)
      ? button(
          route === "Surat"
            ? "Ajukan surat"
            : route === "Laporan"
              ? "Buat laporan"
              : "Tambah",
          "create",
          "",
          route,
          "primary page-action",
        )
      : "") +
    (["Warga", "Transaksi"].includes(route)
      ? button("Ekspor Excel", "export", "", route, "export-button")
      : "") +
    '</div></div><div id="page">' +
    skeleton() +
    '</div><p id="updated-at" class="muted-caption"></p></main><nav class="bottom-nav" aria-label="Navigasi bawah" style="--nav-count:' +
    primary.length +
    '">' +
    primary.map((r) => navButton(r, true)).join("") +
    "</nav></div></div>";
  if (demo)
    $("demo-role").onchange = async (e) => {
      if (formDirty && !confirm("Tinggalkan isian yang belum disimpan?"))
        return;
      RTDemo.setRole(e.target.value);
      route = "dashboard";
      filter = "";
      Object.keys(pageMemory).forEach((k) => delete pageMemory[k]);
      history.replaceState({}, "", "#dashboard");
      await run(refresh);
    };
}
async function loadPage() {
  const stamp = ++paintVersion,
    view = route;
  const timer = setTimeout(() => {
    if (
      stamp === paintVersion &&
      $("page") &&
      !loadedGroups.has(routeGroups[view])
    )
      $("page").insertAdjacentHTML(
        "beforeend",
        '<p class="muted loading-note">Sedang mengambil data RT…</p>',
      );
  }, 3000);
  try {
    await ensureGroup(routeGroups[view]);
    if (stamp !== paintVersion || !state) return;
    renderPage();
    if ($("updated-at") && state.updatedAt)
      $("updated-at").textContent =
        "Data diperbarui " +
        new Date(state.updatedAt).toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
        });
  } catch (error) {
    if (stamp === paintVersion && state && $("page"))
      $("page").innerHTML =
        '<div class="empty"><h2>Data belum dapat dimuat</h2><p>' +
        esc(error.message) +
        "</p>" +
        button("Coba lagi", "retry", "", "", "primary") +
        "</div>";
  } finally {
    clearTimeout(timer);
  }
}
function sectionTabs(items) {
  return (
    '<nav class="section-tabs" aria-label="Bagian halaman">' +
    items
      .filter((r) => navItems().includes(r))
      .map(
        (r) =>
          '<button type="button" data-action="nav" data-id="' +
          r +
          '" class="' +
          (route === r ? "active" : "") +
          '"' +
          (route === r ? ' aria-current="page"' : "") +
          ">" +
          esc(
            {
              Warga: "Anggota",
              KK: "Keluarga",
              iuran: "Iuran",
              Transaksi: "Transaksi",
              cash: "Kas RT",
              Info: "Kabar RT",
              Ronda: "Jadwal ronda",
              Aset: "Inventaris",
              Pinjaman: "Peminjaman",
              Tarif: "Tarif",
              Dompet: "Dompet",
            }[r] || titles[r],
          ) +
          "</button>",
      )
      .join("") +
    "</nav>"
  );
}
function pageTabs() {
  if (["Warga", "KK"].includes(route)) return sectionTabs(["KK", "Warga"]);
  if (["iuran", "Transaksi", "Tarif", "Dompet", "cash"].includes(route))
    return sectionTabs(
      state.me.role === "warga"
        ? ["iuran", "cash"]
        : ["finance", "iuran", "Transaksi", "Dompet", "Tarif"],
    );
  if (["Aset", "Pinjaman"].includes(route))
    return sectionTabs(["Aset", "Pinjaman"]);
  if (["Info", "Ronda"].includes(route)) return sectionTabs(["Info", "Ronda"]);
  if (["Surat", "Laporan"].includes(route))
    return sectionTabs(["services", "Surat", "Laporan"]);
  return "";
}
function renderPage() {
  if (route === "more") $("page").innerHTML = morePage();
  else if (route === "account") $("page").innerHTML = accountPage();
  else if (route === "services") $("page").innerHTML = servicesPage();
  else if (route === "dashboard") $("page").innerHTML = dashboard();
  else if (route === "finance" || route === "cash")
    $("page").innerHTML = financePage();
  else if (route === "iuran") $("page").innerHTML = pageTabs() + iuran();
  else if (route === "Pengaturan") settingsPage();
  else listPage();
  if (route === "iuran") bindIuran();
}
function dashboard() {
  const h = state.home,
    resident = state.me.role === "warga",
    finance = allowed(RTCore.finance);
  const quick = resident
    ? [
        ["Surat", "Ajukan surat", "create", "letter"],
        ["iuran", "Cek iuran", "nav", "wallet"],
        ["Laporan", "Buat laporan", "create", "chat"],
        ["Ronda", "Jadwal ronda", "nav", "shield"],
      ]
    : [
        [
          "iuran",
          finance ? "Catat iuran" : "Lihat iuran",
          finance ? "pay" : "nav",
          "wallet",
        ],
        ["Warga", "Data warga", "nav", "people"],
        ["Surat", "Urus surat", "nav", "letter"],
        ["Laporan", "Laporan", "nav", "chat"],
      ];
  const q = quick.filter(([r]) => navItems().includes(r));
  const hero =
    '<section class="balance-card"><div class="balance-label">' +
    icon("wallet") +
    "<span>" +
    (resident ? "Iuran keluarga belum dibayar" : "Saldo kas lingkungan") +
    '</span><span class="balance-period">' +
    esc(monthLabel(h.period)) +
    '</span></div><div class="balance-amount">' +
    money(resident ? h.due : h.balance) +
    '</div><div class="balance-foot"><span>' +
    (resident
      ? h.due
        ? "Cek rincian bulan dan iuran"
        : "Semua iuran sudah tercatat"
      : h.kas.length + " dompet kas") +
    "</span>" +
    button(
      resident ? "Lihat iuran" : "Buka keuangan",
      "nav",
      resident ? "iuran" : "finance",
      "",
      "balance-link",
    ) +
    "</div></section>";
  const queue =
    state.me.role === "bendahara"
      ? '<div class="task-banner"><div><strong>Iuran belum tercatat</strong><p>' +
        money(h.due) +
        " dari seluruh keluarga aktif.</p></div>" +
        button("Cek iuran", "nav", "iuran") +
        "</div>"
      : '<section class="task-section"><h2>' +
        (resident ? "Pengajuan saya" : "Perlu ditindaklanjuti") +
        '</h2><div class="task-grid">' +
        button(
          (resident ? "Surat diajukan" : "Surat masuk") + " · " + h.letters,
          "queue",
          "Surat",
          "Diajukan",
        ) +
        button(
          (resident ? "Perlu perbaikan" : "Surat perbaikan") +
            " · " +
            h.revision,
          "queue",
          "Surat",
          "Perbaikan",
        ) +
        button("Laporan aktif · " + h.reports, "queue", "Laporan", "Aktif") +
        "</div></section>";
  const news =
    '<section class="card"><div class="section-heading"><h2>Kabar lingkungan</h2>' +
    button("Semua", "nav", "Info", "", "small") +
    "</div>" +
    (h.news
      .map(
        (i) =>
          '<div class="row"><div><strong>' +
          esc(i.judul) +
          "</strong><small>" +
          esc(i.jenis) +
          " · " +
          dateLabel(i.tanggal) +
          "</small></div>" +
          button("Baca", "detail", i.id, "Info", "small") +
          "</div>",
      )
      .join("") || '<p class="muted">Belum ada kabar terbaru.</p>') +
    "</section>";
  return (
    (resident ? hero + queue : queue + hero) +
    '<div class="quick-actions">' +
    q
      .map(
        ([r, label, a, i]) =>
          '<button type="button" data-action="' +
          a +
          '" data-id="' +
          (a === "nav" ? r : "") +
          '" data-table="' +
          (a === "create" ? r : "") +
          '"><span class="quick-icon">' +
          icon(i) +
          "</span><span>" +
          label +
          "</span></button>",
      )
      .join("") +
    '</div><div class="cards stats-cards"><section class="card"><small>' +
    (resident ? "Anggota keluarga" : "Warga aktif") +
    '</small><div class="value">' +
    h.residents +
    '</div></section><section class="card"><small>' +
    (resident ? "Saldo kas RT" : "Keluarga aktif") +
    '</small><div class="value">' +
    (resident ? money(h.balance) : h.families) +
    '</div></section></div><div class="twocol"><div class="stack">' +
    news +
    '</div><div class="stack">' +
    (resident
      ? '<section class="card"><h2>Jadwal ronda terdekat</h2>' +
        (h.rounds
          .map(
            (r) =>
              '<div class="row"><div><strong>' +
              esc(r.regu) +
              "</strong><small>" +
              dateLabel(r.tanggal) +
              "</small></div>" +
              button("Lihat", "nav", "Ronda", "", "small") +
              "</div>",
          )
          .join("") ||
          '<p class="muted">Jadwal berikutnya belum tersedia.</p>') +
        "</section>"
      : state.me.role === "bendahara"
        ? '<section class="card"><h2>Dompet kas</h2>' +
          h.kas
            .map(
              (k) =>
                '<div class="row"><span>' +
                esc(k.nama) +
                "</span><strong>" +
                money(k.saldo) +
                "</strong></div>",
            )
            .join("") +
          "</section>"
        : '<section class="card"><h2>Statistik warga</h2>' +
          h.stats
            .map(
              ([l, v]) =>
                '<div class="row"><span>' +
                l +
                "</span><strong>" +
                v +
                "</strong></div>",
            )
            .join("") +
          "</section>") +
    "</div></div>"
  );
}
function financePage() {
  const resident = state.me.role === "warga",
    total = state.kas.reduce((a, k) => a + k.saldo, 0);
  const period = today().slice(0, 7),
    tx = state.Transaksi.filter(
      (t) => t.status === "Tercatat" && t.tanggal.startsWith(period),
    );
  return (
    sectionTabs(
      resident
        ? ["iuran", "cash"]
        : ["finance", "iuran", "Transaksi", "Dompet", "Tarif"],
    ) +
    '<section class="balance-card"><div class="balance-label">Saldo kas RT</div><div class="balance-amount">' +
    money(total) +
    '</div><div class="balance-foot">' +
    esc(monthLabel(period)) +
    '</div></section><div class="wallet-grid">' +
    state.kas
      .map(
        (k) =>
          '<article class="card"><small>' +
          esc(k.nama) +
          "</small><h2>" +
          money(k.saldo) +
          "</h2></article>",
      )
      .join("") +
    "</div>" +
    (resident
      ? '<p class="notice">Saldo kas merupakan ringkasan seluruh dompet RT. Riwayat iuran keluarga tersedia pada tab Iuran.</p>'
      : '<div class="cards"><article class="card"><small>Pemasukan bulan ini</small><h2>' +
        money(
          tx
            .filter((t) => t.jenis !== "Pengeluaran")
            .reduce((a, t) => a + t.jumlah, 0),
        ) +
        '</h2></article><article class="card"><small>Pengeluaran bulan ini</small><h2>' +
        money(
          tx
            .filter((t) => t.jenis === "Pengeluaran")
            .reduce((a, t) => a + t.jumlah, 0),
        ) +
        '</h2></article></div><div class="actions">' +
        (allowed(RTCore.finance)
          ? button("Catat pembayaran", "pay", "", "", "primary") +
            button("Tambah transaksi", "create", "", "Transaksi")
          : "") +
        '</div><section class="card flow-card"><h2>Arus kas 6 bulan</h2>' +
        flowChart() +
        "</section>")
  );
}
function flowChart() {
  const period = today().slice(0, 7),
    flows = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(period + "-01T12:00:00");
      d.setMonth(d.getMonth() - 5 + i);
      const month = d.toISOString().slice(0, 7),
        ts = state.Transaksi.filter(
          (t) => t.status === "Tercatat" && t.tanggal.startsWith(month),
        );
      return {
        month,
        in: ts
          .filter((t) => t.jenis !== "Pengeluaran")
          .reduce((a, t) => a + t.jumlah, 0),
        out: ts
          .filter((t) => t.jenis === "Pengeluaran")
          .reduce((a, t) => a + t.jumlah, 0),
      };
    }),
    max = Math.max(1, ...flows.flatMap((f) => [f.in, f.out]));
  return (
    '<div class="graph">' +
    flows
      .map(
        (f) =>
          '<div class="group" title="' +
          esc(
            monthLabel(f.month) +
              " · Masuk " +
              money(f.in) +
              " · Keluar " +
              money(f.out),
          ) +
          '"><i style="height:' +
          (f.in / max) * 105 +
          'px"></i><i class="out" style="height:' +
          (f.out / max) * 105 +
          'px"></i><span>' +
          monthLabel(f.month).split(" ")[0].slice(0, 3) +
          "</span></div>",
      )
      .join("") +
    '</div><div class="legend"><span>Pemasukan</span><span>Pengeluaran</span></div>'
  );
}

const columns = {
  KK: [
    ["nama", "Kepala / nama keluarga"],
    ["alamat", "Alamat"],
    ["mulaiIuran", "Awal iuran"],
    ["status", "Status"],
  ],
  Warga: [
    ["nama", "Nama"],
    ["kkId", "Keluarga"],
    ["hubungan", "Hubungan"],
    ["jenisKelamin", "Jenis kelamin"],
    ["tanggalLahir", "Tanggal lahir"],
    ["status", "Status"],
  ],
  Dompet: [
    ["nama", "Nama dompet"],
    ["status", "Status"],
  ],
  Tarif: [
    ["nama", "Jenis iuran"],
    ["nominal", "Nominal"],
    ["mulaiBulan", "Berlaku mulai"],
    ["akhirBulan", "Berlaku sampai"],
    ["dompetId", "Dompet"],
    ["status", "Status"],
  ],
  Transaksi: [
    ["tanggal", "Tanggal"],
    ["jenis", "Jenis"],
    ["kkId", "Keluarga"],
    ["jumlah", "Jumlah"],
    ["dompetId", "Dompet"],
    ["metode", "Metode"],
    ["status", "Status"],
  ],
  Surat: [
    ["jenis", "Jenis"],
    ["wargaId", "Pemohon"],
    ["nomor", "Nomor"],
    ["status", "Status"],
  ],
  Info: [
    ["judul", "Judul"],
    ["jenis", "Kategori"],
    ["tanggal", "Tanggal"],
    ["status", "Status"],
  ],
  Laporan: [
    ["judul", "Laporan"],
    ["namaPelapor", "Pelapor"],
    ["status", "Status"],
  ],
  Aset: [
    ["nama", "Aset"],
    ["jumlah", "Jumlah"],
    ["kondisi", "Kondisi"],
    ["status", "Status"],
  ],
  Pinjaman: [
    ["asetId", "Aset"],
    ["kkId", "Peminjam"],
    ["jumlah", "Jumlah"],
    ["tanggal", "Dipinjam"],
    ["rencanaKembali", "Rencana kembali"],
    ["status", "Status"],
  ],
  Ronda: [
    ["tanggal", "Tanggal"],
    ["regu", "Regu"],
    ["petugas", "Petugas"],
  ],
  Tamu: [
    ["nama", "Nama tamu"],
    ["kkId", "Tujuan keluarga"],
    ["tujuan", "Keperluan"],
    ["tanggal", "Tanggal"],
  ],
  Akun: [
    ["nama", "Nama"],
    ["email", "Email"],
    ["role", "Peran"],
    ["status", "Status"],
  ],
  audit: [
    ["waktu", "Waktu"],
    ["pelaku", "Pelaku"],
    ["aksi", "Aktivitas"],
    ["id", "ID data"],
    ["version", "Versi"],
  ],
};
function cell(key, value) {
  if (key === "status") return badge(value);
  if (
    ["jumlah", "nominal"].includes(key) &&
    ["Transaksi", "Tarif"].includes(route)
  )
    return money(value);
  const refs = {
    kkId: "KK",
    wargaId: "Warga",
    dompetId: "Dompet",
    asetId: "Aset",
  };
  if (refs[key]) return esc(name(refs[key], value));
  if (["tanggal", "tanggalLahir", "rencanaKembali", "waktu"].includes(key))
    return dateLabel(value);
  if (["mulaiBulan", "mulaiIuran"].includes(key)) return monthLabel(value);
  return esc(value || "—");
}
function tableHTML(headers, rows) {
  return (
    '<div class="table-wrap"><table><thead><tr>' +
    headers.map((h) => "<th>" + esc(h) + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows
      .map(
        (row) =>
          "<tr>" +
          row
            .map(
              (c, i) =>
                '<td data-label="' +
                esc(headers[i]) +
                '" class="' +
                (i === 0
                  ? "record-title"
                  : i === row.length - 1
                    ? "record-action"
                    : "") +
                '">' +
                c +
                "</td>",
            )
            .join("") +
          "</tr>",
      )
      .join("") +
    "</tbody></table>" +
    (rows.length
      ? ""
      : '<div class="empty">Belum ada data yang sesuai.</div>') +
    "</div>"
  );
}
function iuran() {
  const mem = pageMemory.iuran || {},
    tab = mem.tab || "tagihan",
    search = mem.search || "",
    status = mem.status || "",
    period = today().slice(0, 7),
    tariffs = state.Tarif.filter((t) => t.status === "Aktif" || t.akhirBulan),
    rows = [];
  for (const kk of state.KK.filter((k) => k.status === "Aktif"))
    for (const t of tariffs) {
      const due = RTCore.unpaid(state, kk.id, t, period),
        total = due.length * t.nominal;
      rows.push({ kk, t, due, total });
    }
  const visible = rows.filter(
    (x) =>
      (x.kk.nama + " " + x.t.nama)
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (!status || (status === "Belum lunas" ? x.total > 0 : x.total === 0)),
  );
  let body = "";
  if (tab === "tagihan")
    body =
      visible
        .map(
          ({ kk, t, due, total }) =>
            '<article class="dues-card"><div class="record-header"><div><small>' +
            esc(t.nama) +
            "</small><h2>" +
            esc(kk.nama) +
            "</h2></div>" +
            badge(total ? "Belum lunas" : "Lunas") +
            '</div><strong class="dues-amount">' +
            money(total) +
            "</strong><p>" +
            (due.length
              ? due.length + " bulan · " + money(t.nominal) + " per bulan"
              : "Seluruh iuran sampai " +
                monthLabel(period) +
                " sudah tercatat.") +
            "</p>" +
            (due.length
              ? '<details><summary>Lihat rincian bulan</summary><div class="month-chips">' +
                due
                  .map((m) => "<span>" + esc(monthLabel(m)) + "</span>")
                  .join("") +
                "</div></details>"
              : "") +
            (allowed(RTCore.finance)
              ? '<div class="actions">' +
                button("Catat pembayaran", "pay", kk.id, t.id, "primary") +
                "</div>"
              : "") +
            "</article>",
        )
        .join("") ||
      '<div class="empty">Belum ada iuran yang sesuai. ' +
        (allowed(RTCore.finance)
          ? "Pastikan data keluarga dan tarif sudah tersedia."
          : "Hubungi pengurus jika tagihan belum tersedia.") +
        "</div>";
  else {
    const tx = state.Transaksi.filter(
      (t) =>
        t.jenis === "Iuran" &&
        name("KK", t.kkId).toLowerCase().includes(search.toLowerCase()),
    )
      .slice()
      .reverse();
    body = tableHTML(
      ["Tanggal", "Keluarga", "Bulan", "Jumlah", "Status", ""],
      tx.map((t) => [
        dateLabel(t.tanggal),
        esc(name("KK", t.kkId)),
        t.bulan.map(monthLabel).map(esc).join(", "),
        money(t.jumlah),
        badge(t.status),
        button("Lihat", "detail", t.id, "Transaksi", "small"),
      ]),
    );
  }
  return (
    '<div class="sub-tabs"><button type="button" data-action="dues-tab" data-id="tagihan" class="' +
    (tab === "tagihan" ? "active" : "") +
    '">Tagihan</button><button type="button" data-action="dues-tab" data-id="riwayat" class="' +
    (tab === "riwayat" ? "active" : "") +
    '">Riwayat pembayaran</button></div><div class="toolbar"><input id="dues-search" type="search" aria-label="Cari iuran keluarga" placeholder="Cari keluarga atau jenis iuran…" value="' +
    esc(search) +
    '">' +
    (tab === "tagihan"
      ? '<select id="dues-status" aria-label="Status iuran"><option value="">Semua status</option>' +
        ["Belum lunas", "Lunas"]
          .map(
            (v) =>
              "<option " +
              (status === v ? "selected" : "") +
              ">" +
              v +
              "</option>",
          )
          .join("") +
        "</select>"
      : "") +
    (allowed(RTCore.finance)
      ? button("Catat pembayaran", "pay", "", "", "primary")
      : "") +
    '</div><div class="dues-list">' +
    body +
    '</div><p class="muted-caption">Pembayaran tunai atau transfer dicatat pengurus setelah dana diterima. Saldo dan status diperbarui setelah pencatatan berhasil.</p>'
  );
}
function bindIuran() {
  const draw = () => {
    const f = document.activeElement?.id,
      pos = $("dues-search")?.selectionStart;
    $("page").innerHTML = pageTabs() + iuran();
    bindIuran();
    if (f === "dues-search") {
      $("dues-search").focus();
      try {
        $("dues-search").setSelectionRange(pos, pos);
      } catch {}
    }
  };
  $("dues-search").oninput = (e) => {
    pageMemory.iuran = { ...(pageMemory.iuran || {}), search: e.target.value };
    draw();
  };
  if ($("dues-status"))
    $("dues-status").onchange = (e) => {
      pageMemory.iuran = {
        ...(pageMemory.iuran || {}),
        status: e.target.value,
      };
      draw();
    };
}
function filterOptions() {
  return (
    {
      Surat: ["Diajukan", "Perbaikan", "Terbit", "Ditolak", "Dicabut"],
      Laporan: ["Aktif", "Masuk", "Diproses", "Selesai"],
      Info: ["Pengumuman", "Agenda", "Tata tertib", "Struktur pengurus"],
      Transaksi: ["Pemasukan", "Pengeluaran", "Iuran", "Batal"],
      Pinjaman: ["Dipinjam", "Dikembalikan"],
      Akun: ["Aktif", "Nonaktif"],
      KK: ["Aktif", "Nonaktif"],
      Warga: ["Aktif", "Nonaktif"],
      Aset: ["Aktif", "Nonaktif"],
    }[route] || []
  );
}
function listPage() {
  const opts = filterOptions(),
    mem = pageMemory[route] || {};
  $("page").innerHTML =
    pageTabs() +
    '<div class="toolbar"><input id="search" type="search" aria-label="Cari data" placeholder="Cari nama atau isi data…" value="' +
    esc(filter) +
    '">' +
    (opts.length
      ? '<select id="status-filter" aria-label="Filter ' +
        (route === "Info" ? "kategori" : "status") +
        '"><option value="">Semua ' +
        (route === "Info" ? "kategori" : "status") +
        "</option>" +
        opts
          .map(
            (o) =>
              "<option " +
              (mem.status === o ? "selected" : "") +
              ">" +
              o +
              "</option>",
          )
          .join("") +
        "</select>"
      : "") +
    (["Transaksi", "Ronda", "Tamu", "audit"].includes(route)
      ? '<input type="month" id="month-filter" aria-label="Filter bulan" value="' +
        esc(mem.month || "") +
        '">'
      : "") +
    '<small id="count"></small></div><div id="table"></div>';
  updateTable();
  $("search").oninput = (e) => {
    filter = e.target.value;
    pageMemory[route] = { ...(pageMemory[route] || {}), filter };
    updateTable();
  };
  if ($("status-filter"))
    $("status-filter").onchange = (e) => {
      pageMemory[route] = {
        ...(pageMemory[route] || {}),
        status: e.target.value,
      };
      updateTable();
    };
  if ($("month-filter"))
    $("month-filter").onchange = (e) => {
      pageMemory[route] = {
        ...(pageMemory[route] || {}),
        month: e.target.value,
      };
      updateTable();
    };
}
function updateTable() {
  const mem = pageMemory[route] || {},
    selected = mem.status || "",
    rows = (state[route] || [])
      .filter((r) => {
        const query = [
          ...Object.values(r).filter((v) => typeof v === "string"),
          r.kkId ? name("KK", r.kkId) : "",
          r.wargaId ? name("Warga", r.wargaId) : "",
        ]
          .join(" ")
          .toLowerCase();
        const statusMatch =
          !selected ||
          (route === "Info"
            ? r.jenis === selected
            : route === "Laporan" && selected === "Aktif"
              ? r.status !== "Selesai"
              : route === "Transaksi"
                ? r.jenis === selected || r.status === selected
                : r.status === selected);
        return (
          query.includes(filter.toLowerCase()) &&
          statusMatch &&
          (!mem.month ||
            String(r.tanggal || r.waktu || "").startsWith(mem.month))
        );
      })
      .slice();
  if (route !== "audit") rows.reverse();
  if (route === "Ronda")
    rows.sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  $("count").textContent = rows.length + " catatan";
  if (["Surat", "Laporan", "Info", "Aset", "Ronda"].includes(route))
    $("table").innerHTML =
      '<div class="record-list">' +
      rows.map((r) => recordCard(route, r)).join("") +
      "</div>" +
      (rows.length
        ? ""
        : '<div class="empty"><h2>Belum ada catatan</h2><p>' +
          (filter || selected
            ? "Coba kata pencarian atau filter lain."
            : canCreate(route)
              ? "Gunakan tombol di atas untuk membuat catatan pertama."
              : "Catatan akan tampil setelah tersedia.") +
          "</p></div>");
  else
    $("table").innerHTML = tableHTML(
      [...columns[route].map((c) => c[1]), ""],
      rows.map((r) => [
        ...columns[route].map(([k]) => cell(k, r[k])),
        route === "audit"
          ? ""
          : button("Lihat", "detail", r.id, route, "small"),
      ]),
    );
}
function recordCard(table, r) {
  let title = "",
    sub = "",
    meta = "",
    body = "";
  if (table === "Surat") {
    title = r.jenis;
    sub =
      state.me.role === "warga"
        ? r.nomor || "Menunggu penerbitan"
        : name("Warga", r.wargaId);
    meta = badge(r.status);
    body =
      "<p>" +
      esc(r.keperluan) +
      "</p>" +
      (r.catatan ? '<p class="notice">' + esc(r.catatan) + "</p>" : "");
  }
  if (table === "Laporan") {
    title = r.judul;
    sub = dateLabel(r.updatedAt);
    meta = badge(r.status);
    body =
      "<p>" +
      esc(r.isi).slice(0, 220) +
      "</p>" +
      (r.tanggapan
        ? '<div class="reply-preview"><small>Tanggapan pengurus</small><p>' +
          esc(r.tanggapan).slice(0, 220) +
          "</p></div>"
        : "");
  }
  if (table === "Info") {
    title = r.judul;
    sub = r.jenis + " · " + dateLabel(r.tanggal);
    meta = state.me.role === "warga" ? "" : badge(r.status);
    body = "<p>" + esc(r.isi).slice(0, 250) + "</p>";
  }
  if (table === "Aset") {
    title = r.nama;
    sub = r.kondisi;
    const lent = state.Pinjaman.filter(
      (p) => p.asetId === r.id && p.status === "Dipinjam",
    ).reduce((a, p) => a + Number(p.jumlah), 0);
    meta = badge(r.status);
    body =
      "<p>" +
      r.jumlah +
      ' unit inventaris</p><p class="muted">' +
      (state.me.role === "warga"
        ? "Ketersediaan peminjaman dikonfirmasi pengurus."
        : Number(r.jumlah) - lent + " unit tersedia · " + lent + " dipinjam") +
      "</p>";
  }
  if (table === "Ronda") {
    title = r.regu;
    sub = dateLabel(r.tanggal);
    meta = r.tanggal === today() ? badge("Hari ini") : "";
    body = "<p>" + esc(r.petugas) + "</p><small>" + esc(r.catatan) + "</small>";
  }
  return (
    '<article class="record-card"><div class="record-header"><div><small>' +
    esc(sub) +
    "</small><h2>" +
    esc(title) +
    "</h2></div>" +
    meta +
    "</div>" +
    body +
    '<div class="record-footer">' +
    button(
      table === "Info" ? "Baca selengkapnya" : "Lihat detail",
      "detail",
      r.id,
      table,
      "small",
    ) +
    "</div></article>"
  );
}

const activeStatus = ["Aktif", "Nonaktif"];
function optionsFor(table) {
  return state[table].map((x) => [
    x.id,
    x.nama + (x.status === "Nonaktif" ? " (Nonaktif)" : ""),
  ]);
}
// Field tuple: key, label, input type or options, required.
const schema = {
  KK: () => [
    ["nama", "Nama keluarga / kepala keluarga", "text", true],
    ["alamat", "Alamat rumah", "textarea", true],
    ["mulaiIuran", "Mulai kewajiban iuran", "month", true],
    ["status", "Status", activeStatus, true],
  ],
  Warga: () => [
    ["nama", "Nama lengkap", "text", true],
    ["kkId", "Keluarga", optionsFor("KK"), true],
    ["nik", "NIK (opsional)", "text"],
    [
      "hubungan",
      "Hubungan dalam KK",
      ["Kepala keluarga", "Suami", "Istri", "Anak", "Orang tua", "Lainnya"],
      true,
    ],
    ["jenisKelamin", "Jenis kelamin", ["Laki-laki", "Perempuan"], true],
    ["tempatLahir", "Tempat lahir", "text", true],
    ["tanggalLahir", "Tanggal lahir", "date", true],
    [
      "statusPerkawinan",
      "Status perkawinan",
      ["Belum kawin", "Kawin", "Cerai hidup", "Cerai mati"],
      true,
    ],
    [
      "agama",
      "Agama / kepercayaan",
      [
        "Islam",
        "Kristen",
        "Katolik",
        "Hindu",
        "Buddha",
        "Konghucu",
        "Kepercayaan",
      ],
      true,
    ],
    ["pekerjaan", "Pekerjaan", "text"],
    ["status", "Status", activeStatus, true],
  ],
  Dompet: () => [
    ["nama", "Nama dompet", "text", true],
    ["status", "Status", activeStatus, true],
  ],
  Tarif: () => [
    ["nama", "Nama iuran", "text", true],
    ["nominal", "Nominal per KK per bulan", "number", true],
    ["mulaiBulan", "Mulai berlaku", "month", true],
    ["akhirBulan", "Bulan terakhir ditagih (opsional)", "month"],
    ["dompetId", "Masuk ke dompet", optionsFor("Dompet"), true],
    ["status", "Status", activeStatus, true],
  ],
  Transaksi: () => [
    ["jenis", "Jenis", ["Pemasukan", "Pengeluaran"], true],
    ["dompetId", "Dompet", optionsFor("Dompet"), true],
    ["jumlah", "Jumlah rupiah", "number", true],
    ["tanggal", "Tanggal diterima / dikeluarkan", "date", true],
    ["metode", "Metode", ["Tunai", "Transfer"], true],
    ["keterangan", "Keterangan", "textarea"],
    ["bukti", "Bukti transaksi", "file"],
  ],
  Surat: () => [
    [
      "wargaId",
      "Nama pemohon",
      optionsFor("Warga").filter(
        ([id]) => state.me.role !== "warga" || id === state.me.wargaId,
      ),
      true,
    ],
    ["jenis", "Jenis surat", ["Surat Pengantar", "Surat Domisili"], true],
    ["keperluan", "Keperluan surat", "textarea", true],
  ],
  Info: () => [
    ["judul", "Judul", "text", true],
    [
      "jenis",
      "Kategori",
      ["Pengumuman", "Agenda", "Tata tertib", "Struktur pengurus"],
      true,
    ],
    ["tanggal", "Tanggal (opsional)", "date"],
    ["isi", "Isi informasi", "textarea", true],
    ["status", "Publikasi", ["Draf", "Terbit"], true],
  ],
  Laporan: () => [
    ["judul", "Judul laporan", "text", true],
    ["isi", "Isi laporan", "textarea", true],
    ["anonim", "Sembunyikan identitas di tampilan pengurus", "checkbox"],
    ["foto", "Foto pendukung", "file"],
  ],
  Aset: () => [
    ["nama", "Nama aset", "text", true],
    ["jumlah", "Jumlah tersedia seluruhnya", "number", true],
    ["kondisi", "Kondisi", "text", true],
    ["status", "Status", activeStatus, true],
  ],
  Pinjaman: () => [
    ["asetId", "Aset", optionsFor("Aset"), true],
    ["kkId", "Keluarga peminjam", optionsFor("KK"), true],
    ["jumlah", "Jumlah dipinjam", "number", true],
    ["tanggal", "Tanggal pinjam", "date", true],
    ["rencanaKembali", "Rencana kembali", "date", true],
  ],
  Ronda: () => [
    ["tanggal", "Tanggal ronda", "date", true],
    ["regu", "Nama regu", "text", true],
    ["petugas", "Nama petugas", "textarea", true],
    ["catatan", "Catatan", "textarea"],
  ],
  Tamu: () => [
    ["nama", "Nama tamu", "text", true],
    ["kkId", "Keluarga tujuan", optionsFor("KK"), true],
    ["tujuan", "Keperluan", "textarea", true],
    ["tanggal", "Tanggal kunjungan", "date", true],
    ["kontak", "Kontak (opsional)", "text"],
  ],
  Akun: () => [
    ["nama", "Nama pengguna", "text", true],
    ["email", "Email", "email", true],
    ["role", "Peran", RTCore.roles, true],
    [
      "wargaId",
      "Hubungkan ke warga (wajib untuk peran warga)",
      [["", "Pilih warga"], ...optionsFor("Warga")],
    ],
    ["status", "Status", activeStatus, true],
  ],
  Pengaturan: () => [
    ["nama", "Nama RT / RW", "text", true],
    ["alamat", "Alamat / wilayah RT", "textarea", true],
    ["kodeSurat", "Kode nomor surat", "text", true],
    ["penandatangan", "Nama penandatangan", "text", true],
    ["signatureFile", "Gambar tanda tangan pengurus", "file"],
    ["templatePengantar", "Isi template surat pengantar", "textarea", true],
    ["templateDomisili", "Isi template surat domisili", "textarea", true],
  ],
};
function fieldHTML([key, label, type, required], value) {
  const id = "f-" + key,
    attr =
      ' name="' + key + '" id="' + id + '"' + (required ? " required" : "");
  let control;
  if (
    Array.isArray(type) &&
    ["jenisKelamin", "statusPerkawinan", "agama"].includes(key)
  ) {
    return (
      '<fieldset class="field full choices"><legend>' +
      esc(label) +
      "</legend><div>" +
      type
        .map(
          (option) =>
            '<label><input type="radio" name="' +
            key +
            '" value="' +
            esc(option) +
            '"' +
            (value === option ? " checked" : "") +
            (required ? " required" : "") +
            ">" +
            esc(option) +
            "</label>",
        )
        .join("") +
      "</div></fieldset>"
    );
  }
  if (Array.isArray(type))
    control =
      "<select" +
      attr +
      ">" +
      type
        .map((v) => {
          const [val, title] = Array.isArray(v) ? v : [v, v];
          return (
            '<option value="' +
            esc(val) +
            '" ' +
            (String(value) === String(val) ? "selected" : "") +
            ">" +
            esc(title) +
            "</option>"
          );
        })
        .join("") +
      "</select>";
  else if (type === "textarea")
    control =
      "<textarea" + attr + ' maxlength="10000">' + esc(value) + "</textarea>";
  else if (type === "checkbox")
    control = '<input type="checkbox"' + attr + (value ? " checked" : "") + ">";
  else
    control =
      '<input type="' +
      type +
      '"' +
      attr +
      (type === "file"
        ? ' accept="' +
          (key === "bukti"
            ? "image/png,image/jpeg,application/pdf"
            : "image/png,image/jpeg") +
          '"'
        : ' value="' + esc(value) + '"') +
      (type === "number" ? ' min="0" max="1000000000" step="1"' : "") +
      (key === "nik"
        ? ' inputmode="numeric" pattern="[0-9]{16}" maxlength="16"'
        : "") +
      (key === "tanggalLahir" ? ' max="' + today() + '"' : "") +
      ">";
  return (
    '<div class="field ' +
    (["textarea", "file"].includes(type) ? "full" : "") +
    '"><label for="' +
    id +
    '">' +
    esc(label) +
    "</label>" +
    control +
    (type === "file"
      ? "<small>PNG/JPG" +
        (key === "bukti" ? " atau PDF" : "") +
        " hingga 1 MB setelah kompresi." +
        (value
          ? " Berkas sebelumnya tetap digunakan jika tidak diganti."
          : "") +
        "</small>"
      : "") +
    "</div>"
  );
}
function formHTML(fields, record = {}) {
  return (
    '<form id="edit-form"><div class="form-grid">' +
    fields
      .map((f, i) => {
        const long = fields.some((x) => x[0] === "tanggalLahir");
        const section = long
          ? {
              nama: "Identitas warga",
              kkId: "Keluarga & identitas",
              tempatLahir: "Kelahiran",
              statusPerkawinan: "Informasi tambahan",
            }[f[0]]
          : null;
        return (
          (section ? '<h3 class="form-section">' + section + "</h3>" : "") +
          fieldHTML(f, record[f[0]] ?? "")
        );
      })
      .join("") +
    '</div><p id="form-error" class="notice error" hidden role="alert"></p><div class="actions"><button class="primary" type="submit">Simpan</button>' +
    button("Batal", "close") +
    "</div></form>"
  );
}
async function upload(file) {
  let blob = file;
  if (file.type.startsWith("image/")) {
    const bitmap = await createImageBitmap(file);
    const ratio = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bitmap.width * ratio);
    c.height = Math.round(bitmap.height * ratio);
    c.getContext("2d").drawImage(bitmap, 0, 0, c.width, c.height);
    bitmap.close();
    blob = await new Promise((resolve) =>
      c.toBlob(
        resolve,
        file.type === "image/png" ? "image/png" : "image/jpeg",
        0.8,
      ),
    );
  }
  if (!blob || blob.size > 1048576)
    throw new Error(
      "Berkas melebihi 1 MB. Pilih gambar atau PDF yang lebih kecil.",
    );
  const base64 = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result.split(",")[1]);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
  return (
    await api({
      action: "file.upload",
      name: file.name,
      mime: blob.type,
      base64,
    })
  ).id;
}
function bindForm(table, record, fields, transform) {
  const form = $("edit-form"),
    id = record.id || crypto.randomUUID();
  let requestId = crypto.randomUUID(),
    lastPayload = "",
    uploaded = {};
  watchForm(form);
  form.onsubmit = async (event) => {
    event.preventDefault();
    const submit = form.querySelector("[type=submit]");
    if (savingForm) return;
    savingForm = true;
    const label = submit.textContent;
    submit.textContent = "Menyimpan…";
    submit.disabled = true;
    $("form-error").hidden = true;
    try {
      const values = Object.fromEntries(new FormData(form));
      for (const [key, , type] of fields) {
        if (type === "checkbox") values[key] = form.elements[key].checked;
        if (type === "file") {
          const file = form.elements[key].files[0];
          if (file) {
            const fingerprint = file.name + file.size + file.lastModified;
            if (uploaded[key]?.fingerprint !== fingerprint)
              uploaded[key] = { fingerprint, id: await upload(file) };
            values[key] = uploaded[key].id;
          } else values[key] = record[key] || "";
        }
      }
      const data = transform ? transform(values) : values;
      const payload = JSON.stringify(data);
      if (lastPayload && payload !== lastPayload)
        requestId = crypto.randomUUID();
      lastPayload = payload;
      await api({
        action: "save",
        table,
        id,
        version: record.version,
        data,
        requestId,
      });
      formDirty = false;
      savingForm = false;
      closePanel(true);
      toast("Data berhasil disimpan.");
      await refresh();
    } catch (error) {
      if ($("form-error")) {
        $("form-error").textContent = error.message;
        $("form-error").hidden = false;
      } else toast(error.message);
    } finally {
      savingForm = false;
      submit.disabled = false;
      submit.textContent = label;
    }
  };
}
function edit(table, id) {
  const record = state[table].find((x) => x.id === id) || {
    status: "Aktif",
    tanggal: today(),
    mulaiIuran: today().slice(0, 7),
    mulaiBulan: today().slice(0, 7),
  };
  if (table === "Surat") record.status = "Diajukan";
  const fields = schema[table]();
  dialog(
    (id ? "Edit " : "Tambah ") + titles[table],
    (table === "Laporan"
      ? '<p class="notice">Jika anonim dipilih, nama Anda disembunyikan pada tampilan laporan pengurus. Pemilik penyimpanan RT tetap memiliki akses teknis ke data.</p>'
      : "") + formHTML(fields, record),
  );
  bindForm(table, record, fields, (values) =>
    table === "Surat" ? { ...values, status: "Diajukan" } : values,
  );
}
function monthRange(start, end) {
  RTCore.check(
    /^\d{4}-\d{2}$/.test(start) && /^\d{4}-\d{2}$/.test(end) && start <= end,
    "Rentang bulan tidak valid.",
  );
  const result = [];
  for (let m = start; m <= end; ) {
    result.push(m);
    if (result.length > 24)
      throw new Error("Maksimal 24 bulan per pembayaran.");
    const [y, n] = m.split("-").map(Number);
    m =
      (n === 12 ? y + 1 : y) +
      "-" +
      String(n === 12 ? 1 : n + 1).padStart(2, "0");
  }
  return result;
}
function payment(kkId, tarifId) {
  if (!state.KK.length || !state.Tarif.length) {
    toast("Tambahkan KK dan tarif iuran terlebih dahulu.");
    return;
  }
  const fields = [
    ["kkId", "Keluarga", optionsFor("KK"), true],
    ["tarifId", "Jenis iuran", optionsFor("Tarif"), true],
    ["awal", "Bulan awal", "month", true],
    ["akhir", "Bulan akhir", "month", true],
    ["tanggal", "Tanggal penerimaan", "date", true],
    ["metode", "Metode", ["Tunai", "Transfer"], true],
    ["bukti", "Bukti pembayaran", "file"],
  ];
  const record = {
    kkId: kkId || state.KK[0].id,
    tarifId: tarifId || state.Tarif[0].id,
    awal: today().slice(0, 7),
    akhir: today().slice(0, 7),
    tanggal: today(),
  };
  dialog(
    "Catat pembayaran iuran",
    '<div class="total"><span>Total pembayaran</span><strong id="payment-total"></strong></div>' +
      formHTML(fields, record),
  );
  const update = () => {
    try {
      const t = state.Tarif.find((t) => t.id === $("f-tarifId").value);
      $("payment-total").textContent = money(
        t.nominal * monthRange($("f-awal").value, $("f-akhir").value).length,
      );
    } catch {
      $("payment-total").textContent = "Periksa rentang bulan";
    }
  };
  $("edit-form").oninput = update;
  update();
  bindForm("Transaksi", record, fields, (v) => ({
    ...v,
    jenis: "Iuran",
    bulan: monthRange(v.awal, v.akhir),
  }));
}
function details(table, id) {
  const r = state[table].find((x) => x.id === id);
  if (!r) return;
  const labels = {
    ...Object.fromEntries(columns[table] || []),
    nik: "NIK",
    keperluan: "Keperluan",
    isi: "Isi",
    alamat: "Alamat",
    catatan: "Catatan pengurus",
    tanggapan: "Tanggapan",
    pekerjaan: "Pekerjaan",
    agama: "Agama",
    tempatLahir: "Tempat lahir",
    statusPerkawinan: "Status perkawinan",
    keterangan: "Keterangan",
    bulan: "Bulan pembayaran",
    alasanBatal: "Alasan pembatalan",
    kontak: "Kontak",
  };
  let body =
    '<dl class="detail-grid">' +
    Object.entries(labels)
      .filter(([k]) => r[k] !== undefined)
      .map(
        ([k, label]) =>
          "<dt>" +
          esc(label) +
          '</dt><dd class="detail">' +
          (Array.isArray(r[k])
            ? r[k].map(monthLabel).map(esc).join(", ")
            : ["kkId", "wargaId", "dompetId", "asetId"].includes(k)
              ? esc(
                  name(
                    {
                      kkId: "KK",
                      wargaId: "Warga",
                      dompetId: "Dompet",
                      asetId: "Aset",
                    }[k],
                    r[k],
                  ),
                )
              : esc(r[k] || "—")) +
          "</dd>",
      )
      .join("") +
    "</dl>";
  if (table === "Surat")
    body +=
      '<h3>Identitas saat pengajuan</h3><p class="detail">' +
      esc(r.snapshot?.nama) +
      "\n" +
      esc(r.snapshot?.alamat) +
      "</p>";
  if (table === "KK")
    body +=
      '<section class="family-members"><h3>Anggota keluarga</h3>' +
      state.Warga.filter((w) => w.kkId === r.id)
        .map(
          (w) =>
            '<div class="row"><div><strong>' +
            esc(w.nama) +
            "</strong><small>" +
            esc(w.hubungan) +
            "</small></div>" +
            button("Lihat", "detail", w.id, "Warga", "small") +
            "</div>",
        )
        .join("") +
      "</section>";
  if (table === "Surat")
    body =
      '<div class="letter-status">' +
      badge(r.status) +
      "<p>" +
      esc(
        {
          Diajukan: "Pengajuan diterima dan menunggu pemeriksaan pengurus.",
          Perbaikan:
            "Perbaiki pengajuan sesuai catatan pengurus, lalu kirim kembali.",
          Terbit: "Surat sudah diterbitkan. Dokumen PDF tersedia di bawah.",
          Ditolak: "Pengajuan ditolak. Periksa catatan pengurus.",
          Dicabut: "Surat ini telah dicabut dan tidak lagi berlaku.",
        }[r.status] || "",
      ) +
      "</p></div>" +
      body;
  if (table === "Laporan")
    body =
      '<div class="status-steps">' +
      ["Masuk", "Diproses", "Selesai"]
        .map(
          (x, i) =>
            '<span class="' +
            (i <= ["Masuk", "Diproses", "Selesai"].indexOf(r.status)
              ? "done"
              : "") +
            '">' +
            x +
            "</span>",
        )
        .join("") +
      "</div>" +
      body;
  const actions = [];
  if (
    canCreate(table) &&
    !["Surat", "Transaksi", "Laporan", "Pinjaman"].includes(table)
  )
    actions.push(button("Edit", "edit", id, table));
  if (table === "Akun" && state.me.role === "admin")
    actions.push(button("Buat tautan undangan", "invite", id, table));
  if (
    table === "Transaksi" &&
    r.status === "Tercatat" &&
    allowed(RTCore.finance)
  )
    actions.push(button("Batalkan transaksi", "cancel", id, table, "danger"));
  if (
    table === "Pinjaman" &&
    r.status === "Dipinjam" &&
    allowed(RTCore.managers)
  )
    actions.push(button("Catat pengembalian", "return", id, table));
  if (table === "Laporan" && allowed(RTCore.managers))
    actions.push(button("Tindak lanjuti", "respond", id, table));
  if (table === "Surat") {
    if (
      r.status === "Perbaikan" &&
      (state.me.role === "warga" || allowed(RTCore.managers))
    )
      actions.push(button("Perbaiki pengajuan", "edit", id, table));
    if (r.status === "Diajukan" && allowed(RTCore.managers)) {
      actions.push(
        button("Minta perbaikan", "revise", id, table),
        button("Tolak", "reject", id, table),
      );
      if (allowed(["admin", "ketua"]))
        actions.push(
          button("Setujui & terbitkan", "approve", id, table, "primary"),
        );
    }
    if (r.status === "Terbit") {
      actions.push(button("Unduh PDF", "pdf", id, table, "primary"));
      if (allowed(RTCore.managers))
        actions.push(button("Cabut surat", "revoke", id, table, "danger"));
    }
  }
  for (const key of ["bukti", "foto"])
    if (r[key]) actions.push(button("Buka lampiran", "file", r[key]));
  dialog(
    titles[table],
    body + '<div class="actions">' + actions.join("") + "</div>",
  );
}
function transition(table, id, kind) {
  const r = state[table].find((x) => x.id === id);
  let fields, transform;
  if (kind === "cancel") {
    fields = [["alasanBatal", "Alasan pembatalan", "textarea", true]];
    transform = (v) => ({ ...v, status: "Batal" });
  }
  if (kind === "respond") {
    fields = [
      ["status", "Status", ["Masuk", "Diproses", "Selesai"], true],
      ["tanggapan", "Tanggapan pengurus", "textarea"],
    ];
  }
  if (kind === "return") {
    fields = [];
    transform = () => ({ status: "Kembali" });
  }
  if (["revise", "reject", "revoke", "approve"].includes(kind)) {
    fields =
      kind === "approve"
        ? []
        : [["catatan", "Catatan pengurus", "textarea", true]];
    transform = (v) => ({
      ...v,
      status: {
        revise: "Perbaikan",
        reject: "Ditolak",
        revoke: "Dicabut",
        approve: "Terbit",
      }[kind],
    });
  }
  dialog(
    kind === "approve" ? "Terbitkan surat?" : "Perbarui " + titles[table],
    '<p class="notice">' +
      (kind === "approve"
        ? "Nomor surat, identitas pemohon, template, dan tanda tangan akan disimpan sebagai versi terbit."
        : "Perubahan ini tercatat dalam riwayat aktivitas.") +
      "</p>" +
      formHTML(fields, r),
  );
  bindForm(table, r, fields, transform);
}
function settingsPage() {
  const r = state.Pengaturan[0],
    fields = schema.Pengaturan();
  $("page").innerHTML =
    '<div class="card settings-layout"><p class="notice">Template mendukung {{nama}}, {{nik}}, {{alamat}}, {{rt}}, {{keperluan}}, dan {{tanggal}}. Unggah gambar tanda tangan PNG/JPG untuk penerbitan surat.</p>' +
    formHTML(fields, r) +
    "</div>";
  bindForm("Pengaturan", r, fields);
}
async function showFile(id) {
  const file = await api({ action: "file.get", id });
  const arr = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([arr], { type: file.mime }));
  if (file.mime.startsWith("image/"))
    dialog(
      file.name,
      '<img src="' + url + '" alt="Lampiran" style="max-width:100%">',
    );
  else {
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function run(fn) {
  try {
    await fn();
  } catch (error) {
    toast(error.message);
  }
}
function login(message = "") {
  $("app").innerHTML =
    '<main class="card login"><a class="brand" href="/"><img src="icons/icon-192.png" alt="" class="login-logo">RT Manager<span>LINGKUNGAN LEBIH DEKAT</span></a><h1>Selamat datang.</h1><p class="muted">Urus kebutuhan keluarga dan lingkungan dari satu tempat.</p><div id="google-box" class="google-box"></div><p id="google-message" role="status"></p><details class="email-login" open><summary>Masuk dengan kode email</summary><form id="login-form"><div class="field"><label for="email">Email terdaftar</label><input id="email" name="email" type="email" required autocomplete="email" value="' +
    esc(new URLSearchParams(location.search).get("email") || "") +
    '"></div><div class="field"><label for="code">Kode masuk dari email</label><input id="code" name="code" autocomplete="one-time-code" maxlength="8" placeholder="8 karakter"></div><div class="actions"><button type="submit" name="mode" value="send">Kirim kode</button><button class="primary" type="submit" name="mode" value="verify">Masuk</button></div><p id="login-message" class="notice" role="status" ' +
    (message ? "" : "hidden") +
    ">" +
    esc(message) +
    '</p></form></details><p class="muted-caption">Gunakan akun yang sudah diundang pengurus RT.</p><a class="button demo-entry" href="?demo=1">Coba dengan data contoh</a><button type="button" class="install-login" data-action="install">Pasang ke layar utama</button></main>';
  RTGoogle.mount($("google-box"), {
    api,
    onSuccess: async () => {
      route = "dashboard";
      await refresh();
    },
  });
  $("login-form").onsubmit = async (e) => {
    e.preventDefault();
    const mode = e.submitter?.value || "verify",
      form = e.target;
    if (mode === "verify" && !$("code").value.trim()) {
      $("code").focus();
      $("login-message").hidden = false;
      $("login-message").textContent =
        "Masukkan kode dari email terlebih dahulu.";
      return;
    }
    for (const b of form.querySelectorAll("button")) b.disabled = true;
    try {
      const result = await api({
        action: mode === "send" ? "auth.send" : "auth.verify",
        email: $("email").value,
        code: $("code").value,
      });
      if (mode === "send") {
        $("login-message").hidden = false;
        $("login-message").textContent = result.message;
        $("code").focus();
      } else {
        route = "dashboard";
        await refresh();
      }
    } catch (error) {
      if ($("login-message")) {
        $("login-message").hidden = false;
        $("login-message").textContent = error.message;
      }
    } finally {
      for (const b of form.querySelectorAll("button")) b.disabled = false;
    }
  };
}
async function verify() {
  const token = new URLSearchParams(location.search).get("verify");
  try {
    const data = await api({ action: "verify", token });
    $("app").innerHTML =
      '<main class="card login"><small>Verifikasi surat RT Manager</small><h1>' +
      esc(data.status === "Terbit" ? "Surat terdaftar" : "Surat dicabut") +
      '</h1><dl class="detail-grid">' +
      [
        ["Nomor", data.nomor],
        ["Jenis", data.jenis],
        ["Penerbit", data.penerbit],
        ["Tanggal", dateLabel(data.terbitPada)],
      ]
        .map(([k, v]) => "<dt>" + k + "</dt><dd>" + esc(v) + "</dd>")
        .join("") +
      "</dl><p>Halaman ini menampilkan catatan penerbitan surat.</p></main>";
  } catch (error) {
    $("app").innerHTML =
      '<main class="card login"><h1>Surat belum terverifikasi</h1><p>' +
      esc(error.message) +
      "</p></main>";
  }
}
document.addEventListener("click", (e) => {
  const target = e.target.closest("[data-action]");
  if (!target) return;
  const { action, id, table } = target.dataset;
  run(async () => {
    if (action === "nav") await navigate(id);
    if (action === "retry") await loadPage();
    if (action === "queue") {
      pageMemory[id] = { ...(pageMemory[id] || {}), status: table };
      await navigate(id);
    }
    if (action === "dues-tab") {
      pageMemory.iuran = { ...(pageMemory.iuran || {}), tab: id };
      renderPage();
    }
    if (action === "google-link") {
      dialog(
        "Hubungkan akun Google",
        "<p>Gunakan akun Google dengan email " +
          esc(state.me.email) +
          '.</p><div id="google-link-box"></div><p id="google-message" role="status"></p>',
      );
      await RTGoogle.mount($("google-link-box"), {
        api,
        link: true,
        onSuccess: async () => {
          closePanel(true);
          await refresh();
          toast("Akun Google terhubung.");
        },
      });
    }
    if (action === "back")
      await navigate(
        navParent(route) !== route ? navParent(route) : "dashboard",
      );
    if (action === "install") await RTPWA.install();
    if (action === "menu")
      document.querySelector(".shell").classList.toggle("menu-open");
    if (action === "close") closePanel();
    if (action === "refresh") {
      if (formDirty && !confirm("Perubahan belum disimpan. Muat ulang data?"))
        return;
      formDirty = false;
      await refresh();
      toast("Data diperbarui.");
    }
    if (action === "create" || action === "edit") {
      await ensureGroup(routeGroups[table]);
      edit(table, id);
    }
    if (action === "detail") {
      await ensureGroup(routeGroups[table]);
      details(table, id);
    }
    if (action === "pay") {
      await ensureGroup("money");
      payment(id, table);
    }
    if (
      [
        "cancel",
        "return",
        "respond",
        "revise",
        "reject",
        "revoke",
        "approve",
      ].includes(action)
    )
      transition(table, id, action);
    if (action === "file") await showFile(id);
    if (action === "pdf") {
      target.disabled = true;
      try {
        await loadScript("qr.js");
        await loadScript("documents.js");
        await RTDocuments.pdf(
          state.Surat.find((x) => x.id === id),
          api,
          demo,
        );
      } finally {
        target.disabled = false;
      }
    }
    if (action === "export") {
      await ensureGroup(routeGroups[table]);
      await loadScript("documents.js");
      RTDocuments.excel(state[table], table);
    }
    if (action === "invite") {
      const result = await api({ action: "invite.link", id });
      dialog(
        "Undangan akun",
        "<p>Kirim tautan ini kepada " +
          esc(result.email) +
          '. Akun baru perlu diaktifkan dalam 7 hari melalui Google atau kode yang dikirim ke email tersebut.</p><label for="invite-url">Tautan undangan</label><input id="invite-url" readonly value="' +
          esc(result.url) +
          '"><p class="muted">Klik kolom lalu salin tautannya.</p>',
      );
      $("invite-url").select();
    }
    if (action === "logout") {
      RTGoogle.logout();
      await api({ action: "logout" });
      location.href = "/";
    }
    if (
      action === "reset" &&
      confirm("Kembalikan seluruh data contoh di browser ini?")
    ) {
      RTDemo.reset();
      await refresh();
    }
  });
});
function watchForm(form) {
  form.addEventListener("input", (e) => {
    formDirty = true;
    e.target.removeAttribute("aria-invalid");
    e.target.parentElement?.querySelector(".field-error")?.remove();
  });
  form.addEventListener("change", () => {
    formDirty = true;
  });
  form.addEventListener(
    "invalid",
    (e) => {
      e.target.setAttribute("aria-invalid", "true");
      if (!e.target.parentElement.querySelector(".field-error")) {
        const hint = document.createElement("small");
        hint.className = "field-error";
        hint.textContent = e.target.validationMessage;
        e.target.parentElement.append(hint);
      }
    },
    true,
  );
}
$("dialog").addEventListener("cancel", (e) => {
  e.preventDefault();
  closePanel();
});
window.addEventListener("beforeunload", (e) => {
  if (formDirty || savingForm) {
    e.preventDefault();
    e.returnValue = "";
  }
});
window.addEventListener("popstate", () => {
  if (!state) return;
  if ($("dialog").open && !closePanel()) {
    history.pushState({}, "", "#" + route);
    return;
  }
  run(() => navigate(location.hash.slice(1) || "dashboard", false));
});
(async () => {
  if (new URLSearchParams(location.search).has("verify")) return verify();
  try {
    await refresh();
  } catch (error) {
    if (error.status === 401) login();
    else if (demo) login(error.message);
    else
      $("app").innerHTML =
        '<main class="card login"><img class="app-logo" src="icons/icon-192.png" alt=""><h1>Belum tersambung</h1><p>' +
        esc(error.message) +
        '</p><a class="button primary" href="/">Coba lagi</a><a class="button" href="?demo=1">Buka data contoh</a></main>';
  }
})();
