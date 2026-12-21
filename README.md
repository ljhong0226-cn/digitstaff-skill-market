<div align="center">

<img src="./icon.svg" width="76" height="76" alt="digitstaff 技能市场" />

# 数字员工 · 技能市场（DSH 插件）

**digitstaff Skill Market** —— 在 DSH 里直接浏览、安装、管理来自 [digitstaff.cn](https://digitstaff.cn/skill-overview) 的技能，不用离开对话窗口。

[简体中文](./README.md) · [English](./README.en.md)

<a href="https://digitstaff.cn"><img alt="官网" src="https://img.shields.io/badge/%E5%AE%98%E7%BD%91-digitstaff.cn-0b0b0f?style=flat-square"></a>
<a href="https://digitstaff.cn/skill-overview"><img alt="技能市场" src="https://img.shields.io/badge/%E6%8A%80%E8%83%BD%E5%B8%82%E5%9C%BA-692%20%E6%9D%A1-0b0b0f?style=flat-square"></a>
<img alt="DSH" src="https://img.shields.io/badge/DSH-0.2.x-26262d?style=flat-square">
<img alt="版本" src="https://img.shields.io/badge/version-0.1.0-0b0b0f?style=flat-square">
<img alt="零依赖" src="https://img.shields.io/badge/%E4%BE%9D%E8%B5%96-0-26262d?style=flat-square">

</div>

---

## 它做什么

把 **数字员工技能目录** 搬进 DSH 侧边栏，点一下就是一个完整的市场页面：

- 侧边栏「插件」正下方多一个 **技能市场** 入口，点开是整页市场
- 实时搜索、分类筛选、**692 条**已上架技能的分页浏览
- **一键安装**：下载 zip → 校验 → 解压 → 落到 `$DSH_HOME/skills/<name>/`
- DSH 的文件系统 skill provider 会立即发现它（Chokidar 监视），输入 `/技能名` 即可调用，**无需重启**
- 支持卸载，并在详情里显示完整性指纹与签名状态

数据来自公开的市场接口 `https://digitstaff.cn/api/v1`。这个接口**不发 CORS 响应头**，浏览器半边根本读不到，所以目录必须由插件的 **Host 半边**代理——这也是本插件要拆成两半的原因。

## 功能

| | |
|---|---|
| **实时目录** | 692 条技能，10 分钟缓存，快照落盘 |
| **即时搜索** | 名称 / 中文名 / 描述 / 作者 / 分类的本地过滤 |
| **分页浏览** | 每页 24 · 48 · 96 条，页码式分页（首尾常驻 + 中间省略） |
| **详情面板** | 版本 / 权限 / 下载量 / 作者 / 作用域 / 层级 / `SKILL.md` 预览 / 官网深链 |
| **安装卸载** | 原子写入（临时目录 → rename），目录重名自动加后缀 |
| **格式规范化** | 线上约 1/3 的包 frontmatter 不合规，安装时自动修正，避免被 DSH 静默丢弃 |
| **排错可见** | `/status` 接口、页面内失败诊断 JSON、`rpc.log` 追踪 |
| **深浅主题** | 黑白基调，右上角一键切换，偏好存 `localStorage` |
| **中英双语** | 内置 `zh` / `en` 两套文案 |
| **零依赖** | 无构建、无 `node_modules`，纯 ESM + 原生 `fetch` |

## 环境要求

- **DSH 0.2.x**（在 `0.2.1-rc.2` 上开发与验证）
- 能访问 `https://digitstaff.cn`
- Node.js 20+（**仅**运行测试脚本时需要）

## 安装

### 方式 A · DSH 插件管理器（推荐）

侧边栏 → **插件** → **添加插件**，填入：

```
https://github.com/ljhong0226-cn/digitstaff-skill-market
https://github.com/ljhong0226-cn/digitstaff-skill-market#main
```

装完**刷新页面**（`Ctrl+R`）。浏览器半边随页面模块图加载，必须刷新；Host 半边走 HMR，立即生效。

### 方式 B · 写进 profile 清单

编辑 `<DSH_HOME>/profiles/desktop/package.json`：

```json
{
  "dependencies": {
    "@digitstaff/dsh-skill-market": "github:ljhong0226-cn/digitstaff-skill-market#main"
  },
  "dsh": {
    "profile": {
      "bundles": [
        "@deepseek-ai/dsh-base",
        "@deepseek-ai/dsh-web-app",
        "@digitstaff/dsh-skill-market"
      ]
    }
  }
}
```

```powershell
cd "$env:USERPROFILE\.dsh\profiles\desktop"
pnpm install
```

然后重启 DSH。等价的一行命令：

```powershell
pnpm add "github:ljhong0226-cn/digitstaff-skill-market#main"
```

> 生产环境建议把 `#main` 换成版本标签，例如 `#v0.1.0`。从 git 安装**没有 npm 那样的 tarball 完整性哈希**，靠 tag 固定才能复现。

### 方式 C · 本地开发（`link:`）

先克隆，再把 profile 指向工作副本：

```powershell
git clone https://github.com/ljhong0226-cn/digitstaff-skill-market
cd "$env:USERPROFILE\.dsh\profiles\desktop"
pnpm add "link:D:/path/to/digitstaff-skill-market"
```

同样要把包名加进 `dsh.profile.bundles`，然后重启 DSH。改 `client.js` 刷新页面即可；改 `index.js` 由 HMR 重载。

### 装完之后

市场入口在 **侧边栏 → 技能市场**。安装一个技能会写到：

```
$DSH_HOME/skills/<kebab-case 名称>/SKILL.md
```

`DSH_HOME` 默认是 `%USERPROFILE%\.dsh`。

## 使用

1. 侧边栏 → **技能市场**
2. 搜索（`财务`、`翻译`、`投资`…），或点分类
3. 点卡片看详情，然后 **安装**
4. 回到对话，输入 `/` —— 或直接 `/技能名`

> DSH 的 `/` 菜单有缓存。刚装完没出现的话，**新开一个会话**即可。

## 配置

本包的 `cordis.patch.yml` 往 profile 里插一行插件，`config` 就是 `apply(ctx, config)` 的第二个参数：

```yaml
- insert:
    - id: digitstaff-skill-market
      name: '@digitstaff/dsh-skill-market'
      config:
        apiBase: 'https://digitstaff.cn/api/v1'
        cacheTtlMs: 600000
        dataSource: 'api'
```

| 配置项 | 默认值 | 含义 |
|---|---|---|
| `apiBase` | `https://digitstaff.cn/api/v1` | 市场接口基址，可指向测试环境 |
| `dataSource` | `api` | 仅由 `/status` 回显，不改变行为 |
| `cacheTtlMs` | `600000` | 目录缓存时长；过期后后台续期 |
| `requestTimeoutMs` | `20000` | 目录与元数据请求超时 |
| `downloadTimeoutMs` | `60000` | 技能包下载超时 |
| `maxZipBytes` | `52428800` | 下载体积硬上限（50 MB） |
| `maxListPageSize` | `200` | 每页条数；目录按页拉全（`maxCatalogPages` 默认 50） |
| `exposeHttpRoute` | `false` | 是否注册回环 HTTP 路由 `/digitstaff-market/api/*`；默认关，浏览器只走 Connection RPC |
| `allowedDownloadHosts` | `digitstaff.cn`、`wry-manatee-359.convex.site`、`clawhub.ai` | 下载地址主机白名单（含子域），每一跳重定向都重新校验 |
| `maxDownloadRedirects` | `3` | 下载链接最多跟随几次重定向 |
| `fingerprintPolicy` | `warn` | `require` = 没有登记 SHA-256 或对不上就拒装；`warn` = 无指纹照装但记未校验 |
| `signaturePolicy` | `require` | `require` = `verified !== true` 直接拒装；`warn` = 只记录状态 |

## 工作方式

两个硬约束决定了「Host + Client」两半的拆分：**市场接口不发 CORS 头**，以及 **只有 Host 能写磁盘**。

```
┌────────────────────────── 浏览器半边（client.js）───────────────────────────┐
│  侧边栏入口 → 技能市场整页                                                  │
│  搜索 · 分类 · 分页 · 详情弹层 · 安装 / 卸载                                │
└───────────▲───────────────────────────────────────────────▲────────────────┘
            │ ① DSH Connection RPC  /digitstaff              │ ② HTTP 兜底
            │    首选：同源、无 CORS 预检                     │    /digitstaff-market/api/*
┌───────────┴───────────────────────────────────────────────┴────────────────┐
│                      Host 半边（index.js，运行在 DSH 进程）                 │
│  目录缓存（10 分钟）→ $DSH_HOME/digitstaff-market/cache.json                 │
│  安装：下载 → sha256 → 解压 → 规范化 → 原子 rename                           │
│  安装注册表 → installed.json     验签 → /skills/identity/verify              │
└──────────────────────────────────┬─────────────────────────────────────────┘
                                   │ HTTPS
                         https://digitstaff.cn/api/v1
```

**安装流水线（两段式：先确认，再落盘）**

1. `POST /skills/{id}/download` → 真实下载地址、`gsn`、`download_sha256`、`content_hash`
2. 下载 zip（只允许 https + 主机白名单，重定向逐跳校验；下载前后各卡一次体积上限）
3. 完整性：有登记值就必须一致；没有登记值时按 `fingerprintPolicy` 决定拒装或记未校验
4. **验签前置**：`verified !== true` 且策略为 `require` 时直接拒装，不写任何文件
5. 第一段（`dryRun`）返回来源、版本、SHA-256、验签状态、目标路径与一次性 `confirmToken`（5 分钟有效）
6. 用户在确认框里点确认后，凭 `confirmToken` 继续（令牌一次性、用完即废）
7. 解压并防护：最多 400 条目 / 单文件 20 MB / 总量 80 MB / 拒绝 `..` 与绝对路径
8. 定位 `SKILL.md`、剥掉前缀目录、规范化 `name`（kebab-case）与 `description`
9. 先写 `skills/.staging-xxxx`，再 `rename` 到正式目录（不留半成品）
10. 记账进 `installed.json`

**重名不会覆盖别人的技能**：`pickFreeName` 会加 `-2`、`-3` 后缀，并同步改写 `SKILL.md` 里的 `name:`。

## 文件与数据

| 路径 | 内容 |
|---|---|
| `$DSH_HOME/digitstaff-market/cache.json` | 目录快照 |
| `$DSH_HOME/digitstaff-market/installed.json` | 安装注册表（技能 id、版本、sha256、签名状态、落点） |
| `$DSH_HOME/digitstaff-market/rpc.log` | 每次 RPC 调用一行，用于排查「页面空白」 |
| `$DSH_HOME/skills/<name>/` | 已安装的技能包 |

仓库结构：

```
index.js            Host 半边：API 代理、缓存、安装、验签、HTTP + RPC 接口
client.js           浏览器半边：侧边栏入口与市场整页（无需构建）
lib/zip.js          最小 zip 读取器（store + deflate），带路径与体积防护
lib/skillmd.js      SKILL.md 定位与规范化
cordis.patch.yml    插入 profile 的 Loader 行
locale/*.json       插件列表里的标题与描述
test/*.mjs          离线自测、CORS 自测、端到端安装自测
icon.svg            插件图标
```

## HTTP 接口

挂在 `/digitstaff-market/api`。读接口不要求额外请求头；**写接口必须带 `x-dsh-skill-market: 1`**（跨站表单设不了自定义头，这正是这道闸门要挡的东西）。来源白名单只放行 `null` 与本机回环地址。

| 方法 | 路径 | 作用 |
|---|---|---|
| `GET` | `/list`（`?refresh=1` 强制刷新） | 目录快照，10 分钟 TTL |
| `GET` | `/installed` | 安装注册表 + 目录是否还在 |
| `POST` | `/install` `{id, version?}` | 下载、校验、解压、安装 |
| `POST` | `/uninstall` `{name}` | 删除技能目录（幂等） |
| `GET` | `/status` | apiBase、缓存条数、最近错误、正在安装项 |

同一组 handler 也通过 DSH 的 Connection RPC 通道 `/digitstaff` 暴露，浏览器半边优先走它——同源，不涉及跨域。

## 完整性与签名：说清楚边界

- **完整性**：下载到的 zip 的 SHA-256 与市场返回的 `download_sha256` 比对；没有登记值时按 `fingerprintPolicy` 处理——默认 `warn`（照装但记为 `unverified` 并在安装告警里写明），服务端补齐指纹后改成 `require`（无指纹即拒装）。界面与确认框如实标注，不假装校验过。
- **签名**：走服务端 `GET /skills/identity/verify?gsn=`，**先验签再解压**；`signaturePolicy=require`（默认）下 `verified !== true` 直接拒装。下载响应里也带了 `identity_signature` / `signer_pub_key`（Ed25519），本地验签是可选的下一步。
- **落盘后果**：技能正文会成为模型指令，包内脚本会原样写盘。安装前的确认框会显示来源、版本、SHA-256、验签状态与目标路径，先看再点确认。

## 排错

| 现象 | 原因 / 处理 |
|---|---|
| 顶部灰条「连不上市场接口」，只剩 10 条示例 | Host 半边没应答。先访问 `GET /digitstaff-market/api/status`，再重启 DSH |
| 页面报 `Failed to fetch` | 页面来源与 Host 来源跨域；默认已不注册回环 HTTP 路由（走 Connection RPC）。若确实打开了 `exposeHttpRoute`，还要保证页面来源是本机回环（`localhost` / `127.0.0.1`），`null` 来源会被拒 |
| 装上了但 `/` 菜单没有 | DSH 的 skill 菜单有缓存，**新开会话** |
| 「技能包里没有 SKILL.md」 | 上游包结构不合规，属于市场内容问题 |
| 「zip 校验失败」 | `download_sha256` 不符，可能下载被截断或被替换 |
| 详情显示「未校验 / 未提供指纹」 | 市场未提供 `download_sha256`：指纹策略为 `warn` 时照装，要一刀切就改成 `require` |
| 安装报「身份验签未通过」 | `signaturePolicy=require`（默认）且 `verified !== true`；要么修包/重新发布，要么临时改成 `warn` |
| git 报 `Failed to connect to 127.0.0.1 port 7897` | 代理换端口后残留的 `http.proxy`：`git config --unset http.proxy` |

## 开发与测试

```powershell
node test/selftest.mjs                 # 离线：路径防护、slug 规范化、真包解压
node test/selftest.mjs "D:\probe\sk"   # 追加一个 zip 目录
node test/cors.mjs                     # 回环路由默认关闭、预检、来源白名单、写接口守护头
node test/guard.mjs                    # 策略门禁：指纹/验签/下载白名单/两段式确认令牌（离线，fetch 桩）
node test/e2e-install.mjs              # 真联网、真落盘的端到端（临时 DSH_HOME）
node test/e2e-install.mjs <skillId>    # 指定技能
```

`e2e-install.mjs` 会打印目录条数、安装落点、指纹状态、验签结果、告警与卸载结果，全程不碰你真实的 `~/.dsh`。

## 相关链接

| | |
|---|---|
| 官网 | <https://digitstaff.cn> |
| 技能市场 | <https://digitstaff.cn/skill-overview> |
| 邮箱 | <zjd@digitstaff.ai> |
| 电话 | 400-680-5775 |
| 地址 | 广州市天河区 |

## 许可与商标

代码以 **MIT** 许可发布（见 [LICENSE](./LICENSE)）—— © digitstaff。**「数字员工」名称、Logo 与黑白标志为 digitstaff 的商标**，不在 MIT 许可范围内；不得用它们暗示背书或经营同类市场。授权与商标事宜请联系 <zjd@digitstaff.ai>。
