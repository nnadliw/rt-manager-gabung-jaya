/* Shared business rules used by the application preview and Apps Script. */
var RTCore = (() => {
  const tables = [
    "KK",
    "Warga",
    "Dompet",
    "Tarif",
    "Transaksi",
    "Surat",
    "Info",
    "Laporan",
    "Aset",
    "Pinjaman",
    "Ronda",
    "Tamu",
    "Pengaturan",
    "Akun",
  ];
  const roles = ["admin", "ketua", "sekretaris", "bendahara", "warga"];
  const managers = ["admin", "ketua", "sekretaris"];
  const finance = ["admin", "ketua", "bendahara"];
  function check(ok, message) {
    if (!ok) throw new Error(message);
  }
  function text(v, max = 200, required = true) {
    const s = String(v == null ? "" : v).trim();
    check(
      (!required || s.length > 0) && s.length <= max,
      "Isian wajib belum lengkap atau terlalu panjang.",
    );
    return s;
  }
  function choice(v, values) {
    check(values.includes(v), "Pilihan tidak valid.");
    return v;
  }
  function month(v) {
    check(/^20\d{2}-(0[1-9]|1[0-2])$/.test(v), "Bulan tidak valid.");
    return v;
  }
  function date(v) {
    check(
      /^20\d{2}-\d{2}-\d{2}$/.test(v) &&
        !isNaN(Date.parse(v)) &&
        new Date(v).toISOString().slice(0, 10) === v,
      "Tanggal tidak valid.",
    );
    return v;
  }
  function amount(v, allowZero = false) {
    const n = Number(v);
    check(
      Number.isSafeInteger(n) && n >= (allowZero ? 0 : 1) && n <= 1000000000,
      "Nominal harus berupa rupiah bulat maksimal 1 miliar.",
    );
    return n;
  }
  function ref(s, table, id, active = true) {
    const r = s[table].find((x) => x.id === id);
    check(
      r && (!active || r.status !== "Nonaktif"),
      table + " tidak ditemukan atau nonaktif.",
    );
    return r;
  }
  function allow(user, allowed) {
    check(
      allowed.includes(user.role),
      "Anda tidak memiliki izin untuk tindakan ini.",
    );
  }
  function active(s, user) {
    check(user && user.status === "Aktif", "Akun tidak aktif.");
    if (user.role === "warga") {
      const w = ref(s, "Warga", user.wargaId);
      ref(s, "KK", w.kkId);
    }
  }
  function ownKK(s, user) {
    return user.role === "warga" ? ref(s, "Warga", user.wargaId).kkId : "";
  }
  function scope(s, user) {
    active(s, user);
    const out = JSON.parse(JSON.stringify(s));
    const settings = out.Pengaturan[0] || {};
    out.Akun = user.role === "admin" ? out.Akun.map(publicUser) : [];
    if (user.role === "warga") {
      const kk = ownKK(s, user);
      out.KK = out.KK.filter((x) => x.id === kk);
      out.Warga = out.Warga.filter((x) => x.kkId === kk);
      out.Transaksi = out.Transaksi.filter(
        (x) => x.kkId === kk && x.jenis === "Iuran",
      );
      out.Surat = out.Surat.filter((x) => x.wargaId === user.wargaId);
      out.Laporan = out.Laporan.filter((x) => x.owner === user.id);
      out.Tamu = [];
      out.Pinjaman = out.Pinjaman.filter((x) => x.kkId === kk);
      out.Info = out.Info.filter((x) => x.status === "Terbit");
    }
    if (user.role === "bendahara") {
      out.Warga = out.Warga.map((x) => ({
        id: x.id,
        kkId: x.kkId,
        nama: x.nama,
        status: x.status,
      }));
      out.Surat = [];
      out.Laporan = [];
      out.Tamu = [];
    }
    if (user.role !== "admin" && user.role !== "ketua") {
      out.Pengaturan = [{ ...settings, signatureFile: "" }];
    }
    out.Laporan = out.Laporan.map((x) =>
      x.anonim ? { ...x, owner: undefined } : x,
    );
    out.kas = balances(s);
    out.me = publicUser(user);
    return out;
  }
  function publicUser(u) {
    return {
      id: u.id,
      email: u.email,
      nama: u.nama,
      role: u.role,
      wargaId: u.wargaId,
      status: u.status,
      version: u.version,
      inviteExpires: u.inviteExpires,
      googleLinked: !!u.googleSub,
    };
  }
  function balances(s) {
    return s.Dompet.map((d) => ({
      id: d.id,
      nama: d.nama,
      saldo: s.Transaksi.filter(
        (t) => t.dompetId === d.id && t.status === "Tercatat",
      ).reduce(
        (n, t) => n + (t.jenis === "Pengeluaran" ? -t.jumlah : t.jumlah),
        0,
      ),
    }));
  }
  function unpaid(s, kkId, tarif, until) {
    const kk = ref(s, "KK", kkId, false);
    const start = [tarif.mulaiBulan, kk.mulaiIuran || tarif.mulaiBulan]
      .sort()
      .at(-1);
    const result = [];
    const end =
      tarif.akhirBulan && tarif.akhirBulan < until ? tarif.akhirBulan : until;
    for (let cursor = start; cursor <= end && result.length < 1200; ) {
      if (
        !s.Transaksi.some(
          (t) =>
            t.status === "Tercatat" &&
            t.jenis === "Iuran" &&
            t.kkId === kkId &&
            t.tarifId === tarif.id &&
            t.bulan.includes(cursor),
        )
      )
        result.push(cursor);
      const [y, m] = cursor.split("-").map(Number);
      cursor =
        (m === 12 ? y + 1 : y) +
        "-" +
        String(m === 12 ? 1 : m + 1).padStart(2, "0");
    }
    return result;
  }
  function mutate(s, user, input, now, secretToken) {
    const localDay = new Date(Date.parse(now) + 7 * 3600000)
      .toISOString()
      .slice(0, 10);
    active(s, user);
    const table = input.table;
    check(tables.includes(table), "Modul tidak dikenal.");
    check(/^[a-zA-Z0-9_-]{1,80}$/.test(input.id), "ID tidak valid.");
    const old = s[table].find((x) => x.id === input.id);
    check(
      !old || Number(input.version) === old.version,
      "Data telah berubah. Muat ulang sebelum mengedit.",
    );
    const d = input.data || {};
    const status = () => choice(d.status, ["Aktif", "Nonaktif"]);
    let record;
    switch (table) {
      case "KK":
        allow(user, managers);
        record = {
          nama: text(d.nama),
          alamat: text(d.alamat, 500),
          mulaiIuran: month(d.mulaiIuran),
          status: status(),
        };
        if (old && d.mulaiIuran !== old.mulaiIuran)
          check(
            !s.Transaksi.some((t) => t.kkId === old.id),
            "Awal iuran KK yang sudah memiliki transaksi terkunci.",
          );
        break;
      case "Warga":
        allow(user, managers);
        ref(s, "KK", d.kkId);
        check(
          /^\d{4}-\d{2}-\d{2}$/.test(d.tanggalLahir) &&
            !isNaN(Date.parse(d.tanggalLahir)) &&
            new Date(d.tanggalLahir).toISOString().slice(0, 10) ===
              d.tanggalLahir &&
            d.tanggalLahir <= localDay,
          "Tanggal lahir tidak valid.",
        );
        check(
          !d.nik || typeof d.nik === "object" || /^\d{16}$/.test(d.nik),
          "NIK harus 16 digit.",
        );
        record = {
          nama: text(d.nama),
          kkId: d.kkId,
          hubungan: choice(d.hubungan, [
            "Kepala keluarga",
            "Suami",
            "Istri",
            "Anak",
            "Orang tua",
            "Lainnya",
          ]),
          jenisKelamin: choice(d.jenisKelamin, ["Laki-laki", "Perempuan"]),
          tempatLahir: text(d.tempatLahir),
          tanggalLahir: d.tanggalLahir,
          statusPerkawinan: choice(d.statusPerkawinan, [
            "Belum kawin",
            "Kawin",
            "Cerai hidup",
            "Cerai mati",
          ]),
          agama: choice(d.agama, [
            "Islam",
            "Kristen",
            "Katolik",
            "Hindu",
            "Buddha",
            "Konghucu",
            "Kepercayaan",
          ]),
          pekerjaan: text(d.pekerjaan, 100, false),
          nik: d.nik || "",
          status: status(),
        };
        check(
          !record.nik ||
            !s.Warga.some(
              (w) =>
                w.id !== input.id &&
                (typeof record.nik === "object"
                  ? w.nik?.fingerprint === record.nik.fingerprint
                  : w.nik === record.nik),
            ),
          "NIK sudah tercatat.",
        );
        break;
      case "Dompet":
        allow(user, finance);
        record = { nama: text(d.nama), status: status() };
        break;
      case "Tarif":
        allow(user, finance);
        ref(s, "Dompet", d.dompetId);
        record = {
          nama: text(d.nama),
          nominal: amount(d.nominal),
          mulaiBulan: month(d.mulaiBulan),
          dompetId: d.dompetId,
          status: status(),
          akhirBulan: d.akhirBulan
            ? month(d.akhirBulan)
            : d.status === "Nonaktif"
              ? localDay.slice(0, 7)
              : "",
        };
        check(
          !record.akhirBulan || record.akhirBulan >= record.mulaiBulan,
          "Akhir tarif mendahului awal tarif.",
        );
        if (old && record.akhirBulan)
          check(
            !s.Transaksi.some(
              (t) =>
                t.tarifId === old.id &&
                t.status === "Tercatat" &&
                t.bulan.some((m) => m > record.akhirBulan),
            ),
            "Ada pembayaran setelah bulan akhir tarif.",
          );
        if (old && s.Transaksi.some((t) => t.tarifId === old.id))
          check(
            record.nominal === old.nominal &&
              record.mulaiBulan === old.mulaiBulan &&
              record.dompetId === old.dompetId,
            "Tarif yang sudah dipakai terkunci. Nonaktifkan dan buat tarif baru.",
          );
        break;
      case "Transaksi": {
        allow(user, finance);
        if (old) {
          check(
            old.status === "Tercatat" && d.status === "Batal",
            "Transaksi hanya dapat dibatalkan.",
          );
          record = {
            ...old,
            status: "Batal",
            alasanBatal: text(d.alasanBatal, 500),
          };
          break;
        }
        const jenis = choice(d.jenis, ["Iuran", "Pemasukan", "Pengeluaran"]);
        record = {
          jenis,
          tanggal: date(d.tanggal),
          metode: choice(d.metode, ["Tunai", "Transfer"]),
          keterangan: text(d.keterangan, 500, false),
          bukti: d.bukti || "",
          status: "Tercatat",
          kkId: "",
          tarifId: "",
          bulan: [],
        };
        if (jenis === "Iuran") {
          const kk = ref(s, "KK", d.kkId),
            tarif = ref(s, "Tarif", d.tarifId, false);
          ref(s, "Dompet", tarif.dompetId);
          check(
            Array.isArray(d.bulan) &&
              d.bulan.length > 0 &&
              d.bulan.length <= 24 &&
              new Set(d.bulan).size === d.bulan.length,
            "Pilih 1–24 bulan berbeda.",
          );
          d.bulan.forEach((m) => {
            month(m);
            check(
              m >= tarif.mulaiBulan && m >= (kk.mulaiIuran || tarif.mulaiBulan),
              "Bulan berada sebelum awal tagihan.",
            );
            check(
              !tarif.akhirBulan || m <= tarif.akhirBulan,
              "Tarif sudah berakhir untuk bulan yang dipilih.",
            );
          });
          check(
            !s.Transaksi.some(
              (t) =>
                t.status === "Tercatat" &&
                t.kkId === d.kkId &&
                t.tarifId === d.tarifId &&
                t.bulan.some((m) => d.bulan.includes(m)),
            ),
            "Ada bulan yang sudah dibayar.",
          );
          Object.assign(record, {
            kkId: kk.id,
            tarifId: tarif.id,
            bulan: d.bulan.slice().sort(),
            jumlah: amount(tarif.nominal * d.bulan.length),
            dompetId: tarif.dompetId,
          });
        } else {
          ref(s, "Dompet", d.dompetId);
          Object.assign(record, {
            jumlah: amount(d.jumlah),
            dompetId: d.dompetId,
          });
        }
        break;
      }
      case "Surat": {
        const settings = s.Pengaturan[0] || {};
        if (
          !old ||
          (["Diajukan", "Perbaikan"].includes(old.status) &&
            d.status === "Diajukan")
        ) {
          if (user.role === "warga")
            check(
              d.wargaId === user.wargaId &&
                (!old || old.wargaId === user.wargaId),
              "Pengajuan hanya untuk diri sendiri.",
            );
          else allow(user, managers);
          const w = ref(s, "Warga", d.wargaId),
            kk = ref(s, "KK", w.kkId);
          record = {
            wargaId: w.id,
            jenis: choice(d.jenis, ["Surat Pengantar", "Surat Domisili"]),
            keperluan: text(d.keperluan, 1500),
            status: "Diajukan",
            snapshot: { ...w, alamat: kk.alamat },
            catatan: old?.catatan || "",
          };
        } else {
          allow(user, managers);
          const next = choice(d.status, [
            "Perbaikan",
            "Ditolak",
            "Terbit",
            "Dicabut",
          ]);
          check(
            (old.status === "Diajukan" && next !== "Dicabut") ||
              (old.status === "Terbit" && next === "Dicabut"),
            "Perubahan status surat tidak valid.",
          );
          record = {
            ...old,
            status: next,
            catatan: text(d.catatan, 500, next !== "Terbit"),
          };
          if (next === "Terbit") {
            allow(user, ["admin", "ketua"]);
            check(
              settings.signatureFile && settings.penandatangan,
              "Lengkapi nama dan gambar tanda tangan di Pengaturan.",
            );
            const year = localDay.slice(0, 4);
            const seq =
              1 +
              Math.max(
                0,
                ...s.Surat.filter((x) => x.tahun === year).map(
                  (x) => x.urut || 0,
                ),
              );
            Object.assign(record, {
              tahun: year,
              urut: seq,
              nomor:
                String(seq).padStart(3, "0") +
                "/" +
                (settings.kodeSurat || "RT") +
                "/" +
                year,
              terbitPada: now,
              token: secretToken,
              penandatangan: settings.penandatangan,
              signatureFile: settings.signatureFile,
              profil: { nama: settings.nama, alamat: settings.alamat },
              isiTemplate:
                old.jenis === "Surat Domisili"
                  ? settings.templateDomisili
                  : settings.templatePengantar,
              disetujuiOleh: user.nama,
            });
          }
        }
        break;
      }
      case "Info":
        allow(user, managers);
        record = {
          judul: text(d.judul),
          jenis: choice(d.jenis, [
            "Pengumuman",
            "Agenda",
            "Tata tertib",
            "Struktur pengurus",
          ]),
          isi: text(d.isi, 10000),
          tanggal: d.tanggal ? date(d.tanggal) : "",
          status: choice(d.status, ["Draf", "Terbit"]),
        };
        break;
      case "Laporan":
        if (!old)
          record = {
            judul: text(d.judul),
            isi: text(d.isi, 5000),
            foto: d.foto || "",
            anonim: !!d.anonim,
            owner: user.id,
            namaPelapor: d.anonim ? "Anonim" : user.nama,
            status: "Masuk",
            tanggapan: "",
          };
        else {
          allow(user, managers);
          record = {
            ...old,
            status: choice(d.status, ["Masuk", "Diproses", "Selesai"]),
            tanggapan: text(d.tanggapan, 3000, false),
          };
        }
        break;
      case "Aset":
        allow(user, managers);
        record = {
          nama: text(d.nama),
          jumlah: amount(d.jumlah, true),
          kondisi: text(d.kondisi, 200),
          status: status(),
        };
        if (old)
          check(
            record.jumlah >=
              s.Pinjaman.filter(
                (p) => p.asetId === old.id && p.status === "Dipinjam",
              ).reduce((n, p) => n + p.jumlah, 0),
            "Jumlah aset kurang dari jumlah dipinjam.",
          );
        break;
      case "Pinjaman":
        allow(user, managers);
        if (old) {
          check(
            old.status === "Dipinjam" && d.status === "Kembali",
            "Status pinjaman tidak valid.",
          );
          record = { ...old, status: "Kembali", kembaliPada: now };
        } else {
          const aset = ref(s, "Aset", d.asetId);
          ref(s, "KK", d.kkId);
          const jumlah = amount(d.jumlah);
          check(
            jumlah +
              s.Pinjaman.filter(
                (p) => p.asetId === aset.id && p.status === "Dipinjam",
              ).reduce((n, p) => n + p.jumlah, 0) <=
              aset.jumlah,
            "Stok aset tidak cukup.",
          );
          record = {
            asetId: aset.id,
            kkId: d.kkId,
            jumlah,
            tanggal: date(d.tanggal),
            rencanaKembali: date(d.rencanaKembali),
            status: "Dipinjam",
          };
          check(
            record.rencanaKembali >= record.tanggal,
            "Tanggal kembali mendahului peminjaman.",
          );
        }
        break;
      case "Ronda":
        allow(user, managers);
        record = {
          tanggal: date(d.tanggal),
          regu: text(d.regu),
          petugas: text(d.petugas, 1500),
          catatan: text(d.catatan, 500, false),
        };
        break;
      case "Tamu":
        allow(user, managers);
        ref(s, "KK", d.kkId, false);
        record = {
          nama: text(d.nama),
          kkId: d.kkId,
          tujuan: text(d.tujuan, 500),
          tanggal: date(d.tanggal),
          kontak: text(d.kontak, 80, false),
        };
        break;
      case "Pengaturan":
        allow(user, ["admin", "ketua"]);
        check(input.id === "rt", "ID pengaturan tidak valid.");
        record = {
          nama: text(d.nama),
          alamat: text(d.alamat, 500),
          kodeSurat: text(d.kodeSurat, 40),
          penandatangan: text(d.penandatangan),
          signatureFile: d.signatureFile || "",
          templatePengantar: text(d.templatePengantar, 10000),
          templateDomisili: text(d.templateDomisili, 10000),
        };
        break;
      case "Akun":
        allow(user, ["admin"]);
        check(
          input.id !== user.id,
          "Akun sendiri tidak dapat diubah melalui menu ini.",
        );
        const email = text(d.email, 254).toLowerCase();
        check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "Email tidak valid.");
        check(
          !s.Akun.some((a) => a.email === email && a.id !== input.id),
          "Email sudah digunakan.",
        );
        const role = choice(d.role, roles);
        if (role === "warga") ref(s, "Warga", d.wargaId);
        record = {
          ...old,
          email,
          nama: text(d.nama),
          role,
          wargaId: role === "warga" ? d.wargaId : "",
          status: status(),
          sessionHash: "",
          otpHash: "",
          inviteExpires: new Date(Date.parse(now) + 7 * 86400000).toISOString(),
          googleSub: old?.email === email ? old.googleSub || "" : "",
          googleNonces: old?.email === email ? old.googleNonces || [] : [],
          activated: old?.email === email ? old.activated || false : false,
        };
        break;
    }
    return {
      table,
      record: {
        ...record,
        id: input.id,
        version: (old?.version || 0) + 1,
        updatedAt: now,
      },
    };
  }
  function empty() {
    return Object.fromEntries(tables.map((t) => [t, []]));
  }
  return {
    tables,
    roles,
    managers,
    finance,
    check,
    scope,
    mutate,
    balances,
    unpaid,
    empty,
    publicUser,
    active,
  };
})();
if (typeof module !== "undefined") module.exports = RTCore;
