/* Explicit local sample mode. Production never silently falls back to samples. */
const RTDemo = (() => {
  const key = "rt-manager-v1-demo";
  let role = sessionStorage.getItem(key + "-role") || "admin";
  function initial() {
    const s = RTCore.empty(),
      today = new Date().toISOString().slice(0, 10),
      month = today.slice(0, 7);
    const base = {
      version: 1,
      updatedAt: new Date().toISOString(),
      status: "Aktif",
    };
    s.Pengaturan = [
      {
        ...base,
        id: "rt",
        nama: "RT 05 / RW 02 · Sukamaju",
        alamat: "Kelurahan Sukamaju, Kecamatan Sukasari",
        kodeSurat: "RT05-RW02",
        penandatangan: "Budi Santoso",
        signatureFile: "contoh-tanda-tangan",
        templatePengantar:
          "Yang bertanda tangan di bawah ini menerangkan bahwa {{nama}} adalah warga {{rt}}, beralamat di {{alamat}}.\n\nSurat pengantar ini dibuat untuk {{keperluan}}.",
        templateDomisili:
          "Dengan ini menerangkan bahwa {{nama}} berdomisili di {{alamat}}.\n\nSurat ini digunakan untuk {{keperluan}}.",
      },
    ];
    s.Dompet = [
      { ...base, id: "umum", nama: "Kas Umum" },
      { ...base, id: "sosial", nama: "Kas Sosial" },
    ];
    s.Tarif = [
      {
        ...base,
        id: "iuran",
        nama: "Iuran lingkungan",
        nominal: 50000,
        mulaiBulan: month,
        dompetId: "umum",
      },
    ];
    [
      "Rina Wulandari",
      "Arif Nugraha",
      "Dewi Lestari",
      "Agus Prasetyo",
      "Sari Handayani",
    ].forEach((nama, i) => {
      s.KK.push({
        ...base,
        id: "kk-" + i,
        nama,
        alamat: "Jl. Melati No. " + (i + 7),
        mulaiIuran: month,
      });
      s.Warga.push({
        ...base,
        id: "w-" + i,
        kkId: "kk-" + i,
        nama,
        hubungan: "Kepala keluarga",
        jenisKelamin: i % 2 ? "Laki-laki" : "Perempuan",
        tempatLahir: "Bandung",
        tanggalLahir: "1990-04-12",
        statusPerkawinan: "Kawin",
        agama: "Islam",
        pekerjaan: "Wiraswasta",
        nik: "",
      });
    });
    s.Akun = [
      {
        ...base,
        id: "admin",
        nama: "Pengurus RT",
        email: "pengurus@example.com",
        role: "admin",
        activated: true,
      },
      {
        ...base,
        id: "bendahara",
        nama: "Bendahara RT",
        email: "kas@example.com",
        role: "bendahara",
        activated: true,
      },
      {
        ...base,
        id: "warga",
        nama: "Rina Wulandari",
        email: "rina@example.com",
        role: "warga",
        wargaId: "w-0",
        activated: true,
      },
    ];
    s.Transaksi = [
      {
        ...base,
        id: "saldo",
        jenis: "Pemasukan",
        jumlah: 1350000,
        dompetId: "umum",
        tanggal: today,
        keterangan: "Saldo awal",
        metode: "Tunai",
        bulan: [],
        status: "Tercatat",
      },
    ];
    s.Info = [
      {
        ...base,
        id: "kerja-bakti",
        jenis: "Agenda",
        judul: "Kerja bakti lingkungan",
        isi: "Mari membersihkan saluran air dan area taman bersama. Bawa peralatan kebersihan dari rumah.",
        tanggal: today,
        status: "Terbit",
      },
      {
        ...base,
        id: "info",
        jenis: "Pengumuman",
        judul: "Layanan RT sekarang lebih dekat",
        isi: "Cek iuran, ajukan surat, dan ikuti kabar lingkungan melalui RT Manager.",
        tanggal: today,
        status: "Terbit",
      },
    ];
    s.Aset = [
      {
        ...base,
        id: "kursi",
        nama: "Kursi lipat",
        jumlah: 30,
        kondisi: "Baik",
      },
    ];
    s.Ronda = [
      {
        ...base,
        id: "regu",
        tanggal: today,
        regu: "Regu Melati",
        petugas: "Arif Nugraha, Agus Prasetyo",
        catatan: "Berkumpul di pos ronda pukul 22.00",
      },
    ];
    const canvas = document.createElement("canvas");
    canvas.width = 500;
    canvas.height = 150;
    const ctx = canvas.getContext("2d");
    ctx.font = "italic 54px Georgia";
    ctx.fillStyle = "#234c3c";
    ctx.fillText("CONTOH", 25, 90);
    return {
      s,
      files: {
        "contoh-tanda-tangan": {
          name: "Tanda tangan contoh.png",
          mime: "image/png",
          base64: canvas.toDataURL("image/png").split(",")[1],
        },
      },
      audit: [],
      requests: {},
    };
  }
  function read() {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : initial();
  }
  async function api(input) {
    const db = read(),
      u = ["ketua", "sekretaris"].includes(role)
        ? {
            ...db.s.Akun.find((x) => x.id === "admin"),
            role,
            nama: role === "ketua" ? "Ketua RT" : "Sekretaris RT",
          }
        : db.s.Akun.find((x) => x.id === role),
      now = new Date().toISOString();
    let result;
    if (input.action === "boot") return RTViews.meta(db.s, u);
    if (input.action === "module")
      return RTViews.project(db.s, u, input.group, db.audit, now);

    if (input.action === "snapshot") {
      result = RTCore.scope(db.s, u);
      result.audit = u.role === "admin" ? db.audit : [];
      return result;
    }
    if (input.action === "file.upload") {
      const id = crypto.randomUUID();
      db.files[id] = input;
      result = { id };
    }
    if (input.action === "file.get") return db.files[input.id];
    if (input.action === "invite.link")
      return {
        url: location.origin + "/?demo=1",
        email: db.s.Akun.find((x) => x.id === input.id)?.email,
      };
    if (input.action === "verify") {
      const l = db.s.Surat.find((x) => x.token === input.token);
      if (!l)
        throw new Error("Surat demo hanya tersedia pada browser pembuatnya.");
      return {
        nomor: l.nomor,
        jenis: l.jenis,
        status: l.status,
        terbitPada: l.terbitPada,
        penerbit: l.profil.nama,
      };
    }
    if (input.action === "save") {
      if (db.requests[input.requestId]) return db.requests[input.requestId];
      const { table, record } = RTCore.mutate(
        db.s,
        u,
        input,
        now,
        crypto.randomUUID(),
      );
      const index = db.s[table].findIndex((x) => x.id === record.id);
      if (index < 0) db.s[table].push(record);
      else db.s[table][index] = record;
      db.audit.unshift({
        waktu: now,
        pelaku: u.email,
        aksi: "Simpan " + table,
        table,
        id: record.id,
        version: record.version,
      });
      result = { id: record.id };
      db.requests[input.requestId] = result;
    }
    if (input.action === "logout") return {};
    localStorage.setItem(key, JSON.stringify(db));
    return result;
  }
  return {
    api,
    setRole(value) {
      role = value;
      sessionStorage.setItem(key + "-role", role);
    },
    getRole: () => role,
    reset() {
      localStorage.removeItem(key);
    },
  };
})();
