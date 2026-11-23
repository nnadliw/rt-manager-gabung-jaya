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
  more: "Lainnya",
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
async function api(input) {
  if (demo) return RTDemo.api(input);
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
  if (res.status === 401) {
    state = null;
    login();
  }
  if (!res.ok || body.error) throw new Error(body.error || "Permintaan gagal.");
  return body.data;
}
async function refresh() {
  state = await api({ action: "snapshot" });
  render();
}
function dialog(title, body) {
  $("dialog-body").innerHTML =
    '<div class="dialog-head"><h2 id="dialog-title">' +
    esc(title) +
    "</h2>" +
    button("Tutup", "close") +
    "</div>" +
    body;
  if (!$("dialog").open) $("dialog").showModal();
}
function navItems() {
  const common = [
    "dashboard",
    "iuran",
    "Surat",
    "Info",
    "Laporan",
    "Aset",
    "Pinjaman",
    "Ronda",
  ];
  if (state.me.role === "warga")
    return ["dashboard", "Warga", ...common.slice(1)];
  if (state.me.role === "bendahara")
    return ["dashboard", "iuran", "Transaksi", "Tarif", "Dompet", "Info"];
  return [
    "dashboard",
    "KK",
    "Warga",
    "iuran",
    "Transaksi",
    "Tarif",
    "Dompet",
    "Surat",
    "Info",
    "Laporan",
    "Aset",
    "Pinjaman",
    "Ronda",
    "Tamu",
    ...(state.me.role === "admin" ? ["Akun", "audit"] : []),
    ...(["admin", "ketua"].includes(state.me.role) ? ["Pengaturan"] : []),
  ];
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
function primaryRoutes() {
  return state.me.role === "bendahara"
    ? ["dashboard", "iuran", "Transaksi", "Info"]
    : ["dashboard", "iuran", "Surat", "Info"];
}
function navButton(value, compact = false) {
  const label =
    {
      dashboard: "Beranda",
      iuran: "Iuran",
      Surat: "Surat",
      Info: "Info RT",
      Transaksi: "Kas",
    }[value] || titles[value];
  return (
    '<button type="button" data-action="nav" data-id="' +
    value +
    '" class="' +
    (route === value ? "active" : "") +
    '"' +
    (route === value ? ' aria-current="page"' : "") +
    ">" +
    icon(routeIcon(value)) +
    "<span>" +
    esc(compact ? label : titles[value]) +
    "</span></button>"
  );
}
function navigate(value, push = true) {
  if (value !== "more" && !navItems().includes(value)) value = "dashboard";
  if ($("dialog").open) $("dialog").close();
  route = value;
  filter = "";
  if (push) history.pushState({ rtRoute: value }, "", "#" + value);
  render();
  window.scrollTo(0, 0);
}
function morePage() {
  return (
    '<div class="profile-card"><span class="profile-avatar">' +
    esc(state.me.nama.charAt(0)) +
    "</span><div><strong>" +
    esc(state.me.nama) +
    "</strong><small>" +
    esc(state.me.email) +
    '</small><span class="role-label">' +
    esc(state.me.role) +
    '</span></div></div><section class="menu-section"><h2>Layanan & administrasi</h2><div class="service-menu">' +
    navItems()
      .filter((r) => r !== "dashboard")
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
    '</div></section><section class="menu-section"><h2>Aplikasi</h2><div class="service-menu"><button type="button" data-action="install">' +
    icon("install") +
    "<span>Pasang ke layar utama</span>" +
    icon("chevron") +
    '</button><button type="button" data-action="refresh">' +
    icon("refresh") +
    "<span>Perbarui data</span>" +
    icon("chevron") +
    '</button><button type="button" data-action="logout" class="danger">' +
    icon("logout") +
    '<span>Keluar dari akun</span></button></div><p class="app-version">RT Manager · versi 1.1</p></section>'
  );
}
function render() {
  if (route !== "more" && !navItems().includes(route)) route = "dashboard";
  const banner = demo
    ? '<div class="demo-banner"><strong>Mode contoh</strong><select id="demo-role" aria-label="Peran demo">' +
      ["admin", "bendahara", "warga"]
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
  const greeting = state.me.role === "warga" ? "Ruang warga" : "Ruang pengurus";
  const title = route === "more" ? "Semua layanan" : titles[route];
  const heading =
    route === "dashboard"
      ? '<div class="welcome"><small>' +
        greeting +
        "</small><h1>Halo, " +
        esc(state.me.nama.split(" ")[0]) +
        "</h1><p>" +
        esc(state.Pengaturan[0]?.nama || "RT Manager") +
        "</p></div>"
      : "<div><h1>" +
        title +
        '</h1><p class="muted">' +
        (descriptions[route] || "") +
        "</p></div>";
  $("app").innerHTML =
    banner +
    '<div class="shell"><aside class="sidebar"><a class="brand" href="' +
    (demo ? "?demo=1" : "/") +
    '"><img src="icons/icon-192.png" alt="">RT Manager</a><p class="sidebar-label">' +
    esc(state.Pengaturan[0]?.nama || "Administrasi RT") +
    '</p><nav aria-label="Navigasi utama">' +
    navItems()
      .map((r) => navButton(r))
      .join("") +
    navButton("more") +
    '</nav></aside><div class="workspace"><header class="topbar"><div class="app-bar-title">' +
    (route === "dashboard"
      ? '<img src="icons/icon-192.png" alt="" class="app-logo"><span>RT Manager</span>'
      : '<button type="button" class="icon-button" data-action="back" aria-label="Kembali ke beranda">' +
        icon("back") +
        "</button><span>" +
        title +
        "</span>") +
    '</div><div class="actions"><button type="button" class="icon-button" data-action="refresh" aria-label="Muat ulang data">' +
    icon("refresh") +
    '</button><button type="button" data-action="nav" data-id="more" class="avatar-button" aria-label="Akun dan layanan">' +
    esc(state.me.nama.charAt(0)) +
    '</button></div></header><main class="content" id="main-content"><div class="pagehead">' +
    heading +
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
    '</div></div><div id="page"></div></main><nav class="bottom-nav" aria-label="Navigasi bawah">' +
    primaryRoutes()
      .map((r) => navButton(r, true))
      .join("") +
    '<button type="button" data-action="nav" data-id="more" class="' +
    (!primaryRoutes().includes(route) ? "active" : "") +
    '"' +
    (route === "more" ? ' aria-current="page"' : "") +
    ">" +
    icon("grid") +
    "<span>Lainnya</span></button></nav></div></div>";
  renderPage();
  if (demo)
    $("demo-role").onchange = async (e) => {
      RTDemo.setRole(e.target.value);
      route = "dashboard";
      history.replaceState({ rtRoute: route }, "", "#dashboard");
      await run(refresh);
    };
}
function renderPage() {
  if (route === "more") $("page").innerHTML = morePage();
  else if (route === "dashboard") $("page").innerHTML = dashboard();
  else if (route === "iuran") $("page").innerHTML = iuran();
  else if (route === "Pengaturan") settingsPage();
  else if (route === "Info" && state.me.role === "warga")
    $("page").innerHTML =
      state.Info.map(
        (x) =>
          '<article class="article"><small>' +
          esc(x.jenis) +
          " · " +
          dateLabel(x.tanggal) +
          "</small><h2>" +
          esc(x.judul) +
          "</h2><p>" +
          esc(x.isi) +
          "</p></article>",
      ).join("") || '<div class="empty">Belum ada informasi terbit.</div>';
  else listPage();
}
function dashboard() {
  const residents = state.Warga.filter((w) => w.status === "Aktif"),
    families = state.KK.filter((k) => k.status === "Aktif"),
    balance = state.kas.reduce((n, k) => n + k.saldo, 0);
  const period = today().slice(0, 7),
    tariffs = state.Tarif.filter((t) => t.status === "Aktif" || t.akhirBulan);
  const due = families.reduce(
    (n, k) =>
      n +
      tariffs.reduce(
        (a, t) => a + RTCore.unpaid(state, k.id, t, period).length * t.nominal,
        0,
      ),
    0,
  );
  const isResident = state.me.role === "warga",
    isTreasurer = state.me.role === "bendahara";
  const cards = [
    ["Saldo kas RT", money(balance), "hero"],
    [isResident ? "Tunggakan keluarga" : "Iuran belum dibayar", money(due), ""],
    [isResident ? "Anggota keluarga" : "Warga aktif", residents.length, ""],
    [
      "Pengajuan surat",
      state.Surat.filter((s) => s.status === "Diajukan").length,
      "",
    ],
  ];
  const graphMonths = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(period + "-01T12:00:00");
    d.setMonth(d.getMonth() - 5 + i);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  });
  const flows = graphMonths.map((m) => {
    const list = state.Transaksi.filter(
      (t) => t.status === "Tercatat" && t.tanggal.startsWith(m),
    );
    return {
      month: m,
      in: list
        .filter((t) => t.jenis !== "Pengeluaran")
        .reduce((n, t) => n + t.jumlah, 0),
      out: list
        .filter((t) => t.jenis === "Pengeluaran")
        .reduce((n, t) => n + t.jumlah, 0),
    };
  });
  const max = Math.max(1, ...flows.flatMap((f) => [f.in, f.out]));
  const age = (w) =>
    Math.floor((Date.now() - Date.parse(w.tanggalLahir)) / (365.25 * 86400000));
  const stats = [
    ["Keluarga aktif", families.length],
    [
      "Laki-laki",
      residents.filter((w) => w.jenisKelamin === "Laki-laki").length,
    ],
    [
      "Perempuan",
      residents.filter((w) => w.jenisKelamin === "Perempuan").length,
    ],
    ["Anak (0–17 tahun)", residents.filter((w) => age(w) < 18).length],
    [
      "Dewasa (18–59 tahun)",
      residents.filter((w) => age(w) >= 18 && age(w) < 60).length,
    ],
    ["Lansia (60+ tahun)", residents.filter((w) => age(w) >= 60).length],
  ];
  const quick = isResident
    ? [
        ["Surat", "letter", "Ajukan surat", "create"],
        ["iuran", "wallet", "Cek iuran", "nav"],
        ["Laporan", "chat", "Lapor warga", "create"],
        ["Ronda", "shield", "Jadwal ronda", "nav"],
      ]
    : [
        [
          "iuran",
          "wallet",
          allowed(RTCore.finance) ? "Catat iuran" : "Cek iuran",
          allowed(RTCore.finance) ? "pay" : "nav",
        ],
        ["Warga", "people", "Data warga", "nav"],
        ["Surat", "letter", "Urus surat", "nav"],
        ["Laporan", "chat", "Laporan", "nav"],
      ];
  const quickAllowed = quick.filter(([r]) => navItems().includes(r));
  return (
    '<section class="balance-card"><div class="balance-label">' +
    icon("wallet") +
    '<span>Saldo kas lingkungan</span><span class="balance-period">' +
    esc(monthLabel(period)) +
    '</span></div><div class="balance-amount">' +
    money(balance) +
    '</div><div class="balance-foot"><span>' +
    state.kas.length +
    " dompet kas</span>" +
    button(
      isResident ? "Lihat iuran" : "Lihat transaksi",
      "nav",
      isResident ? "iuran" : "Transaksi",
      "",
      "balance-link",
    ) +
    '</div></section><div class="quick-actions">' +
    quickAllowed
      .map(
        ([r, i, label, action]) =>
          '<button type="button" data-action="' +
          action +
          '" data-id="' +
          (action === "nav" ? r : "") +
          '" data-table="' +
          (action === "create" ? r : "") +
          '"><span class="quick-icon">' +
          icon(i) +
          "</span><span>" +
          label +
          "</span></button>",
      )
      .join("") +
    '</div><div class="cards stats-cards">' +
    cards
      .slice(1)
      .map(
        ([label, value]) =>
          '<section class="card stat-card"><small>' +
          label +
          '</small><div class="value">' +
          value +
          "</div></section>",
      )
      .join("") +
    '</div><div class="twocol"><div class="stack">' +
    (!isResident
      ? '<section class="card"><h2>Arus kas 6 bulan</h2><div class="graph">' +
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
        '</div><div class="legend"><span>Pemasukan</span><span>Pengeluaran</span></div></section>'
      : "") +
    '<section class="card"><h2>Kabar lingkungan</h2>' +
    state.Info.filter((i) => i.status === "Terbit")
      .slice(-3)
      .reverse()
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
      .join("") +
    (state.Info.length
      ? ""
      : '<p class="muted">Pengumuman akan tampil di sini.</p>') +
    '</section></div><div class="stack"><section class="card"><h2>' +
    (isResident || isTreasurer ? "Kas lingkungan" : "Statistik warga") +
    "</h2>" +
    (isResident || isTreasurer
      ? state.kas
          .map(
            (k) =>
              '<div class="row"><span>' +
              esc(k.nama) +
              "</span><strong>" +
              money(k.saldo) +
              "</strong></div>",
          )
          .join("")
      : stats
          .map(
            ([label, n]) =>
              '<div class="row"><span>' +
              label +
              "</span><strong>" +
              n +
              "</strong></div>",
          )
          .join("")) +
    "</section></div></div>"
  );
}
function iuran() {
  const period = today().slice(0, 7),
    tariffs = state.Tarif.filter((t) => t.status === "Aktif" || t.akhirBulan);
  const rows = [];
  for (const kk of state.KK.filter((k) => k.status === "Aktif"))
    for (const t of tariffs) {
      const due = RTCore.unpaid(state, kk.id, t, period);
      rows.push([
        esc(kk.nama),
        esc(t.nama),
        money(t.nominal),
        due.length
          ? '<span class="sub">' +
            due.map(monthLabel).map(esc).join("<br>") +
            "</span>"
          : "—",
        money(due.length * t.nominal),
        badge(due.length ? "Belum lunas" : "Lunas"),
        allowed(RTCore.finance)
          ? button("Catat bayar", "pay", kk.id, t.id, "small")
          : "",
      ]);
    }
  return (
    '<div class="toolbar"><p class="muted">Tagihan sampai ' +
    monthLabel(period) +
    "</p>" +
    (allowed(RTCore.finance)
      ? button("Catat pembayaran", "pay", "", "", "primary")
      : "") +
    "</div>" +
    tableHTML(
      [
        "Keluarga",
        "Jenis iuran",
        "Per bulan",
        "Belum dibayar",
        "Total",
        "Status",
        "",
      ],
      rows,
    ) +
    '<h2 style="margin-top:2rem">Riwayat pembayaran</h2>' +
    tableHTML(
      ["Tanggal", "Keluarga", "Bulan", "Jumlah", "Status", ""],
      state.Transaksi.filter((t) => t.jenis === "Iuran")
        .slice(-30)
        .reverse()
        .map((t) => [
          dateLabel(t.tanggal),
          esc(name("KK", t.kkId)),
          t.bulan.map(monthLabel).map(esc).join(", "),
          money(t.jumlah),
          badge(t.status),
          button("Lihat", "detail", t.id, "Transaksi", "small"),
        ]),
    ) +
    '<p class="muted-caption">Pembayaran tunai atau transfer dicatat pengurus setelah dana diterima.</p>'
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
function listPage() {
  $("page").innerHTML =
    '<div class="toolbar"><input id="search" type="search" aria-label="Cari data" placeholder="Cari nama atau isi data…" value="' +
    esc(filter) +
    '"><small id="count"></small></div><div id="table"></div>';
  updateTable();
  $("search").oninput = (e) => {
    filter = e.target.value;
    updateTable();
  };
}
function updateTable() {
  const rows = (state[route] || [])
    .filter((r) =>
      JSON.stringify(r).toLowerCase().includes(filter.toLowerCase()),
    )
    .slice();
  if (route !== "audit") rows.reverse();
  $("count").textContent = rows.length + " catatan";
  $("table").innerHTML = tableHTML(
    [...columns[route].map((c) => c[1]), ""],
    rows.map((r) => [
      ...columns[route].map(([k]) => cell(k, r[k])),
      route === "audit" ? "" : button("Lihat", "detail", r.id, route, "small"),
    ]),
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
    fields.map((f) => fieldHTML(f, record[f[0]] ?? "")).join("") +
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
  form.onsubmit = async (event) => {
    event.preventDefault();
    const submit = form.querySelector("[type=submit]");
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
      $("dialog").close();
      await refresh();
      toast("Data berhasil disimpan.");
    } catch (error) {
      $("form-error").textContent = error.message;
      $("form-error").hidden = false;
    } finally {
      submit.disabled = false;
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
    '<main class="card login"><a class="brand" href="/"><img src="icons/icon-192.png" alt="" class="login-logo">RT Manager<span>ADMINISTRASI LINGKUNGAN</span></a><h1>Selamat datang</h1><p class="muted">Masuk untuk mengurus kebutuhan lingkungan dan keluarga.</p><form id="login-form"><div class="field"><label for="email">Email terdaftar</label><input id="email" name="email" type="email" required autocomplete="email" value="' +
    esc(new URLSearchParams(location.search).get("email") || "") +
    '"></div><div class="field"><label for="code">Kode masuk dari email</label><input id="code" name="code" autocomplete="one-time-code" maxlength="8" placeholder="8 karakter"></div><button class="primary" name="mode" value="send">Kirim kode masuk</button><button name="mode" value="verify">Masuk</button><p id="login-message" class="notice" ' +
    (message ? "" : "hidden") +
    ">" +
    esc(message) +
    '</p></form><p class="muted-caption">Belum mendapat akses? Minta undangan dari pengurus RT.</p><a class="button demo-entry" href="?demo=1">Coba dengan data contoh</a><button type="button" class="install-login" data-action="install">Pasang ke layar utama</button></main>';
  $("login-form").onsubmit = async (e) => {
    e.preventDefault();
    const mode = e.submitter.value,
      form = e.target;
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
      } else await refresh();
    } catch (error) {
      $("login-message").hidden = false;
      $("login-message").textContent = error.message;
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
    if (action === "nav") navigate(id);
    if (action === "back") navigate("dashboard");
    if (action === "install") await RTPWA.install();
    if (action === "menu")
      document.querySelector(".shell").classList.toggle("menu-open");
    if (action === "close") $("dialog").close();
    if (action === "refresh") {
      await refresh();
      toast("Data diperbarui.");
    }
    if (action === "create" || action === "edit") edit(table, id);
    if (action === "detail") details(table, id);
    if (action === "pay") payment(id, table);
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
        await RTDocuments.pdf(
          state.Surat.find((x) => x.id === id),
          api,
          demo,
        );
      } finally {
        target.disabled = false;
      }
    }
    if (action === "export") RTDocuments.excel(state[table], table);
    if (action === "invite") {
      const result = await api({ action: "invite.link", id });
      dialog(
        "Undangan akun",
        "<p>Kirim tautan ini kepada " +
          esc(result.email) +
          '. Akun baru perlu diaktifkan dalam 7 hari melalui kode yang dikirim ke email tersebut.</p><label for="invite-url">Tautan undangan</label><input id="invite-url" readonly value="' +
          esc(result.url) +
          '"><p class="muted">Klik kolom lalu salin tautannya.</p>',
      );
      $("invite-url").select();
    }
    if (action === "logout") {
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
window.addEventListener("popstate", () => {
  if (!state) return;
  if ($("dialog").open) {
    $("dialog").close();
  }
  navigate(location.hash.slice(1) || "dashboard", false);
});
(async () => {
  if (new URLSearchParams(location.search).has("verify")) return verify();
  try {
    await refresh();
  } catch (error) {
    login(demo || !navigator.onLine ? error.message : "");
  }
})();
