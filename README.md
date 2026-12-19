# Telegram Web Auth Plugin

[中文](#中文) | [English](#english)

基于 Manifest V3 的 Telegram Web 自定义 Passkey 与 AuthKey 浏览器扩展，包含两个独立功能标签页，覆盖 Passkey 登录链路与登录后会话迁移：

- **Passkey 标签页**：导入并管理 P-256 Passkey（PEM / JWK）、接管 `navigator.credentials.get` 用本地私钥完成 WebAuthn 断言签名、可选拦截 `navigator.credentials.create` 自动生成并保存 Passkey、JSON 导出 / 导入 / 删除
- **AuthKey 标签页**：从 Web A（`localStorage`）与 Web K（`IndexedDB: tweb/session`）提取当前账号 MTProto AuthKey、导入 AuthKey JSON 并刷新登录、支持完整 / 精简两种格式与 512 位十六进制校验
- **公共脚本**：`inject.js` 主世界劫持与消息桥接、`content.js` 会话读写与校验、`background.js` 零依赖确定性 CBOR 编码器与 ECDSA P-256（IEEE P1363 → ASN.1 DER）签名
- 当前适配 Telegram Web A（`https://web.telegram.org/a/`）与 Web K（`https://web.telegram.org/k/`），Firefox 需 128+（`world: "MAIN"`）
- 扩展不发起任何网络请求，私钥与 AuthKey 仅保存在浏览器本地存储，弹窗支持简体中文 / English

同时提供：
- Chrome / Edge 版 `telegram-web-auth-plugin.zip` 与 Firefox 128+ 版 `telegram-web-auth-plugin-firefox.xpi`（已随仓库同步最新构建）
- 完整的中英文 README，以及 `templates/` 导入模板（Passkey PEM / JWK、AuthKey 完整 / 精简）与字段说明
- `pack.bat` / `pack-firefox.bat` 一键打包脚本
- 安全提示：导出的 Passkey JSON 与 AuthKey JSON 等同于账号核心授权凭证，注意保管

GitHub：https://github.com/k1024k/telegram-web-auth-plugin

[中文](#中文) | [English](#english)

## 截图 / Screenshots

| Passkey（English UI） | AuthKey（English UI） |
|---|---|
| ![Passkey tab](screenshots/passkey-tab.png) | ![AuthKey tab](screenshots/authkey-tab.png) |

---

## 中文

### 功能详情

- **自定义 Passkey 登录**：导入自己持有的 P-256 Passkey 私钥，接管 `navigator.credentials.get`，在 Telegram Web 登录时用导入的私钥完成 WebAuthn 断言签名。
- **拦截 Passkey 注册**：可选开启，接管 `navigator.credentials.create`，自动生成新的 ECDSA P-256 密钥对并保存到扩展本地存储，返回合法的 attestation 响应。
- **Passkey 管理**：导入 JSON（粘贴或选择文件）、导出全部、逐条导出、删除，显示已保存数量角标。
- **AuthKey 提取**：在已登录的 Telegram Web 标签页中一键读取会话数据（Web A 读取 `localStorage`，Web K 读取 `IndexedDB` 的 `tweb/session`），生成可复制的 JSON。
- **AuthKey 导入登录**：粘贴或回灌 AuthKey JSON，写入当前页面的登录态并自动刷新完成登录。
- **多语言弹窗**：内置简体中文 / English，右上角一键切换并记忆选择。

### 工作原理

```
web.telegram.org (MAIN world)           ISOLATED world            Extension background
┌──────────────────────────┐  postMessage ┌───────────────┐  runtime  ┌────────────────────┐
│ inject.js                │ ───────────▶│ content.js    │ ─────────▶│ background.js      │
│ 劫持 credentials.get /   │◀─────────── │ 消息桥接 /    │◀───────── │ 选凭据 / ECDSA 签名 │
│ create                   │             │ 会话读写      │           │ CBOR / JWS 组装     │
└──────────────────────────┘             └───────────────┘           └────────────────────┘
```

- `inject.js` 在页面主世界运行（`document_start`），将 `navigator.credentials.get/create` 的请求通过 `window.postMessage` 转发给隔离世界的 `content.js`。无匹配凭据或开关关闭时，回退到浏览器原生 WebAuthn。
- `background.js` 负责筛选匹配 `rpId` 的已存 Passkey、计算 `clientDataJSON` / `authenticatorData`、使用 ECDSA P-256（ES256）签名并将 IEEE P1363 签名转换为 ASN.1 DER，同时递增 `signCount`。
- 注册拦截会生成随机 32 字节 `credentialId`、构造 COSE EC2 公钥与 `fmt: "none"` 的 attestation 对象，并将新 Passkey 存入 `chrome.storage.local`。
- AuthKey 的提取与导入由 `content.js` 在页面上下文完成，`popup.js` 只负责与当前活动标签页通信。

### 安装

#### Chrome / Edge

1. 解压 `telegram-web-auth-plugin.zip` 到一个固定目录（或直接使用本项目源码目录）。
2. 打开 `chrome://extensions`（Edge 为 `edge://extensions`），开启右上角「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的目录。
4. 打开或刷新 `https://web.telegram.org/a/` 或 `/k/`，点击工具栏扩展图标即可使用。

#### Firefox（128+）

1. 临时加载：打开 `about:debugging#/runtime/this-firefox` →「临时载入附加组件」→ 选择 `telegram-web-auth-plugin-firefox.xpi`。
2. 正式版 Firefox 不允许直接安装未签名扩展；如需持久安装，请使用 Developer Edition / Nightly 并在 `about:config` 中关闭 `xpinstall.signatures.required`，或对扩展签名后再安装。

> Firefox 128 起才支持 content script 的 `world: "MAIN"`，更低版本无法工作。

### 使用说明

弹窗分为 **Passkey** 与 **AuthKey** 两个标签页，打开时会记住上次停留的标签页。

#### Passkey 标签页

| 控件 | 说明 |
|---|---|
| 启用 Passkey 登录拦截 | 总开关（默认开启）。关闭后所有 WebAuthn 请求回退原生实现 |
| 拦截注册请求 | 默认关闭。开启后，网页发起的 Passkey 注册会被扩展接管并自动生成新密钥 |
| 导入 JSON | 将文本框中的 Passkey JSON 导入并保存（支持单个对象或数组，`credentialId` 相同则覆盖） |
| 选择文件 | 从本地 `.json` 文件读取并导入 |
| 生成测试密钥 | 就地生成一份结构合法的测试 Passkey JSON 填入文本框，用于验证安装与存储流程 |
| 导出全部 | 将全部 Passkey 下载为 `telegram-passkeys.json` |
| 已保存列表 | 每条显示标签、`rpId`、使用次数与 `credentialId`，支持逐条导出 / 删除 |

**Passkey 导入格式**（字段二选一：`privateKeyPem` 或 `privateKeyJwk`）：

```json
{
  "label": "My Telegram Passkey",
  "rpId": "telegram.org",
  "credentialId": "<32 字节随机数的 base64url，43 位>",
  "user": { "id": "MToxMjM0NTY3ODk", "name": "+10000000000", "displayName": "Example User" },
  "privateKeyPem": "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
}
```

- `credentialId` 必填；`privateKeyPem` 必须是 PKCS#8、P-256 曲线（会自动转成 JWK 保存）。
- `rpId` 缺省为 `telegram.org`；请求的 rpId 与已存 rpId 相同或互为子域即可匹配。
- `user.id` 即 WebAuthn 的 `userHandle`，规则为 `base64url("1:" + 数字 userId)`。
- 更多字段与模板见 [`templates/README.md`](templates/README.md)。

#### AuthKey 标签页

| 控件 | 说明 |
|---|---|
| 提取当前页 | 读取当前活动标签页（必须位于 `https://web.telegram.org/`）的登录态并生成 AuthKey JSON |
| 复制 / 导出 | 复制提取结果到剪贴板，或下载为 `tg-authkey-<uid>.json` |
| 导入并登录 | 将文本框中（或导入文件回灌）的 AuthKey JSON 写入当前 Telegram Web 标签页并刷新登录 |

> **注意**：导入 AuthKey 会先清空当前页的 `localStorage`（以及 Web K 的 `tweb/session`）再写入新会话并刷新页面。请先导出备份原账号。

**提取结果格式**：

```json
{
  "client": "weba",
  "origin": "https://web.telegram.org",
  "mainDc": 2,
  "userAuth": { "dcID": 2, "id": "123456789" },
  "authKeys": { "dc2": "<512 位十六进制>" },
  "serverSalts": { "dc2": "<可选>" },
  "extractedAt": "2026-12-19T12:00:00.000Z"
}
```

**导入支持两种格式**：

1. 完整格式：`{ "mainDc": 2, "userAuth": { "dcID": 2, "id": "..." }, "authKeys": { "dc2": "..." }, "serverSalts": { "dc2": "..." } }`
2. 精简格式：`{ "dcId": 2, "userId": "123456789", "authKey": "<512 位十六进制>" }`

硬性要求：每个 `authKey` 去空白、转小写后必须是 **512 位十六进制（256 字节）**，否则导入会被直接拒绝并提示实际位数，不会写入半截数据。

### 打包

| 脚本 | 产物 | 说明 |
|---|---|---|
| `pack.bat` | `telegram-web-auth-plugin.zip` | Chrome / Edge 版，使用 `background.service_worker` |
| `pack-firefox.bat` | `telegram-web-auth-plugin-firefox.xpi` | 将后台转为 `background.scripts`，写入 `browser_specific_settings.gecko.id = telegram-web-auth-plugin@local.dev`，最低版本 `128.0` |

两个包均包含 7 个文件：`manifest.json`、`inject.js`、`content.js`、`background.js`、`popup.html`、`popup.js`、`i18n.js`。`templates/` 与本文档不打包进扩展。

### 目录结构

| 路径 | 作用 |
|---|---|
| `manifest.json` | Chrome / Edge MV3 清单（`storage`、`activeTab`、`web.telegram.org` 主机权限） |
| `inject.js` | 页面主世界脚本：劫持 WebAuthn API 并桥接消息 |
| `content.js` | 隔离世界脚本：消息桥接、AuthKey 提取 / 校验 / 写入 |
| `background.js` | 后台服务：零依赖 CBOR 编码、ECDSA P-256 签名、Passkey 存储 |
| `popup.html` / `popup.js` | 弹窗界面与交互逻辑（380 × 580 双标签页） |
| `i18n.js` | 中英文词典与语言切换 |
| `pack.bat` / `pack-firefox.bat` | Chrome/Edge 与 Firefox 打包脚本 |
| `templates/` | Passkey / AuthKey 导入模板与字段说明（不打包） |

### 安全与隐私

- 私钥与 AuthKey 仅保存在浏览器本地存储（`chrome.storage.local`、页面 `localStorage` / `IndexedDB`），扩展**不会上传任何数据到服务器**，也没有任何网络请求代码。
- 导出的 Passkey JSON 与 AuthKey JSON 等同于账号核心授权凭证，注意保管。
- 导入 AuthKey 会重置当前页登录态，操作前请确认已备份。

### 已知限制

- 从 Telegram Desktop、Telethon 等使用不同 `api_id` 的客户端导出的 AuthKey，导入 Web 后可能因风控或协议差异出现 `AUTH_KEY_UNREGISTERED`；Web A 与 Web K 之间互相导入通常可直接复用。
- AuthKey 仅支持 JSON 导出 / 导入，不提供 SQLite 备份。
- Firefox 需 128+；未签名 `.xpi` 的安装方式受限（见上文）。
- 本扩展与 Telegram 官方无关，仅供学习与个人账号迁移使用；请遵守 Telegram 服务条款并自行承担使用风险。

---

## English

### Features

- **Passkey tab**: Import and manage P-256 Passkeys (PEM / JWK), hook `navigator.credentials.get` to sign WebAuthn assertions with the local private key, optionally intercept `navigator.credentials.create` to generate and store new Passkeys, and export / import / delete JSON entries
- **AuthKey tab**: Extract the current account's MTProto AuthKey from Web A (`localStorage`) and Web K (`IndexedDB: tweb/session`), import AuthKey JSON and reload to sign in, with full / minimal formats and 512-hex validation
- **Shared scripts**: `inject.js` for main-world hooks and message bridging, `content.js` for session I/O and validation, `background.js` with a dependency-free deterministic CBOR encoder and ECDSA P-256 signing (IEEE P1363 → ASN.1 DER)
- Targets Telegram Web A (`https://web.telegram.org/a/`) and Web K (`https://web.telegram.org/k/`); Firefox 128+ required (`world: "MAIN"`)
- Makes no network requests; keys and AuthKeys stay in local browser storage; popup supports Simplified Chinese / English

Also included:
- Prebuilt Chrome / Edge `telegram-web-auth-plugin.zip` and Firefox 128+ `telegram-web-auth-plugin-firefox.xpi` (kept in sync in this repository)
- Full Chinese / English README plus `templates/` import templates (Passkey PEM / JWK, AuthKey full / minimal) and field documentation
- `pack.bat` / `pack-firefox.bat` one-step packaging scripts
- Security note: exported Passkey JSON and AuthKey JSON are equivalent to core account authorization credentials — keep them safe

GitHub: https://github.com/k1024k/telegram-web-auth-plugin

### How It Works

```
web.telegram.org (MAIN world)           ISOLATED world            Extension background
┌──────────────────────────┐  postMessage ┌───────────────┐  runtime  ┌────────────────────┐
│ inject.js                │ ───────────▶│ content.js    │ ─────────▶│ background.js      │
│ hooks credentials.get /  │◀─────────── │ message bridge│◀───────── │ key selection /    │
│ create                   │             │ session I/O   │           │ ECDSA, CBOR, JWS   │
└──────────────────────────┘             └───────────────┘           └────────────────────┘
```

- `inject.js` runs in the page's main world at `document_start` and forwards `navigator.credentials.get/create` requests to `content.js` via `window.postMessage`. When no credential matches or the feature is disabled, calls fall back to the browser's native WebAuthn implementation.
- `background.js` selects a stored Passkey matching the `rpId`, builds `clientDataJSON` / `authenticatorData`, signs with ECDSA P-256 (ES256), converts the IEEE P1363 signature to ASN.1 DER, and increments `signCount`.
- Registration interception generates a random 32-byte `credentialId`, builds a COSE EC2 public key and a `fmt: "none"` attestation object, and stores the new Passkey in `chrome.storage.local`.
- AuthKey extraction and import run inside `content.js` in the page context; `popup.js` only communicates with the active tab.

### Installation

#### Chrome / Edge

1. Extract `telegram-web-auth-plugin.zip` to a permanent folder (or use this repository directory directly).
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the folder containing `manifest.json`.
4. Open or refresh `https://web.telegram.org/a/` or `/k/`, then click the extension icon.

#### Firefox (128+)

1. Temporary load: open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** → select `telegram-web-auth-plugin-firefox.xpi`.
2. Release Firefox refuses unsigned extensions. For a persistent install, use Developer Edition / Nightly with `xpinstall.signatures.required` disabled in `about:config`, or sign the extension first.

> Content scripts support `world: "MAIN"` only from Firefox 128 onward; older versions will not work.

### Usage

The popup has two tabs, **Passkey** and **AuthKey**, and remembers the last active tab.

#### Passkey tab

| Control | Description |
|---|---|
| Enable Passkey login interception | Master switch (on by default). When off, all WebAuthn calls fall back to the native implementation |
| Intercept registration | Off by default. When on, Passkey creation requests on the page are handled by the extension and a new key is generated automatically |
| Import JSON | Import and save the Passkey JSON in the text area (single object or array; an existing entry with the same `credentialId` is replaced) |
| Choose file | Read and import a local `.json` file |
| Generate key | Fill the text area with a structurally valid test Passkey JSON to verify the install and storage flow |
| Export all | Download all stored Passkeys as `telegram-passkeys.json` |
| Saved list | Each row shows the label, `rpId`, usage count, and `credentialId`, with per-entry export / delete buttons |

**Passkey import format** (provide either `privateKeyPem` or `privateKeyJwk`):

```json
{
  "label": "My Telegram Passkey",
  "rpId": "telegram.org",
  "credentialId": "<base64url of 32 random bytes, 43 chars>",
  "user": { "id": "MToxMjM0NTY3ODk", "name": "+10000000000", "displayName": "Example User" },
  "privateKeyPem": "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
}
```

- `credentialId` is required; `privateKeyPem` must be a PKCS#8 P-256 private key (converted to JWK internally).
- `rpId` defaults to `telegram.org`; a request matches when its rpId equals the stored value or one is a subdomain of the other.
- `user.id` maps to the WebAuthn `userHandle` and follows `base64url("1:" + numeric userId)`.
- See [`templates/README.md`](templates/README.md) for field details and templates (in Chinese).

#### AuthKey tab

| Control | Description |
|---|---|
| Extract current page | Read the session from the active tab (must be on `https://web.telegram.org/`) and build the AuthKey JSON |
| Copy / Export | Copy the extracted JSON to the clipboard, or download it as `tg-authkey-<uid>.json` |
| Import & login | Write the AuthKey JSON from the text area into the active Telegram Web tab and reload to sign in |

> **Warning**: Importing an AuthKey clears the page's `localStorage` (and Web K's `tweb/session`) before writing the new session and reloading. Export a backup of the current account first.

**Extracted JSON shape**:

```json
{
  "client": "weba",
  "origin": "https://web.telegram.org",
  "mainDc": 2,
  "userAuth": { "dcID": 2, "id": "123456789" },
  "authKeys": { "dc2": "<512 hex chars>" },
  "serverSalts": { "dc2": "<optional>" },
  "extractedAt": "2026-12-19T12:00:00.000Z"
}
```

**Two import formats are accepted**:

1. Full: `{ "mainDc": 2, "userAuth": { "dcID": 2, "id": "..." }, "authKeys": { "dc2": "..." }, "serverSalts": { "dc2": "..." } }`
2. Minimal: `{ "dcId": 2, "userId": "123456789", "authKey": "<512 hex chars>" }`

Each `authKey` is trimmed, lowercased, and must be **512 hexadecimal characters (256 bytes)**. Invalid values are rejected with the actual length reported, so partial data is never written.

### Packaging

| Script | Output | Notes |
|---|---|---|
| `pack.bat` | `telegram-web-auth-plugin.zip` | Chrome / Edge build using `background.service_worker` |
| `pack-firefox.bat` | `telegram-web-auth-plugin-firefox.xpi` | Converts background to `background.scripts`, adds `browser_specific_settings.gecko.id = telegram-web-auth-plugin@local.dev` and `strict_min_version = 128.0` |

Both packages contain 7 files: `manifest.json`, `inject.js`, `content.js`, `background.js`, `popup.html`, `popup.js`, and `i18n.js`. `templates/` and this README are not packaged.

### Project Structure

| Path | Purpose |
|---|---|
| `manifest.json` | Chrome / Edge MV3 manifest (`storage`, `activeTab`, `web.telegram.org` host permissions) |
| `inject.js` | Main-world script: hooks WebAuthn APIs and bridges requests |
| `content.js` | Isolated-world script: message bridge, AuthKey extraction / validation / write |
| `background.js` | Background service: dependency-free CBOR encoder, ECDSA P-256 signing, Passkey storage |
| `popup.html` / `popup.js` | Popup UI and interaction logic (380 × 580, two tabs) |
| `i18n.js` | Chinese / English dictionaries and language switching |
| `pack.bat` / `pack-firefox.bat` | Packaging scripts for Chrome/Edge and Firefox |
| `templates/` | Passkey / AuthKey import templates and field docs (not packaged) |

### Security & Privacy

- Private keys and AuthKeys stay in local browser storage (`chrome.storage.local`, page `localStorage` / `IndexedDB`). The extension **does not upload anything to any server** and contains no network request code.
- Exported Passkey JSON and AuthKey JSON are equivalent to core account authorization credentials — keep them safe.
- Importing an AuthKey resets the current page's login state; back up the current account first.

### Known Limitations

- AuthKeys exported from clients with a different `api_id` (Telegram Desktop, Telethon, etc.) may trigger `AUTH_KEY_UNREGISTERED` on Web due to risk control or protocol differences; keys extracted from Web A and Web K are generally interchangeable.
- AuthKey backup is JSON export / import only; no SQLite backup is provided.
- Firefox 128+ is required, and installing an unsigned `.xpi` has restrictions (see above).
- This project is not affiliated with Telegram. It is provided for learning and personal account migration; use it in compliance with Telegram's Terms of Service and at your own risk.
