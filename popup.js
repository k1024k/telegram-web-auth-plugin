const STORAGE_KEY_PASSKEYS = "passkeys";
const STORAGE_KEY_SETTINGS = "settings";

const i18n = window.TGi18n;
const t = (key, vars) => (i18n ? i18n.t(key, vars) : key);

if (i18n) i18n.init();

const toggleEnabled = document.getElementById("toggleEnabled");
const toggleCreate = document.getElementById("toggleCreate");
const importInput = document.getElementById("importInput");
const btnImport = document.getElementById("btnImport");
const btnFile = document.getElementById("btnFile");
const fileInput = document.getElementById("fileInput");
const btnSample = document.getElementById("btnSample");
const btnExportAll = document.getElementById("btnExportAll");
const passkeyList = document.getElementById("passkeyList");
const statusMsg = document.getElementById("statusMsg");
const btnExtractAuthKey = document.getElementById("btnExtractAuthKey");
const btnImportAuthKey = document.getElementById("btnImportAuthKey");
const btnCopyAuthKey = document.getElementById("btnCopyAuthKey");
const btnExportAuthKey = document.getElementById("btnExportAuthKey");
const authKeyOutput = document.getElementById("authKeyOutput");
const authKeyStatus = document.getElementById("authKeyStatus");

let lastExtractedAuthKey = null;

function setAuthKeyStatus(text, type = "") {
  authKeyStatus.textContent = text;
  authKeyStatus.className = `status ${type}`;
}

function setStatus(text, type = "") {
  statusMsg.textContent = text;
  statusMsg.className = `status ${type}`;
}

function bytesToBase64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToPkcs8Bytes(pem) {
  const normalized = pem.replace(/\\n/g, "\n");
  const b64 = normalized
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  if (!b64) throw new Error(t("error.emptyPem"));
  let binary;
  try {
    binary = atob(b64);
  } catch {
    throw new Error(t("error.badPem"));
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function pemToJwk(pem) {
  const pkcs8 = pemToPkcs8Bytes(pem);
  let key;
  try {
    key = await crypto.subtle.importKey(
      "pkcs8",
      pkcs8,
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign"]
    );
  } catch {
    throw new Error(t("error.badPem"));
  }
  return await crypto.subtle.exportKey("jwk", key);
}

async function validatePasskey(obj) {
  if (!obj || typeof obj !== "object") throw new Error(t("error.invalidJsonObject"));
  if (!obj.credentialId || typeof obj.credentialId !== "string") {
    throw new Error(t("error.missingCredentialId"));
  }

  let privateKeyJwk = obj.privateKeyJwk;
  if (!privateKeyJwk && typeof obj.privateKeyPem === "string") {
    privateKeyJwk = await pemToJwk(obj.privateKeyPem);
  }

  if (!privateKeyJwk || privateKeyJwk.kty !== "EC" || !privateKeyJwk.d) {
    throw new Error(t("error.missingPrivateKey"));
  }

  const rpId = obj.rpId || "telegram.org";
  const userHandle = obj.userHandle ?? obj.user?.id ?? "";
  const defaultLabel = obj.user?.displayName
    ? `${obj.user.displayName}${obj.user.name ? ` (${obj.user.name})` : ""}`
    : obj.user?.name || obj.session || `Imported (${rpId})`;

  return {
    id: obj.id || crypto.randomUUID(),
    label: obj.label || defaultLabel,
    rpId,
    credentialId: obj.credentialId,
    userHandle,
    privateKeyJwk,
    signCount: Number.isInteger(obj.signCount) ? obj.signCount : 0,
    createdAt: obj.createdAt || new Date().toISOString()
  };
}

async function importJsonText(raw) {
  const parsed = JSON.parse(raw);
  const items = Array.isArray(parsed) ? parsed : [parsed];
  const validItems = await Promise.all(items.map(validatePasskey));

  const data = await chrome.storage.local.get(STORAGE_KEY_PASSKEYS);
  const existing = data[STORAGE_KEY_PASSKEYS] || [];

  for (const item of validItems) {
    const idx = existing.findIndex((x) => x.credentialId === item.credentialId);
    if (idx >= 0) {
      existing[idx] = item;
    } else {
      existing.push(item);
    }
  }

  await chrome.storage.local.set({ [STORAGE_KEY_PASSKEYS]: existing });
  setStatus(t("status.imported", { n: validItems.length }), "ok");
  importInput.value = "";
  await renderList();
}

function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function shortCredentialId(id) {
  const s = String(id || "");
  return s.length > 24 ? `${s.slice(0, 14)}…${s.slice(-6)}` : s;
}

async function renderList() {
  const data = await chrome.storage.local.get([STORAGE_KEY_PASSKEYS, STORAGE_KEY_SETTINGS]);
  const passkeys = data[STORAGE_KEY_PASSKEYS] || [];
  const settings = { enabled: true, interceptCreate: false, ...(data[STORAGE_KEY_SETTINGS] || {}) };

  toggleEnabled.checked = settings.enabled;
  toggleCreate.checked = settings.interceptCreate;

  const pkCountEl = document.getElementById("pkCount");
  if (pkCountEl) {
    pkCountEl.textContent = String(passkeys.length);
    pkCountEl.classList.toggle("hide", passkeys.length === 0);
  }

  passkeyList.innerHTML = "";

  if (passkeys.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.append(t("empty.title"), document.createElement("br"));
    const emptyHint = document.createElement("span");
    emptyHint.textContent = t("empty.hint");
    empty.append(emptyHint);
    passkeyList.append(empty);
    return;
  }

  for (const pk of passkeys) {
    const div = document.createElement("div");
    div.className = "item";

    const title = document.createElement("div");
    title.className = "item-title";
    title.textContent = pk.label;

    const tags = document.createElement("div");
    tags.className = "item-tags";
    const tagRp = document.createElement("span");
    tagRp.className = "tag";
    tagRp.textContent = pk.rpId;
    const tagSign = document.createElement("span");
    tagSign.className = "tag";
    tagSign.textContent = t("tag.count", { n: pk.signCount || 0 });
    tags.append(tagRp, tagSign);

    const idLine = document.createElement("div");
    idLine.className = "item-id";
    idLine.textContent = shortCredentialId(pk.credentialId);
    idLine.title = pk.credentialId;

    const btnRow = document.createElement("div");
    btnRow.className = "btn-row";

    const btnExport = document.createElement("button");
    btnExport.className = "secondary";
    btnExport.textContent = t("btn.export");
    btnExport.onclick = () => downloadJson(`passkey-${pk.credentialId.slice(0, 8)}.json`, pk);

    const btnDel = document.createElement("button");
    btnDel.className = "danger";
    btnDel.textContent = t("btn.delete");
    btnDel.onclick = async () => {
      const cur = (await chrome.storage.local.get(STORAGE_KEY_PASSKEYS))[STORAGE_KEY_PASSKEYS] || [];
      const next = cur.filter((x) => x.id !== pk.id);
      await chrome.storage.local.set({ [STORAGE_KEY_PASSKEYS]: next });
      await renderList();
    };

    btnRow.append(btnExport, btnDel);
    div.append(title, tags, idLine, btnRow);
    passkeyList.append(div);
  }
}

async function saveSettings() {
  await chrome.storage.local.set({
    [STORAGE_KEY_SETTINGS]: {
      enabled: toggleEnabled.checked,
      interceptCreate: toggleCreate.checked
    }
  });
}

toggleEnabled.addEventListener("change", saveSettings);
toggleCreate.addEventListener("change", saveSettings);

btnImport.addEventListener("click", async () => {
  try {
    await importJsonText(importInput.value.trim());
  } catch (err) {
    setStatus(err.message, "err");
  }
});

btnFile.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    await importJsonText(text);
  } catch (err) {
    setStatus(err.message, "err");
  } finally {
    fileInput.value = "";
  }
});

btnSample.addEventListener("click", async () => {
  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  const privateKeyJwk = await crypto.subtle.exportKey("jwk", keyPair.privateKey);
  const sample = {
    label: "Custom TG Passkey",
    rpId: "web.telegram.org",
    credentialId: bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32))),
    userHandle: bytesToBase64Url(crypto.getRandomValues(new Uint8Array(16))),
    privateKeyJwk,
    signCount: 0
  };
  importInput.value = JSON.stringify(sample, null, 2);
  setStatus(t("status.sampleReady"), "ok");
});

btnExportAll.addEventListener("click", async () => {
  const data = await chrome.storage.local.get(STORAGE_KEY_PASSKEYS);
  downloadJson("telegram-passkeys.json", data[STORAGE_KEY_PASSKEYS] || []);
});

btnExtractAuthKey.addEventListener("click", async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url?.startsWith("https://web.telegram.org/")) {
      setAuthKeyStatus(t("error.notTelegramTab"), "err");
      return;
    }

    const res = await chrome.tabs.sendMessage(tab.id, { action: "extract_authkey" });
    if (!res?.ok || !res.data) {
      setAuthKeyStatus(res?.error || t("error.extractFailed"), "err");
      return;
    }

    const dcCount = Object.keys(res.data.authKeys || {}).length;
    if (dcCount === 0) {
      setAuthKeyStatus(t("status.noAuthKey"), "err");
      return;
    }

    lastExtractedAuthKey = res.data;
    authKeyOutput.value = JSON.stringify(res.data, null, 2);
    btnCopyAuthKey.disabled = false;
    btnExportAuthKey.disabled = false;

    const uid = res.data.userAuth?.id || t("common.unknown");
    const mainDc = res.data.mainDc ?? res.data.userAuth?.dcID ?? res.data.userAuth?.dcId ?? t("common.unknown");
    setAuthKeyStatus(t("status.extracted", { uid, dc: mainDc, n: dcCount }), "ok");
  } catch (err) {
    setAuthKeyStatus(t("error.pageScript"), "err");
  }
});

btnCopyAuthKey.addEventListener("click", async () => {
  if (!authKeyOutput.value) return;
  await navigator.clipboard.writeText(authKeyOutput.value);
  setAuthKeyStatus(t("status.copied"), "ok");
});

btnExportAuthKey.addEventListener("click", () => {
  if (!lastExtractedAuthKey) return;
  const uid = lastExtractedAuthKey.userAuth?.id || "unknown";
  downloadJson(`tg-authkey-${uid}.json`, lastExtractedAuthKey);
});

btnImportAuthKey.addEventListener("click", async () => {
  try {
    const raw = authKeyOutput.value.trim();
    if (!raw) {
      setAuthKeyStatus(t("error.pasteJsonFirst"), "err");
      return;
    }
    const payload = JSON.parse(raw);

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url?.startsWith("https://web.telegram.org/")) {
      setAuthKeyStatus(t("error.notTelegramTab"), "err");
      return;
    }

    const res = await chrome.tabs.sendMessage(tab.id, { action: "import_authkey", payload });
    if (!res?.ok) {
      setAuthKeyStatus(res?.error || t("error.importFailed"), "err");
      return;
    }

    setAuthKeyStatus(t("status.written", { uid: res.data.userId || t("common.unknown"), dc: res.data.mainDc }), "ok");
  } catch (err) {
    setAuthKeyStatus(err?.message || t("error.badJsonOrPage"), "err");
  }
});

/* ---------- UI: 底部滚动渐隐提示 ---------- */
const panelsEl = document.querySelector(".panels");

function updateScrollFade() {
  if (!panelsEl) return;
  const remaining = panelsEl.scrollHeight - panelsEl.scrollTop - panelsEl.clientHeight;
  document.body.classList.toggle("at-bottom", remaining < 6);
}

if (panelsEl) {
  panelsEl.addEventListener("scroll", updateScrollFade, { passive: true });
  window.addEventListener("resize", updateScrollFade);
}

renderListAsync();

async function renderListAsync() {
  try {
    await renderList();
  } finally {
    setTimeout(updateScrollFade, 30);
  }
}

/* ---------- UI: 标签页切换（纯展示层） ---------- */
const TAB_STORAGE_KEY = "activeTab";

const tabButtons = Array.from(document.querySelectorAll(".tab"));
const tabPanels = Array.from(document.querySelectorAll(".panel"));

function activateTab(name, persist = true) {
  const target = name === "authkey" ? "authkey" : "passkey";
  for (const btn of tabButtons) {
    btn.classList.toggle("active", btn.dataset.tab === target);
  }
  for (const panel of tabPanels) {
    panel.classList.toggle("active", panel.dataset.panel === target);
  }
  if (panelsEl) panelsEl.scrollTop = 0;
  setTimeout(updateScrollFade, 30);
  if (!persist) return;
  try {
    localStorage.setItem(TAB_STORAGE_KEY, target);
  } catch (e) {
    /* 忽略存储失败 */
  }
}

for (const btn of tabButtons) {
  btn.addEventListener("click", () => activateTab(btn.dataset.tab));
}

try {
  activateTab(localStorage.getItem(TAB_STORAGE_KEY), false);
} catch (e) {
  activateTab("passkey", false);
}

/* ---------- UI: 语言切换 ---------- */
async function onLanguageChange() {
  setStatus("");
  setAuthKeyStatus("");
  await renderList();
  updateScrollFade();
}

for (const btn of document.querySelectorAll(".lang-btn")) {
  btn.addEventListener("click", async () => {
    if (!i18n) return;
    if (btn.dataset.lang === i18n.getLang()) return;
    i18n.setLang(btn.dataset.lang);
    await onLanguageChange();
  });
}
