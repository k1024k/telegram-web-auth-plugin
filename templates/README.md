# 数据模板说明

本目录是扩展两组导入功能的空模板。把 `<...>` 里的占位内容替换成真实值后，直接粘贴进弹窗即可。
以 `_` 开头的键（如 `_note`）扩展会自动忽略，用来写提示，删掉也不影响导入。

| 文件 | 对应功能 | 说明 |
|---|---|---|
| `passkey-pem.template.json` | Passkey 标签 → 导入 JSON | 私钥用 PKCS#8 PEM 表示，最常见 |
| `passkey-jwk.template.json` | Passkey 标签 → 导入 JSON | 私钥用 JWK 表示（内部导出格式） |
| `authkey-full.template.json` | AuthKey 标签 → 导入并登录 | 完整格式，可同时带多个 DC 与 salt |
| `authkey-minimal.template.json` | AuthKey 标签 → 导入并登录 | 精简格式，只导一个 DC |

---

## 1. Passkey

### 字段

| 字段 | 必填 | 说明 |
|---|---|---|
| `credentialId` | ✅ | 32 字节随机数的 base64url，长度 43 位 |
| `privateKeyPem` | ✅（与 JWK 二选一） | P-256 私钥的 PKCS#8 PEM，保留换行 |
| `privateKeyJwk` | ✅（与 PEM 二选一） | `kty: EC`、`crv: P-256`，`x`/`y`/`d` 均为 32 字节 base64url |
| `user.id` | 建议填 | 即 WebAuthn 的 userHandle，规则见下 |
| `user.name` | 可选 | 手机号或用户名 |
| `user.displayName` | 可选 | 列表里显示的名字 |
| `rpId` | 可选 | 默认 `telegram.org`；Web A/K 的凭据用这个值 |
| `session` | 可选 | 来源会话标识，不影响导入结果 |
| `publicKeyCose` | 可选 | COSE 公钥 base64url，扩展不依赖它 |

### `user.id` 的规则

Telegram 的 userHandle 是 **`base64url("1:" + 数字 userId)`**：

```
userId = 123456789
待编码 = "1:123456789"
base64url → MToxMjM0NTY3ODk
```

无 padding、`+` 换 `-`、`/` 换 `_`。填错会导致登录时匹配不到用户，但不会报错，所以这里要仔细。

### 常见错误

- `缺少 credentialId` —— 字段拼写错误或为空
- `缺少有效的 EC P-256 私钥` —— PEM 少了 `BEGIN/END` 行，或不是 P-256（比如 P-384、RSA）
- PEM 里的 `\n` 必须是真实换行转义；从别处复制时常被压成一行

---

## 2. AuthKey

### 两种格式都支持

**完整格式**（推荐，多 DC 一起迁移）：

```json
{
  "mainDc": 2,
  "userAuth": { "dcID": 2, "id": "123456789" },
  "authKeys": { "dc2": "…512 位十六进制…" },
  "serverSalts": { "dc2": "…可选…" }
}
```

**精简格式**（只导主 DC）：

```json
{ "dcId": 2, "userId": "123456789", "authKey": "…512 位十六进制…" }
```

### 硬性要求

- `authKey` 必须是 **512 位十六进制 = 256 字节**。导入前会校验长度与字符合法性，不合规直接报错（例如 `dc2 的 authKey 需要 512 位十六进制（256 字节），当前为 26 位`），不会写入半截数据。
- 大写与空格会自动归一化，粘贴时带换行也不影响。
- `dcN` 的 N 是 DC 编号（1–5），必须和 `mainDc` 对应存在。
- `serverSalts` 可选；缺省时网页会重新申请 salt，通常不影响登录。

### 最省事的做法

不要手写：在已登录的 Telegram Web 标签页打开弹窗 → AuthKey 标签 → **提取当前页** → 直接导出 JSON 留档。
模板只在「从别处拿到零散数据、需要手工拼一份」时才用。

---

## 3. 怎么用

1. 复制对应模板，替换全部 `<...>` 占位内容
2. 保存成 `.json`（注意别存成 `.json.txt`）
3. 弹窗里粘贴，或点「选择文件」选中它
4. AuthKey 导入会清空当前页登录态并刷新——先确认原账号已备份

想先验证流程是否通，可以点「生成测试密钥」：它会就地生成一份**结构合法**的 Passkey JSON 填入文本框，导入后能在列表里看到，用来确认安装与存储都正常。

---

## 4. 安全提醒

这些文件里装着的是**等同账号完全控制权**的密钥：有了 auth_key 或 Passkey 私钥，不需要密码、不需要二次验证就能登录。

- 不要放进网盘同步目录、聊天记录、代码仓库
- 用完即删，别留 `.json` 在下载文件夹
- 扩展只把数据存在浏览器本地存储里，不会上传任何服务器
