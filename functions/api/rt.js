const encoder = new TextEncoder();
const base64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const bytes = (value) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
function json(value, status = 200, extra = {}) {
  return Response.json(value, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extra,
    },
  });
}
async function key(secret) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode("RT-Manager-NIK-v1:" + secret),
  );
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}
async function encrypt(value, secret) {
  if (!/^\d{16}$/.test(value)) throw new Error("NIK harus 16 digit.");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await key(secret),
    encoder.encode(value),
  );
  const hkey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const fingerprint = base64(
    await crypto.subtle.sign("HMAC", hkey, encoder.encode("nik:" + value)),
  );
  return { v: 1, iv: base64(iv), cipher: base64(cipher), fingerprint };
}
async function decrypt(value, secret) {
  if (!value || typeof value !== "object") return value;
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes(value.iv) },
      await key(secret),
      bytes(value.cipher),
    ),
  );
}
export async function onRequest({ request, env }) {
  if (request.method !== "POST") return json({ error: "Gunakan POST." }, 405);
  const origin = request.headers.get("Origin");
  if (origin !== new URL(request.url).origin)
    return json({ error: "Asal permintaan tidak diizinkan." }, 403);
  if (!request.headers.get("Content-Type")?.startsWith("application/json"))
    return json({ error: "Format tidak didukung." }, 415);
  if (!env.SCRIPT_URL || !env.BRIDGE_SECRET || !env.DATA_KEY)
    return json(
      { error: "Koneksi belum dipasang. Ikuti panduan MULAI-DI-SINI.html." },
      503,
    );
  const raw = await request.text();
  if (raw.length > 1550000)
    return json({ error: "Permintaan terlalu besar." }, 413);
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    return json({ error: "Permintaan tidak valid." }, 400);
  }
  const allowed = [
    "auth.send",
    "auth.verify",
    "snapshot",
    "save",
    "logout",
    "verify",
    "file.get",
    "file.upload",
    "invite.link",
  ];
  if (!input || !allowed.includes(input.action))
    return json({ error: "Tindakan tidak dikenal." }, 400);
  const cookie = /rt_session=([a-f0-9]{64})(?:;|$)/.exec(
    request.headers.get("Cookie") || "",
  );
  try {
    // Never accept a secret or a session supplied in the request body.
    const body = {
      ...input,
      secret: env.BRIDGE_SECRET,
      session: cookie?.[1] || "",
    };
    if (body.action === "save" && body.table === "Warga") {
      body.data = { ...body.data };
      if (body.data.nik)
        body.data.nik = await encrypt(body.data.nik, env.DATA_KEY);
    }
    const upstream = await fetch(env.SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body),
      redirect: "follow",
      signal: AbortSignal.timeout(45000),
    });
    if (!upstream.ok)
      throw new Error(
        "Backend tidak merespons. Periksa deployment Apps Script.",
      );
    const result = await upstream.json();
    if (result.error)
      return json(result, /Sesi berakhir/.test(result.error) ? 401 : 400);
    const headers = {};
    if (body.action === "auth.verify" && result.data.session) {
      headers["Set-Cookie"] =
        "rt_session=" +
        result.data.session +
        "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200";
      delete result.data.session;
    }
    if (body.action === "logout")
      headers["Set-Cookie"] =
        "rt_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0";
    if (body.action === "snapshot") {
      for (const warga of result.data.Warga || [])
        warga.nik = await decrypt(warga.nik, env.DATA_KEY);
      for (const surat of result.data.Surat || [])
        if (surat.snapshot)
          surat.snapshot.nik = await decrypt(surat.snapshot.nik, env.DATA_KEY);
    }
    return json(result, 200, headers);
  } catch (error) {
    return json(
      {
        error:
          error.message === "NIK harus 16 digit."
            ? error.message
            : "Koneksi gagal. Muat ulang untuk memeriksa hasil sebelum mencoba kembali.",
      },
      502,
    );
  }
}
