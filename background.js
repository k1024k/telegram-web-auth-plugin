const STORAGE_KEY_PASSKEYS = "passkeys";
const STORAGE_KEY_SETTINGS = "settings";

const DEFAULT_SETTINGS = {
  enabled: true,
  interceptCreate: false
};

// --- Base64URL & Byte Helpers ---
function bytesToBase64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(b64u) {
  const b64 = b64u.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64u.length + 3) % 4);
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function concatBytes(...arrays) {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

async function sha256(data) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return new Uint8Array(hash);
}

// --- Minimal Deterministic CBOR Encoder ---
function encodeCborLength(majorType, len) {
  const mt = majorType << 5;
  if (len < 24) return new Uint8Array([mt | len]);
  if (len < 0x100) return new Uint8Array([mt | 24, len]);
  if (len < 0x10000) return new Uint8Array([mt | 25, (len >> 8) & 0xff, len & 0xff]);
  return new Uint8Array([mt | 26, (len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff]);
}

function encodeCbor(value) {
  if (typeof value === "number") {
    if (value >= 0) return encodeCborLength(0, value);
    return encodeCborLength(1, -1 - value);
  }
  if (typeof value === "string") {
    const utf8 = new TextEncoder().encode(value);
    return concatBytes(encodeCborLength(3, utf8.length), utf8);
  }
  if (value instanceof Uint8Array) {
    return concatBytes(encodeCborLength(2, value.length), value);
  }
  if (Array.isArray(value)) {
    const items = value.map(encodeCbor);
    return concatBytes(encodeCborLength(4, value.length), ...items);
  }
  if (value instanceof Map) {
    const parts = [encodeCborLength(5, value.size)];
    for (const [k, v] of value.entries()) {
      parts.push(encodeCbor(k), encodeCbor(v));
    }
    return concatBytes(...parts);
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value);
    const parts = [encodeCborLength(5, entries.length)];
    for (const [k, v] of entries) {
      parts.push(encodeCbor(k), encodeCbor(v));
    }
    return concatBytes(...parts);
  }
  throw new Error(`Unsupported CBOR type: ${typeof value}`);
}

// --- IEEE P1363 (r||s) to ASN.1 DER ---
function trimIntForDer(bytes) {
  let i = 0;
  while (i < bytes.length - 1 && bytes[i] === 0) i++;
  const trimmed = bytes.slice(i);
  if (trimmed[0] >= 0x80) {
    return concatBytes(new Uint8Array([0x00]), trimmed);
  }
  return trimmed;
}

function p1363ToDer(sigBytes) {
  const half = sigBytes.length / 2;
  const r = trimIntForDer(sigBytes.slice(0, half));
  const s = trimIntForDer(sigBytes.slice(half));
  const seqLen = 2 + r.length + 2 + s.length;
  return concatBytes(
    new Uint8Array([0x30, seqLen, 0x02, r.length]),
    r,
    new Uint8Array([0x02, s.length]),
    s
  );
}

// --- Storage Helpers ---
async function getState() {
  const data = await chrome.storage.local.get([STORAGE_KEY_PASSKEYS, STORAGE_KEY_SETTINGS]);
  return {
    passkeys: data[STORAGE_KEY_PASSKEYS] || [],
    settings: { ...DEFAULT_SETTINGS, ...(data[STORAGE_KEY_SETTINGS] || {}) }
  };
}

function matchesRpId(storedRpId, requestRpId) {
  if (!storedRpId || !requestRpId) return false;
  if (storedRpId === requestRpId) return true;
  return requestRpId.endsWith(`.${storedRpId}`) || storedRpId.endsWith(`.${requestRpId}`);
}

// --- WebAuthn Handlers ---
async function handleWebAuthnGet(payload) {
  const { passkeys, settings } = await getState();
  if (!settings.enabled || passkeys.length === 0) {
    return { handled: false };
  }

  const allowIds = new Set((payload.allowCredentials || []).map((c) => c.idB64));
  const candidates = passkeys.filter((pk) => {
    if (!matchesRpId(pk.rpId, payload.rpId)) return false;
    if (allowIds.size > 0 && !allowIds.has(pk.credentialId)) return false;
    return true;
  });

  if (candidates.length === 0) {
    return { handled: false };
  }

  const passkey = candidates[0];
  const nextSignCount = (passkey.signCount || 0) + 1;

  const clientDataObj = {
    type: "webauthn.get",
    challenge: payload.challengeB64,
    origin: payload.origin,
    crossOrigin: false
  };
  const clientDataBytes = new TextEncoder().encode(JSON.stringify(clientDataObj));
  const clientDataHash = await sha256(clientDataBytes);

  const rpIdHash = await sha256(payload.rpId);
  const flags = new Uint8Array([0x05]); // UP (0x01) + UV (0x04)
  const signCountBytes = new Uint8Array(4);
  new DataView(signCountBytes.buffer).setUint32(0, nextSignCount, false);

  const authData = concatBytes(rpIdHash, flags, signCountBytes);
  const signedData = concatBytes(authData, clientDataHash);

  const privateKey = await crypto.subtle.importKey(
    "jwk",
    passkey.privateKeyJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );

  const p1363Sig = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, signedData)
  );
  const derSig = p1363ToDer(p1363Sig);

  // Update signCount in storage
  passkey.signCount = nextSignCount;
  await chrome.storage.local.set({ [STORAGE_KEY_PASSKEYS]: passkeys });

  return {
    handled: true,
    credential: {
      id: passkey.credentialId,
      rawIdB64: passkey.credentialId,
      response: {
        clientDataJSONB64: bytesToBase64Url(clientDataBytes),
        authenticatorDataB64: bytesToBase64Url(authData),
        signatureB64: bytesToBase64Url(derSig),
        userHandleB64: passkey.userHandle || null
      }
    }
  };
}

async function handleWebAuthnCreate(payload) {
  const { passkeys, settings } = await getState();
  if (!settings.enabled || !settings.interceptCreate) {
    return { handled: false };
  }

  const supportsEs256 = (payload.pubKeyCredParams || []).some((p) => p.alg === -7);
  if (!supportsEs256 && payload.pubKeyCredParams?.length > 0) {
    return { handled: false };
  }

  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  const privateKeyJwk = await crypto.subtle.exportKey("jwk", keyPair.privateKey);
  const publicKeySpki = new Uint8Array(await crypto.subtle.exportKey("spki", keyPair.publicKey));

  const credIdBytes = crypto.getRandomValues(new Uint8Array(32));
  const credentialId = bytesToBase64Url(credIdBytes);

  const rpId = payload.rp?.id || "web.telegram.org";
  const clientDataObj = {
    type: "webauthn.create",
    challenge: payload.challengeB64,
    origin: payload.origin,
    crossOrigin: false
  };
  const clientDataBytes = new TextEncoder().encode(JSON.stringify(clientDataObj));

  // COSE EC2 P-256 Public Key (canonical CBOR key order: 1, 3, -1, -2, -3)
  const coseKeyMap = new Map([
    [1, 2],   // kty: EC2
    [3, -7],  // alg: ES256
    [-1, 1],  // crv: P-256
    [-2, base64UrlToBytes(privateKeyJwk.x)],
    [-3, base64UrlToBytes(privateKeyJwk.y)]
  ]);
  const cosePublicKey = encodeCbor(coseKeyMap);

  const rpIdHash = await sha256(rpId);
  const flags = new Uint8Array([0x45]); // UP (0x01) + UV (0x04) + AT (0x40)
  const signCountBytes = new Uint8Array(4); // 0
  const aaguid = new Uint8Array(16); // zeros
  const credIdLenBytes = new Uint8Array(2);
  new DataView(credIdLenBytes.buffer).setUint16(0, credIdBytes.length, false);

  const authData = concatBytes(
    rpIdHash,
    flags,
    signCountBytes,
    aaguid,
    credIdLenBytes,
    credIdBytes,
    cosePublicKey
  );

  // Canonical CBOR key order by length: "fmt" (3), "attStmt" (7), "authData" (8)
  const attestationMap = new Map([
    ["fmt", "none"],
    ["attStmt", new Map()],
    ["authData", authData]
  ]);
  const attestationObject = encodeCbor(attestationMap);

  const newPasskey = {
    id: crypto.randomUUID(),
    label: payload.user?.displayName || payload.user?.name || `Telegram (${rpId})`,
    rpId,
    credentialId,
    userHandle: payload.user?.idB64 || "",
    privateKeyJwk,
    signCount: 0,
    createdAt: new Date().toISOString()
  };

  passkeys.push(newPasskey);
  await chrome.storage.local.set({ [STORAGE_KEY_PASSKEYS]: passkeys });

  return {
    handled: true,
    credential: {
      id: credentialId,
      rawIdB64: credentialId,
      response: {
        clientDataJSONB64: bytesToBase64Url(clientDataBytes),
        attestationObjectB64: bytesToBase64Url(attestationObject),
        authenticatorDataB64: bytesToBase64Url(authData),
        publicKeySpkiB64: bytesToBase64Url(publicKeySpki)
      }
    }
  };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.action === "webauthn_get") {
    handleWebAuthnGet(msg.payload)
      .then(sendResponse)
      .catch((err) => sendResponse({ handled: false, error: err.message }));
    return true;
  }
  if (msg.action === "webauthn_create") {
    handleWebAuthnCreate(msg.payload)
      .then(sendResponse)
      .catch((err) => sendResponse({ handled: false, error: err.message }));
    return true;
  }
});
