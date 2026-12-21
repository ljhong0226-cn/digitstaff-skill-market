# 服务端加固（S1 / S2 / S3 / S5 / S6）

> 本机没有 digitstaff.cn 的后端源码（后端跑在 Convex 部署 `wry-manatee-359.convex.site`），
> 所以这一组改动以「可直接套用的实现 + 部署清单」形式给出。插件端已配合完成的改动标了 ✅。

## 0. 现状实测（2026-12-11 本机探测）

| 项 | 实测结果 |
|---|---|
| `GET /skills?page=1&page_size=1` | 列表字段 22 个，`current_version` 形如 `release:v2.0.3` |
| `POST /skills/{id}/download` | 返回 `download_url / version / file_size / gsn / content_hash / download_sha256 / download_host / fingerprint_status / identity_signature / signer_pub_key / algorithm / artifact_signature / recommend` |
| `download_url` 主机 | `wry-manatee-359.convex.site`，**302/307 跳到 `https://clawhub.ai/api/v1/download?slug=...&version=...`**（上游源） |
| `download_sha256` | **抽样 30 条，30 条全为空** → 插件端指纹策略目前只能是 warn，补齐后才能切 require |
| `gsn` / `identity/verify` | 抽样 20 条，20 条都有 gsn 且 `verified: true` → 插件端验签策略已默认 `require` |
| 限速 | 连续探测会撞 `429`（已有 `Retry-After`） |

> 结论：S5（补齐 `download_sha256`）是 S1~S6 里最该先做的一条，它同时决定插件端能不能切强制指纹。

---

## S1 下载链接改成短时效签名 URL

当前 `POST /skills/{id}/download` 返回的 `download_url` 是公开直链，任何人拿到就能 GET 到包（还会跳到 clawhub.ai）。
改成带 `exp / nonce / sig` 的签名 URL，有效期 120 秒，`sig = HMAC-SHA256(DOWNLOAD_SECRET, "id|version|exp|nonce")`。

```ts
// convex/lib/signedDownload.ts
const enc = new TextEncoder()

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function signDownload(secret: string, id: string, version: string, ttlSec = 120) {
  const exp = Math.floor(Date.now() / 1000) + ttlSec
  const nonce = crypto.randomUUID().replace(/-/g, '')
  const sig = await hmacHex(secret, `${id}|${version}|${exp}|${nonce}`)
  return { exp, nonce, sig }
}

export async function verifyDownload(
  secret: string,
  id: string,
  version: string,
  exp: number,
  nonce: string,
  sig: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!Number.isFinite(exp) || Math.floor(Date.now() / 1000) > exp) {
    return { ok: false, reason: 'expired' }
  }
  const expect = await hmacHex(secret, `${id}|${version}|${exp}|${nonce}`)
  // 定长比较，避免计时侧信道
  const a = enc.encode(expect)
  const b = enc.encode(sig)
  if (a.length !== b.length) return { ok: false, reason: 'bad-signature' }
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i]
  if (diff !== 0) return { ok: false, reason: 'bad-signature' }
  return { ok: true }
}
```

下载端点里接上（Convex HTTP action 或你现在的 `/download` 代理都适用）：

```ts
const { exp, nonce, sig } = req.body
const check = await verifyDownload(process.env.DOWNLOAD_SECRET!, slug, version, exp, nonce, sig)
if (!check.ok) return new Response('forbidden', { status: 403 })
// 可选：nonce 一次性（见 S3 的同一张表），用过即删，防止链接被转发复用
```

`POST /skills/{id}/download` 返回体里带上 `sign: { exp, nonce, sig }`，插件端不需要改协议。
（插件端 ✅ 已支持：它会把 `download_url` 连同签名参数原样 GET，主机白名单已放行 `convex.site` 与 `clawhub.ai`。）

---

## S2 `page_size` 服务端封顶

插件端已把每页条数从 1000 降到 200 并改成**分页拉全量**（✅ `maxListPageSize: 200`，`maxCatalogPages: 50`），
但服务端必须自己封顶——否则直接 curl 传 `page_size=100000` 仍然一次拖走全库。

```ts
const raw = Number(req.query.page_size ?? 20)
const page = Math.max(Number(req.query.page ?? 1) || 1, 1)
const pageSize = Math.min(Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 20, 200)
if (raw > 200) return json({ message: 'page_size 上限 200', error_code: 'PAGE_SIZE_TOO_LARGE' }, 400)
```

建议：`page_size > 200` 直接 400（比静默截断更好定位问题），同时把列表 SQL 加上 `limit/pageSize` 与 `offset`。

---

## S3 分级限速

插件端 ✅ 已带 `x-ds-client: dsh-skill-market/0.2.0` 头（**会随开源公开，只当来源标签，不要当鉴权**）。

| 端点 | 无 key / 普通 UA | 带 `x-ds-client` |
|---|---|---|
| `GET /skills`（列表） | 20 次 / 60s / IP | 120 次 / 60s / IP |
| `POST /skills/{id}/download` | 5 次 / 10min / IP | 30 次 / 10min / IP（建议再加「不同技能数」上限，例如 10 个不同 id / 10min） |
| `GET /skills/identity/verify` | 20 次 / 60s / IP | 120 次 / 60s / IP |

Convex 侧可以直接用官方的 `@convex-dev/rate-limiter`：`rateLimiter.limit(ctx, 'download', { key: ip, count: 1 })`，
超限返回 429 + `Retry-After`（插件端已有 429 重试逻辑，会读这个头）。

```ts
const client = req.headers.get('x-ds-client') ?? ''
const tier = client.startsWith('dsh-skill-market/') ? 'plugin' : 'anon'
const quota = tier === 'plugin' ? 30 : 5
const { ok, retryAfter } = await limiter.check(ctx, 'download', { key: clientIp(req), count: 1 })
if (!ok) return new Response('too many requests', { status: 429, headers: { 'retry-after': String(retryAfter) } })
```

> IP 取值注意：Convex 在网关后面，`x-forwarded-for` 最左端可被伪造；按你的 CDN 实际注入头取值（阿里云 CDN 常见 `x-forwarded-for` 最右端 / `top-client-ip`）。

---

## S4 管理面与公开面分离

`/admin/revocations`、`/auth/*`、`/cert/*`、`/invoice/*` 不要和 `/api/v1/*` 同一个网关暴露面：
挪到独立域名或独立 Convex 部署，并在网关层对 `/api/v1/*` 之外的前缀做来源白名单（只允许你们的后台 IP / 管理域名）。

---

## S5 补齐 `download_sha256`（当前 0/30，必须做）

这是插件端把指纹策略从 `warn` 切到 `require` 的前提。建议两个动作：

1. **写入时**：上传/同步技能包的流水线里算 `sha256(zip)` 并落库（`download_sha256` 字段）。
2. **存量回填**：一次性任务，对每条技能取一次当前 artifact（必要时下载）算 sha256 写回；并把 `fingerprint_status` 从空改成 `verified`。

```ts
import { createHash } from 'node:crypto'
import { action, internalMutation } from './_generated/server'

export const backfillFingerprints = action({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.runQuery('skills:listMissingFingerprint', { limit: 200 })
    for (const row of rows) {
      const buf = new Uint8Array(await (await fetch(row.artifactUrl)).arrayBuffer())
      const sha = createHash('sha256').update(buf).digest('hex')
      await ctx.runMutation('skills:setFingerprint', { id: row.id, sha256: sha, status: 'verified' })
    }
    return { processed: rows.length }
  },
})
```

顺带把 `download_url` 的 307 目标收进你自己的下载代理（`/api/v1/download`）——现在直接跳 `clawhub.ai`，
一旦上游改路径或做防盗链，所有客户端的安装会整体失败；代理到你自己的存储（或至少你自己域名）更稳。

---

## S6 WAF / CDN 规则（阿里云 WAF 或 Nginx 都行）

1. `page_size > 200` 直接 403/400（服务端已做，WAF 作为第一道）。
2. `/api/v1/skills/*/download` 单 IP 高频（>30 次 / 10min）→ 质询或限速。
3. 拦批量 UA（curl / python / Go-http-client）对 `POST .../download` 的连续请求，但放行 `x-ds-client`。
4. 给 `/api/v1/*` 开响应缓存（列表接口 `Cache-Control: public, max-age=60`）——把目录读取压到 CDN，不打后端。

Nginx 参考：

```nginx
limit_req_zone $binary_remote_addr zone=api_dl:10m rate=10r/m;

location ~ ^/api/v1/skills/[^/]+/download$ {
    limit_req zone=api_dl burst=5 nodelay;
    limit_req_status 429;
    proxy_pass http://convex_upstream;
}
```

阿里云 WAF 自定义规则（表达式大意）：

```
(request.path contains "/api/v1/skills" && request.args contains "page_size=" && 
 parse_args(request.args)["page_size"] > 200) => block
```

---

## 落地顺序（三步）

1. **S5 指纹回填 + 写入时算 sha256**（决定插件端能否切 `require`）。
2. **S1 签名下载 + S2 封顶 + S3 限速**（后端与网关一起上）。
3. **S6 WAF 规则** 兜底，并观察 429 命中率是否误伤正常用户。
