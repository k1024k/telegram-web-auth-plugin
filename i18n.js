/* i18n.js — 弹窗多语言（zh-CN / en）
 *
 * 用法：
 *   - HTML 静态文案：<span data-i18n="key"></span>、placeholder 用 data-i18n-placeholder
 *   - JS 动态文案：window.TGi18n.t("key", { n: 3 })
 *   - 切换语言：window.TGi18n.setLang("en")，会重新 apply 静态文案并广播 tgi18nchange 事件
 *
 * 语言解析顺序：localStorage.lang → navigator.language → en
 */
(() => {
  const SUPPORTED = ["zh-CN", "en"];
  const FALLBACK = "en";
  const STORAGE_KEY = "lang";

  const DICT = {
    "zh-CN": {
      "app.title": "TG Web Passkey",
      "app.subtitle": "Passkey 登录拦截 · AuthKey 迁移",
      "lang.label": "语言",

      "tab.passkey": "Passkey",
      "tab.authkey": "AuthKey",

      "card.switches": "运行开关",
      "switch.login.title": "启用 Passkey 登录拦截",
      "switch.login.desc": "接管 navigator.credentials.get，用本地私钥完成签名",
      "switch.create.title": "拦截注册请求",
      "switch.create.desc": "自动生成新 Passkey 并保存到本地",

      "card.importPasskey": "导入 Passkey",
      "common.json": "JSON",
      "common.unknown": "未知",
      "ph.passkeyJson": "粘贴 Passkey JSON（含 privateKeyPem 或 privateKeyJwk）",
      "btn.importJson": "导入 JSON",
      "btn.chooseFile": "选择文件",
      "btn.genTestKey": "生成测试密钥",

      "card.savedPasskeys": "已保存的 Passkey",
      "btn.exportAll": "导出全部",
      "btn.export": "导出",
      "btn.delete": "删除",
      "tag.count": "计数 {n}",
      "empty.title": "还没有保存的 Passkey",
      "empty.hint": "粘贴 JSON 导入，或开启「拦截注册」自动生成",

      "card.extract": "提取当前账号 AuthKey",
      "extract.desc": "在已登录的 web.telegram.org 标签页中运行，读取 Web A 的 localStorage 与 Web K 的 IndexedDB 会话数据。",
      "btn.extract": "提取当前页",
      "btn.copy": "复制",

      "card.importAuthkey": "导入 AuthKey 并登录",
      "ph.authkeyJson": "粘贴 AuthKey JSON，例如 {\"dcId\":2,\"userId\":\"123456789\",\"authKey\":\"...\"}",
      "btn.importLogin": "导入并登录",
      "warn.importAuthkey": "导入会清空当前页面的登录态并刷新，请先确认原账号已备份。",

      "footer.privacy": "私钥仅保存在扩展本地存储 · 不会上传任何服务器",

      "status.imported": "成功导入 {n} 个 Passkey",
      "status.sampleReady": "已生成测试密钥模板，点击「导入 JSON」保存",
      "status.copied": "已复制到剪贴板",
      "status.extracted": "提取成功：User {uid} | 主DC {dc} | 共 {n} 个 DC 密钥",
      "status.written": "已写入 (User {uid}, DC{dc})，正在刷新登录...",
      "status.noAuthKey": "未检测到 AuthKey（可能尚未登录）",

      "error.invalidJsonObject": "无效的 JSON 对象",
      "error.missingCredentialId": "缺少 credentialId",
      "error.missingPrivateKey": "缺少有效的 EC P-256 私钥 (privateKeyPem 或 privateKeyJwk)",
      "error.emptyPem": "privateKeyPem 内容为空",
      "error.badPem": "privateKeyPem 不是有效的 P-256 私钥（检查是否缺 BEGIN/END 行、是否 P-256）",
      "error.notTelegramTab": "请先切换到 web.telegram.org/a/ 或 /k/ 标签页",
      "error.extractFailed": "提取失败，请刷新 Telegram 页面后重试",
      "error.pageScript": "无法连接页面脚本，请刷新 Telegram 页面后重试",
      "error.pasteJsonFirst": "请先粘贴 AuthKey JSON",
      "error.importFailed": "导入失败",
      "error.badJsonOrPage": "JSON 格式错误或无法连接页面"
    },

    en: {
      "app.title": "TG Web Passkey",
      "app.subtitle": "Passkey interception · AuthKey migration",
      "lang.label": "Language",

      "tab.passkey": "Passkey",
      "tab.authkey": "AuthKey",

      "card.switches": "Runtime",
      "switch.login.title": "Intercept passkey sign-in",
      "switch.login.desc": "Hooks navigator.credentials.get and signs with the local key",
      "switch.create.title": "Intercept registration",
      "switch.create.desc": "Generates a new passkey and saves it locally",

      "card.importPasskey": "Import passkey",
      "common.json": "JSON",
      "common.unknown": "unknown",
      "ph.passkeyJson": "Paste passkey JSON (with privateKeyPem or privateKeyJwk)",
      "btn.importJson": "Import JSON",
      "btn.chooseFile": "Choose file",
      "btn.genTestKey": "Generate key",

      "card.savedPasskeys": "Saved passkeys",
      "btn.exportAll": "Export all",
      "btn.export": "Export",
      "btn.delete": "Delete",
      "tag.count": "count {n}",
      "empty.title": "No passkeys yet",
      "empty.hint": "Paste JSON to import, or enable registration interception",

      "card.extract": "Extract current AuthKey",
      "extract.desc": "Runs on a signed-in web.telegram.org tab and reads Web A's localStorage plus Web K's IndexedDB session.",
      "btn.extract": "Extract from page",
      "btn.copy": "Copy",

      "card.importAuthkey": "Import AuthKey & sign in",
      "ph.authkeyJson": "Paste AuthKey JSON, e.g. {\"dcId\":2,\"userId\":\"123456789\",\"authKey\":\"...\"}",
      "btn.importLogin": "Import & sign in",
      "warn.importAuthkey": "Importing clears the current session and reloads the page. Make sure you have a backup first.",

      "footer.privacy": "Keys stay in local extension storage · nothing is uploaded",

      "status.imported": "Imported {n} passkey(s)",
      "status.sampleReady": "Test key generated — click \"Import JSON\" to save",
      "status.copied": "Copied to clipboard",
      "status.extracted": "Extracted: user {uid} | main DC {dc} | {n} DC key(s)",
      "status.written": "Written (user {uid}, DC{dc}), reloading...",
      "status.noAuthKey": "No AuthKey found (are you signed in?)",

      "error.invalidJsonObject": "Not a valid JSON object",
      "error.missingCredentialId": "Missing credentialId",
      "error.missingPrivateKey": "Missing a valid EC P-256 private key (privateKeyPem or privateKeyJwk)",
      "error.emptyPem": "privateKeyPem is empty",
      "error.badPem": "privateKeyPem is not a valid P-256 key (check the BEGIN/END lines and curve)",
      "error.notTelegramTab": "Open a web.telegram.org/a/ or /k/ tab first",
      "error.extractFailed": "Extraction failed — refresh the Telegram tab and try again",
      "error.pageScript": "Cannot reach the page script — refresh the Telegram tab and try again",
      "error.pasteJsonFirst": "Paste AuthKey JSON first",
      "error.importFailed": "Import failed",
      "error.badJsonOrPage": "Invalid JSON or cannot reach the page"
    }
  };

  let current = FALLBACK;

  function normalizeLang(value) {
    if (!value) return null;
    const lower = String(value).toLowerCase();
    if (lower.startsWith("zh")) return "zh-CN";
    if (lower.startsWith("en")) return "en";
    return null;
  }

  function resolveInitialLang() {
    try {
      const saved = normalizeLang(localStorage.getItem(STORAGE_KEY));
      if (saved) return saved;
    } catch {
      /* localStorage 不可用时忽略 */
    }
    const detected = normalizeLang(navigator.language || navigator.languages?.[0]);
    return detected || FALLBACK;
  }

  function t(key, vars) {
    const dict = DICT[current] || DICT[FALLBACK];
    let text = dict[key];
    if (text === undefined) text = DICT[FALLBACK][key];
    if (text === undefined) return key;
    if (vars) {
      for (const [name, value] of Object.entries(vars)) {
        text = text.split(`{${name}}`).join(String(value));
      }
    }
    return text;
  }

  function applyI18n(root = typeof document !== "undefined" ? document : null) {
    if (!root) return;
    for (const el of root.querySelectorAll("[data-i18n]")) {
      el.textContent = t(el.dataset.i18n);
    }
    for (const el of root.querySelectorAll("[data-i18n-placeholder]")) {
      el.placeholder = t(el.dataset.i18nPlaceholder);
    }
    for (const el of root.querySelectorAll("[data-i18n-title]")) {
      el.title = t(el.dataset.i18nTitle);
    }
    for (const el of root.querySelectorAll("[data-i18n-aria]")) {
      el.setAttribute("aria-label", t(el.dataset.i18nAria));
    }
    document.title = t("app.title");
    for (const btn of document.querySelectorAll(".lang-btn")) {
      const active = btn.dataset.lang === current;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    }
  }

  function setLang(lang) {
    const next = normalizeLang(lang) || FALLBACK;
    if (next === current) {
      applyI18n();
      return current;
    }
    current = next;
    try {
      localStorage.setItem(STORAGE_KEY, current);
    } catch {
      /* 忽略持久化失败 */
    }
    if (typeof document !== "undefined") {
      document.documentElement.lang = current;
      applyI18n();
      document.dispatchEvent(new CustomEvent("tgi18nchange", { detail: { lang: current } }));
    }
    return current;
  }

  function init() {
    current = resolveInitialLang();
    if (typeof document !== "undefined") {
      document.documentElement.lang = current;
      applyI18n();
    }
  }

  const api = { t, apply: applyI18n, setLang, getLang: () => current, init, supported: SUPPORTED };

  if (typeof window !== "undefined") window.TGi18n = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
