const encoder = new TextEncoder();
const base64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const bytes = (value) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
function json(value, status = 200, extra = {}) {
  const headers = new Headers(extra);
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return Response.json(value, { status, headers });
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
const toURL = (data) =>
  base64(data).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromURL = (str) => {
  if (typeof str !== "string" || !str || !/^[A-Za-z0-9_-]+$/.test(str))
    throw Error("Token Google tidak valid.");
  return bytes(
    str.replace(/-/g, "+").replace(/_/g, "/") +
      "=".repeat((4 - (str.length % 4)) % 4),
  );
};
async function nonceMac(payload, secret, origin) {
  const k = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toURL(
    await crypto.subtle.sign(
      "HMAC",
      k,
      encoder.encode("RT-google-nonce:" + origin + ":" + payload),
    ),
  );
}
async function issueNonce(secret, origin) {
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  const payload = nonce + "." + Date.now();
  return {
    nonce,
    cookie: payload + "." + (await nonceMac(payload, secret, origin)),
  };
}
async function checkNonce(cookie, secret, origin) {
  const match = /^([a-f0-9]{64})\.(\d{13})\.([A-Za-z0-9_-]+)$/.exec(
    cookie || "",
  );
  if (
    !match ||
    Date.now() - Number(match[2]) > 600000 ||
    Number(match[2]) > Date.now() + 10000
  )
    throw Error("Halaman masuk kedaluwarsa. Muat ulang lalu coba lagi.");
  const expected = await nonceMac(match[1] + "." + match[2], secret, origin);
  if (expected.length !== match[3].length)
    throw Error("Permintaan masuk tidak valid.");
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++)
    mismatch |= expected.charCodeAt(i) ^ match[3].charCodeAt(i);
  if (mismatch) throw Error("Permintaan masuk tidak valid.");
  return match[1];
}
let googleKeys = [],
  googleKeysUntil = 0,
  googleKeysFetched = 0;
async function getGoogleKey(kid) {
  const known = googleKeys.find((k) => k.kid === kid);
  if (Date.now() < googleKeysUntil && known) return known;
  if (Date.now() < googleKeysUntil && Date.now() - googleKeysFetched < 60000)
    throw Error("Kunci Google tidak dikenal.");
  const res = await fetch("https://www.googleapis.com/oauth2/v3/certs", {
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw Error("Verifikasi Google belum tersedia. Coba lagi.");
  const data = await res.json();
  if (!Array.isArray(data.keys)) throw Error("Kunci Google tidak tersedia.");
  googleKeys = data.keys;
  googleKeysFetched = Date.now();
  const ttl = Number(
    /max-age=(\d+)/.exec(res.headers.get("Cache-Control") || "")?.[1] || 3600,
  );
  googleKeysUntil = Date.now() + Math.min(ttl, 86400) * 1000;
  const key = googleKeys.find((k) => k.kid === kid);
  if (!key) throw Error("Kunci Google tidak dikenal.");
  return key;
}
export async function verifyGoogleToken(token, clientId, nonce) {
  if (typeof token !== "string" || token.length > 12000)
    throw Error("Token Google tidak valid.");
  const parts = token.split(".");
  if (parts.length !== 3) throw Error("Token Google tidak valid.");
  const header = JSON.parse(new TextDecoder().decode(fromURL(parts[0])));
  if (header.alg !== "RS256" || typeof header.kid !== "string" || header.crit)
    throw Error("Algoritme Google tidak valid.");
  const jwk = await getGoogleKey(header.kid);
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  if (
    !(await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      fromURL(parts[2]),
      encoder.encode(parts[0] + "." + parts[1]),
    ))
  )
    throw Error("Tanda tangan token Google tidak valid.");
  const p = JSON.parse(new TextDecoder().decode(fromURL(parts[1]))),
    now = Math.floor(Date.now() / 1000);
  if (
    !["accounts.google.com", "https://accounts.google.com"].includes(p.iss) ||
    p.aud !== clientId ||
    (p.azp && p.azp !== clientId) ||
    !Number.isFinite(p.exp) ||
    p.exp <= now ||
    !Number.isFinite(p.iat) ||
    p.iat > now + 60 ||
    p.exp < p.iat ||
    p.exp > now + 7200 ||
    p.nonce !== nonce ||
    p.email_verified !== true ||
    typeof p.sub !== "string" ||
    !p.sub ||
    typeof p.email !== "string"
  )
    throw Error("Identitas Google tidak sesuai atau sudah kedaluwarsa.");
  const email = p.email.toLowerCase();
  return {
    sub: p.sub,
    email,
    emailVerified: true,
    nonce,
    authoritative:
      email.endsWith("@gmail.com") || (typeof p.hd === "string" && !!p.hd),
  };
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
    "auth.config",
    "auth.google",
    "boot",
    "module",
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
  const cookie = /(?:^|;\s*)rt_session=([a-f0-9]{64})(?:;|$)/.exec(
    request.headers.get("Cookie") || "",
  );
  if (input.action === "auth.config") {
    if (!env.GOOGLE_CLIENT_ID) return json({ data: { clientId: "" } });
    const n = await issueNonce(env.BRIDGE_SECRET, origin);
    return json(
      { data: { clientId: env.GOOGLE_CLIENT_ID, nonce: n.nonce } },
      200,
      {
        "Set-Cookie":
          "rt_google_nonce=" +
          n.cookie +
          "; Path=/api/rt; HttpOnly; Secure; SameSite=Strict; Max-Age=600",
      },
    );
  }
  if (
    !["auth.google", "auth.send", "auth.verify", "verify"].includes(
      input.action,
    ) &&
    !cookie
  )
    return json({ error: "Sesi berakhir. Silakan masuk kembali." }, 401);
  try {
    // Never accept a secret or a session supplied in the request body.
    const body = {
      ...input,
      secret: env.BRIDGE_SECRET,
      session: cookie?.[1] || "",
      google: undefined,
    };
    if (body.action === "auth.google") {
      if (!env.GOOGLE_CLIENT_ID)
        return json(
          { error: "Login Google belum dikonfigurasi. Gunakan kode email." },
          503,
        );
      try {
        const nc = /(?:^|;\s*)rt_google_nonce=([^;]+)/.exec(
          request.headers.get("Cookie") || "",
        )?.[1];
        const nonce = await checkNonce(nc, env.BRIDGE_SECRET, origin);
        body.google = await verifyGoogleToken(
          input.credential,
          env.GOOGLE_CLIENT_ID,
          nonce,
        );
        delete body.credential;
        body.link = input.link === true;
      } catch {
        return json(
          {
            error:
              "Verifikasi Google gagal. Muat ulang halaman masuk lalu coba lagi.",
          },
          401,
        );
      }
    }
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
    const headers = new Headers();
    if (
      ["auth.verify", "auth.google"].includes(body.action) &&
      result.data.session
    ) {
      headers.append(
        "Set-Cookie",
        "rt_session=" +
          result.data.session +
          "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200",
      );
      delete result.data.session;
    }
    if (body.action === "logout")
      headers.append(
        "Set-Cookie",
        "rt_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0",
      );
    if (["auth.google", "logout"].includes(body.action))
      headers.append(
        "Set-Cookie",
        "rt_google_nonce=; Path=/api/rt; HttpOnly; Secure; SameSite=Strict; Max-Age=0",
      );
    if (["snapshot", "module"].includes(body.action)) {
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
