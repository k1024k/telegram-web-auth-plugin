(() => {
  const REQ_EVENT = "__TG_PASSKEY_REQ__";
  const RES_EVENT = "__TG_PASSKEY_RES__";

  window.addEventListener("message", async (event) => {
    if (event.source !== window || !event.data || event.data.type !== REQ_EVENT) return;

    const { requestId, action, payload } = event.data;
    try {
      const result = await chrome.runtime.sendMessage({ action, payload });
      window.postMessage({ type: RES_EVENT, requestId, result }, "*");
    } catch (err) {
      window.postMessage({
        type: RES_EVENT,
        requestId,
        error: err?.message || "Extension communication failed"
      }, "*");
    }
  });

  function cleanValue(val) {
    if (typeof val !== "string") return val;
    const trimmed = val.trim();
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return trimmed.slice(1, -1);
      }
    }
    return trimmed;
  }

  function tryParseJson(val) {
    if (typeof val !== "string") return val;
    try {
      return JSON.parse(val);
    } catch {
      return val;
    }
  }

  async function readWebKIndexedDb() {
    const result = {};
    if (typeof indexedDB === "undefined") return result;
    try {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open("tweb");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      if (!db.objectStoreNames.contains("session")) {
        db.close();
        return result;
      }
      const entries = await new Promise((resolve) => {
        const tx = db.transaction("session", "readonly");
        const store = tx.objectStore("session");
        const out = {};
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = (e) => {
          const cursor = e.target.result;
          if (cursor) {
            out[String(cursor.key)] = cursor.value;
            cursor.continue();
          } else {
            resolve(out);
          }
        };
        cursorReq.onerror = () => resolve(out);
      });
      db.close();
      Object.assign(result, entries);
    } catch {
      // ignore if tweb DB does not exist
    }
    return result;
  }

  async function extractTelegramAuthKey() {
    const authKeys = {};
    const serverSalts = {};
    let mainDc = null;
    let userAuth = null;

    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      const raw = localStorage.getItem(k);

      const authMatch = k.match(/^dc(\d+)_auth_key$/);
      if (authMatch) {
        authKeys[`dc${authMatch[1]}`] = cleanValue(raw);
        continue;
      }

      const saltMatch = k.match(/^dc(\d+)_server_salt$/);
      if (saltMatch) {
        serverSalts[`dc${saltMatch[1]}`] = cleanValue(raw);
        continue;
      }

      if (k === "dc") {
        mainDc = Number(cleanValue(raw)) || cleanValue(raw);
      } else if (k === "user_auth") {
        userAuth = tryParseJson(raw);
      }
    }

    if (Object.keys(authKeys).length === 0) {
      const idbData = await readWebKIndexedDb();
      for (const [k, v] of Object.entries(idbData)) {
        const authMatch = k.match(/^dc(\d+)_auth_key$/);
        if (authMatch) {
          authKeys[`dc${authMatch[1]}`] = cleanValue(v);
        } else if (k === "dc" && !mainDc) {
          mainDc = Number(cleanValue(v)) || cleanValue(v);
        } else if (k === "user_auth" && !userAuth) {
          userAuth = tryParseJson(v);
        }
      }
    }

    if (!mainDc && userAuth && typeof userAuth === "object") {
      mainDc = userAuth.dcID || userAuth.dcId || null;
    }

    return {
      client: location.pathname.startsWith("/k") ? "webk" : "weba",
      origin: location.origin,
      mainDc,
      userAuth,
      authKeys,
      serverSalts,
      extractedAt: new Date().toISOString()
    };
  }

  function normalizeAuthKeyPayload(raw) {
    if (!raw || typeof raw !== "object") {
      throw new Error("无效的 JSON 对象");
    }

    let mainDc = raw.mainDc ?? raw.dcId ?? raw.dcID ?? raw.dc ?? raw.userAuth?.dcID ?? raw.userAuth?.dcId;
    let userAuth = raw.userAuth && typeof raw.userAuth === "object" ? { ...raw.userAuth } : null;
    const userId = raw.userId ?? raw.id ?? userAuth?.id;

    if (!mainDc && !userId) {
      throw new Error("缺少 mainDc / dcId 或 userId");
    }
    mainDc = Number(mainDc || 2);

    if (!userAuth) {
      userAuth = { dcID: mainDc, id: String(userId || "") };
    } else {
      userAuth.dcID = Number(userAuth.dcID || userAuth.dcId || mainDc);
      if (userId !== undefined) userAuth.id = String(userId);
    }

    const authKeys = {};
    if (raw.authKeys && typeof raw.authKeys === "object") {
      for (const [k, v] of Object.entries(raw.authKeys)) {
        const m = String(k).match(/^(?:dc)?(\d+)(?:_auth_key)?$/);
        if (m && typeof v === "string" && v.trim()) {
          authKeys[`dc${m[1]}`] = cleanValue(v);
        }
      }
    }
    if (typeof raw.authKey === "string" && raw.authKey.trim()) {
      authKeys[`dc${mainDc}`] = cleanValue(raw.authKey);
    }

    if (Object.keys(authKeys).length === 0) {
      throw new Error("缺少有效的 authKey 或 authKeys");
    }

    // 归一化并校验：auth_key 固定为 256 字节，即 512 位十六进制。
    // 不校验的话，模板里的占位文本会被原样写进 localStorage，登录态直接坏掉。
    for (const [dcKey, value] of Object.entries(authKeys)) {
      const hex = String(value).replace(/\s+/g, "").toLowerCase();
      if (!/^[0-9a-f]{512}$/.test(hex)) {
        throw new Error(`${dcKey} 的 authKey 需要 512 位十六进制（256 字节），当前为 ${hex.length} 位`);
      }
      authKeys[dcKey] = hex;
    }

    const serverSalts = {};
    if (raw.serverSalts && typeof raw.serverSalts === "object") {
      for (const [k, v] of Object.entries(raw.serverSalts)) {
        const m = String(k).match(/^(?:dc)?(\d+)(?:_server_salt)?$/);
        if (m && v !== undefined && v !== null) {
          serverSalts[`dc${m[1]}`] = cleanValue(String(v));
        }
      }
    }

    return { mainDc, userAuth, authKeys, serverSalts };
  }

  async function writeWebKIndexedDb(payload) {
    if (typeof indexedDB === "undefined") return;
    try {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open("tweb");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      if (!db.objectStoreNames.contains("session")) {
        db.close();
        return;
      }
      await new Promise((resolve, reject) => {
        const tx = db.transaction("session", "readwrite");
        const store = tx.objectStore("session");
        store.clear();
        store.put(payload.mainDc, "dc");
        store.put(payload.userAuth, "user_auth");
        for (const [dcKey, hex] of Object.entries(payload.authKeys)) {
          store.put(hex, `${dcKey}_auth_key`);
        }
        for (const [dcKey, salt] of Object.entries(payload.serverSalts)) {
          store.put(salt, `${dcKey}_server_salt`);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch {
      // ignore if tweb DB does not exist
    }
  }

  async function importTelegramAuthKey(rawPayload) {
    const payload = normalizeAuthKeyPayload(rawPayload);

    localStorage.clear();
    localStorage.setItem("dc", String(payload.mainDc));
    localStorage.setItem("user_auth", JSON.stringify(payload.userAuth));

    for (const [dcKey, hex] of Object.entries(payload.authKeys)) {
      localStorage.setItem(`${dcKey}_auth_key`, JSON.stringify(hex));
    }
    for (const [dcKey, salt] of Object.entries(payload.serverSalts)) {
      localStorage.setItem(`${dcKey}_server_salt`, JSON.stringify(salt));
    }

    await writeWebKIndexedDb(payload);

    setTimeout(() => {
      location.reload();
    }, 150);

    return {
      mainDc: payload.mainDc,
      userId: payload.userAuth.id,
      dcCount: Object.keys(payload.authKeys).length
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.action === "extract_authkey") {
      extractTelegramAuthKey()
        .then((data) => sendResponse({ ok: true, data }))
        .catch((err) => sendResponse({ ok: false, error: err?.message || "提取失败" }));
      return true;
    }
    if (msg && msg.action === "import_authkey") {
      importTelegramAuthKey(msg.payload)
        .then((data) => sendResponse({ ok: true, data }))
        .catch((err) => sendResponse({ ok: false, error: err?.message || "导入失败" }));
      return true;
    }
  });
})();
