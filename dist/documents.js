const RTDocuments = (() => {
  function download(blob, filename) {
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function qr(url) {
    const code = new window.DemoQR(-1, 0);
    code.addData(url);
    code.make();
    const n = code.getModuleCount(),
      c = document.createElement("canvas");
    c.width = c.height = (n + 8) * 6;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "black";
    for (let r = 0; r < n; r++)
      for (let col = 0; col < n; col++)
        if (code.isDark(r, col)) ctx.fillRect((col + 4) * 6, (r + 4) * 6, 6, 6);
    return c;
  }
  function pdfBlob(pages) {
    const enc = new TextEncoder(),
      parts = [],
      offsets = [0];
    let offset = 0;
    const add = (v) => {
      const bytes = typeof v === "string" ? enc.encode(v) : v;
      parts.push(bytes);
      offset += bytes.length;
    };
    const object = (id, body) => {
      offsets[id] = offset;
      add(id + " 0 obj\n" + body + "\nendobj\n");
    };
    add("%PDF-1.4\n");
    object(1, "<< /Type /Catalog /Pages 2 0 R >>");
    object(
      2,
      "<< /Type /Pages /Kids [" +
        pages.map((_, i) => 3 + i * 3 + " 0 R").join(" ") +
        "] /Count " +
        pages.length +
        " >>",
    );
    pages.forEach((canvas, i) => {
      const page = 3 + i * 3,
        img = page + 1,
        content = page + 2;
      object(
        page,
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im " +
          img +
          " 0 R >> >> /Contents " +
          content +
          " 0 R >>",
      );
      const data = Uint8Array.from(
        atob(canvas.toDataURL("image/jpeg", 0.93).split(",")[1]),
        (c) => c.charCodeAt(0),
      );
      offsets[img] = offset;
      add(
        img +
          " 0 obj\n<< /Type /XObject /Subtype /Image /Width " +
          canvas.width +
          " /Height " +
          canvas.height +
          " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " +
          data.length +
          " >>\nstream\n",
      );
      add(data);
      add("\nendstream\nendobj\n");
      const commands = "q 595 0 0 842 0 0 cm /Im Do Q\n";
      object(
        content,
        "<< /Length " +
          commands.length +
          " >>\nstream\n" +
          commands +
          "endstream",
      );
    });
    const cross = offset;
    add(
      "xref\n0 " +
        offsets.length +
        "\n0000000000 65535 f \n" +
        offsets
          .slice(1)
          .map((o) => String(o).padStart(10, "0") + " 00000 n \n")
          .join("") +
        "trailer\n<< /Size " +
        offsets.length +
        " /Root 1 0 R >>\nstartxref\n" +
        cross +
        "\n%%EOF",
    );
    return new Blob(parts, { type: "application/pdf" });
  }
  async function pdf(letter, api, demo) {
    if (letter.status !== "Terbit") throw new Error("Surat belum terbit.");
    const file = await api({ action: "file.get", id: letter.signatureFile });
    const sig = new Image();
    sig.src = "data:" + file.mime + ";base64," + file.base64;
    await sig.decode();
    const url =
      location.origin +
      "/?verify=" +
      encodeURIComponent(letter.token) +
      (demo ? "&demo=1" : "");
    const code = qr(url),
      pages = [];
    let c, ctx, y;
    const margin = 100,
      width = 1040;
    function page() {
      c = document.createElement("canvas");
      c.width = 1240;
      c.height = 1754;
      ctx = c.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = "#172a22";
      ctx.font = "bold 32px Georgia";
      ctx.fillText(letter.profil.nama, margin, 110, width);
      ctx.font = "23px Arial";
      ctx.fillText(letter.profil.alamat || "", margin, 153, width);
      ctx.fillRect(margin, 180, width, 2);
      y = 245;
      pages.push(c);
    }
    function line(value, font = "28px Georgia", step = 43) {
      if (y > 1450) page();
      ctx.font = font;
      ctx.fillText(value, margin, y);
      y += step;
    }
    function paragraph(text, font = "28px Georgia") {
      ctx.font = font;
      for (const raw of String(text || "").split("\n")) {
        let current = "";
        for (const char of raw) {
          ctx.font = font;
          if (ctx.measureText(current + char).width > width) {
            const space = current.lastIndexOf(" ");
            if (space > 0) {
              line(current.slice(0, space), font);
              current = current.slice(space + 1);
            } else {
              line(current, font);
              current = "";
            }
          }
          current += char;
        }
        line(current, font);
      }
    }
    page();
    paragraph(letter.jenis.toUpperCase(), "bold 35px Georgia");
    paragraph("Nomor " + letter.nomor, "25px Arial");
    y += 30;
    const s = letter.snapshot;
    for (const [key, value] of [
      ["Nama", s.nama],
      ["NIK", s.nik],
      ["Jenis kelamin", s.jenisKelamin],
      [
        "Tempat / tanggal lahir",
        [s.tempatLahir, s.tanggalLahir].filter(Boolean).join(", "),
      ],
      ["Status perkawinan", s.statusPerkawinan],
      ["Agama", s.agama],
      ["Pekerjaan", s.pekerjaan],
      ["Alamat", s.alamat],
    ])
      paragraph(key + " — " + (value || "—"), "26px Arial");
    y += 35;
    const vars = {
      nama: s.nama,
      nik: s.nik || "—",
      alamat: s.alamat,
      rt: letter.profil.nama,
      keperluan: letter.keperluan,
      tanggal: new Date(letter.terbitPada).toLocaleDateString("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    };
    paragraph(
      letter.isiTemplate.replace(
        /\{\{(nama|nik|alamat|rt|keperluan|tanggal)\}\}/g,
        (_, key) => vars[key],
      ),
    );
    if (y > 1140) page();
    y += 60;
    ctx.font = "25px Georgia";
    ctx.fillText(vars.tanggal, 780, y);
    ctx.fillText("Pengurus RT", 780, y + 45);
    const ratio = Math.min(310 / sig.width, 140 / sig.height);
    ctx.drawImage(sig, 780, y + 65, sig.width * ratio, sig.height * ratio);
    ctx.font = "bold 27px Georgia";
    ctx.fillText(letter.penandatangan, 780, y + 240, 350);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(code, margin, y, 215, 215);
    ctx.imageSmoothingEnabled = true;
    ctx.font = "21px Arial";
    ctx.fillText("Pindai untuk verifikasi", margin, y + 245);
    pages.forEach((canvas, i) => {
      const cx = canvas.getContext("2d");
      cx.fillStyle = "#607066";
      cx.font = "20px Arial";
      cx.fillText(
        (demo ? "DATA CONTOH · " : "") + letter.nomor,
        margin,
        1650,
        800,
      );
      cx.fillText(i + 1 + " / " + pages.length, 1060, 1650);
    });
    download(
      pdfBlob(pages),
      letter.nomor.replace(/[^a-zA-Z0-9_-]/g, "-") + ".pdf",
    );
  }
  const xml = (s) =>
    String(s ?? "")
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
      .replace(
        /[&<>"']/g,
        (c) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&apos;",
          })[c],
      );
  function zip(files) {
    const enc = new TextEncoder(),
      parts = [],
      central = [];
    let offset = 0;
    function crc32(data) {
      let crc = -1;
      for (const b of data) {
        crc ^= b;
        for (let i = 0; i < 8; i++)
          crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
      return (crc ^ -1) >>> 0;
    }
    function header(size) {
      const arr = new Uint8Array(size);
      return [arr, new DataView(arr.buffer)];
    }
    for (const [name, content] of Object.entries(files)) {
      const n = enc.encode(name),
        data = enc.encode(content),
        crc = crc32(data);
      const [local, v] = header(30);
      v.setUint32(0, 0x04034b50, true);
      v.setUint16(4, 20, true);
      v.setUint32(14, crc, true);
      v.setUint32(18, data.length, true);
      v.setUint32(22, data.length, true);
      v.setUint16(26, n.length, true);
      parts.push(local, n, data);
      const [entry, e] = header(46);
      e.setUint32(0, 0x02014b50, true);
      e.setUint16(4, 20, true);
      e.setUint16(6, 20, true);
      e.setUint32(16, crc, true);
      e.setUint32(20, data.length, true);
      e.setUint32(24, data.length, true);
      e.setUint16(28, n.length, true);
      e.setUint32(42, offset, true);
      central.push(entry, n);
      offset += 30 + n.length + data.length;
    }
    const centralLength = central.reduce((n, b) => n + b.length, 0),
      [end, e] = header(22);
    e.setUint32(0, 0x06054b50, true);
    e.setUint16(8, Object.keys(files).length, true);
    e.setUint16(10, Object.keys(files).length, true);
    e.setUint32(12, centralLength, true);
    e.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  }
  function excel(rows, title) {
    const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter(
      (k) => !["token", "signatureFile", "snapshot"].includes(k),
    );
    const data = [
      keys,
      ...rows.map((r) =>
        keys.map((k) =>
          typeof r[k] === "object" ? JSON.stringify(r[k]) : r[k],
        ),
      ),
    ];
    const sheet =
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
      data
        .map(
          (row, i) =>
            '<row r="' +
            (i + 1) +
            '">' +
            row
              .map((value) =>
                typeof value === "number"
                  ? "<c><v>" + value + "</v></c>"
                  : '<c t="inlineStr"><is><t xml:space="preserve">' +
                    xml(value) +
                    "</t></is></c>",
              )
              .join("") +
            "</row>",
        )
        .join("") +
      "</sheetData></worksheet>";
    const files = {
      "[Content_Types].xml":
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
      "_rels/.rels":
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      "xl/workbook.xml":
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' +
        xml(title) +
        '" sheetId="1" r:id="rId1"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels":
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      "xl/worksheets/sheet1.xml": sheet,
    };
    download(zip(files), title + ".xlsx");
  }
  return { pdf, excel, pdfBlob, zip };
})();
