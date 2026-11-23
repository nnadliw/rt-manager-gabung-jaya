/* Read models shared by Apps Script and the explicitly selected sample mode. */
var RTViews = (() => {
  const groups = {
    home: [
      "Warga",
      "KK",
      "Dompet",
      "Tarif",
      "Transaksi",
      "Surat",
      "Laporan",
      "Info",
      "Ronda",
    ],
    people: ["KK", "Warga"],
    money: ["KK", "Warga", "Dompet", "Tarif", "Transaksi"],
    letters: ["KK", "Warga", "Surat"],
    reports: ["Laporan"],
    info: ["Info", "Ronda"],
    assets: ["Aset", "Pinjaman", "KK"],
    guests: ["Tamu", "KK"],
    accounts: ["Akun", "Warga", "KK"],
    settings: ["Pengaturan"],
    audit: [],
  };
  function allowed(role, group) {
    if (!groups[group]) return false;
    if (group === "accounts" || group === "audit") return role === "admin";
    if (group === "settings") return ["admin", "ketua"].includes(role);
    if (group === "guests") return RTCore.managers.includes(role);
    if (role === "bendahara") return ["home", "money", "info"].includes(group);
    return true;
  }
  function plan(group) {
    return [
      ...new Set([
        "Akun",
        "Warga",
        "KK",
        "Pengaturan",
        ...(groups[group] || []),
      ]),
    ];
  }
  function meta(s, u) {
    return {
      me: RTCore.publicUser(u),
      Pengaturan: [
        {
          nama: s.Pengaturan[0]?.nama || "RT Manager",
          alamat: s.Pengaturan[0]?.alamat || "",
        },
      ],
    };
  }
  function home(s, u, now) {
    const v = RTCore.scope(s, u),
      period = now.slice(0, 7),
      res = v.Warga.filter((w) => w.status === "Aktif"),
      kk = v.KK.filter((k) => k.status === "Aktif");
    const tariffs = v.Tarif.filter((t) => t.status === "Aktif" || t.akhirBulan);
    const due = kk.reduce(
      (n, k) =>
        n +
        tariffs.reduce(
          (a, t) => a + RTCore.unpaid(v, k.id, t, period).length * t.nominal,
          0,
        ),
      0,
    );
    const age = (w) =>
      Math.floor(
        (Date.parse(now) - Date.parse(w.tanggalLahir)) / (365.25 * 86400000),
      );
    const flows = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(period + "-01T12:00:00Z");
      d.setUTCMonth(d.getUTCMonth() - 5 + i);
      const month = d.toISOString().slice(0, 7);
      const tx = v.Transaksi.filter(
        (t) => t.status === "Tercatat" && t.tanggal.startsWith(month),
      );
      return {
        month,
        in: tx
          .filter((t) => t.jenis !== "Pengeluaran")
          .reduce((a, t) => a + t.jumlah, 0),
        out: tx
          .filter((t) => t.jenis === "Pengeluaran")
          .reduce((a, t) => a + t.jumlah, 0),
      };
    });
    return {
      period,
      due,
      residents: res.length,
      families: kk.length,
      balance: v.kas.reduce((a, k) => a + k.saldo, 0),
      kas: v.kas,
      letters: v.Surat.filter((x) => x.status === "Diajukan").length,
      revision: v.Surat.filter((x) => x.status === "Perbaikan").length,
      reports: v.Laporan.filter((x) => x.status !== "Selesai").length,
      recentLetters: v.Surat.slice(-3)
        .reverse()
        .map((x) => ({ id: x.id, jenis: x.jenis, status: x.status })),
      news: v.Info.filter((x) => x.status === "Terbit")
        .slice(-3)
        .reverse()
        .map((x) => ({
          id: x.id,
          judul: x.judul,
          jenis: x.jenis,
          tanggal: x.tanggal,
        })),
      rounds: v.Ronda.filter((x) => x.tanggal >= now.slice(0, 10))
        .sort((a, b) => a.tanggal.localeCompare(b.tanggal))
        .slice(0, 2),
      stats: [
        ["Keluarga aktif", kk.length],
        ["Laki-laki", res.filter((w) => w.jenisKelamin === "Laki-laki").length],
        ["Perempuan", res.filter((w) => w.jenisKelamin === "Perempuan").length],
        ["Anak (0–17 tahun)", res.filter((w) => age(w) < 18).length],
        [
          "Dewasa (18–59 tahun)",
          res.filter((w) => age(w) >= 18 && age(w) < 60).length,
        ],
        ["Lansia (60+ tahun)", res.filter((w) => age(w) >= 60).length],
      ],
      flows: u.role === "warga" ? [] : flows,
    };
  }
  function project(s, u, group, history = [], now = new Date().toISOString()) {
    RTCore.check(
      allowed(u.role, group),
      "Anda tidak memiliki izin membuka modul ini.",
    );
    if (group === "home")
      return { ...meta(s, u), home: home(s, u, now), updatedAt: now };
    const v = RTCore.scope(s, u),
      out = { ...meta(s, u), updatedAt: now };
    for (const table of groups[group]) out[table] = v[table];
    // Reference data is scoped before leaving the server.
    if (["letters", "money", "accounts"].includes(group)) {
      out.Warga = v.Warga;
      out.KK = v.KK;
    }
    if (group === "money") out.kas = v.kas;
    if (group === "settings") out.Pengaturan = v.Pengaturan;
    if (group === "audit")
      out.audit = history
        .slice()
        .sort((a, b) => String(b.waktu).localeCompare(String(a.waktu)))
        .slice(0, 500);
    return out;
  }
  return { groups, allowed, plan, meta, home, project };
})();
if (typeof module !== "undefined") module.exports = RTViews;
