# 数字员工技能市场 · DSH 插件（P1：真实数据 + 真实安装）

在 DSH 侧边栏「插件」**正下方**加一个「技能市场」，点进去是一整页市场界面：
搜索、分类筛选、692 条真实技能卡片、详情、**一键安装到本机**、卸载、指纹/验签状态。

- 数据来自 `https://digitstaff.cn/api/v1`（Host 侧代理，绕过浏览器 CORS）
- 安装 = 下载 zip → 校验 → 解压 → 规范化 `SKILL.md` → 写入 `$DSH_HOME/skills/<name>/`
- DSH 的文件系统 skill provider 会自动发现（Chokidar 监视），**无需重启**；之后输入 `/技能名` 就能用

---

## 一、结构

| 文件 | 作用 |
|---|---|
| `package.json` | manifest：`dsh.bundle.patch` + `dsh.client` + `./client`、`./locale/*.json`、`./icon` 导出 |
| `cordis.patch.yml` | 插入插件行，`config` 里可改 `apiBase` / `cacheTtlMs` / `dataSource` |
| `index.js` | **Host**：市场 API 代理、目录缓存、下载安装落盘、验签、4 个同源接口 |
| `lib/zip.js` | 纯 Node 最小 zip 解析（store/deflate），带路径穿越/体积防护 |
| `lib/skillmd.js` | `SKILL.md` 定位与规范化（name→kebab、description 兜底） |
| `client.js` | **Client**：侧边栏入口 + 市场整页（纯 JS，零构建） |
| `test/selftest.mjs` | 离线自测：路径防护、规范化、真包解压（无需 DSH） |
| `test/e2e-install.mjs` | 端到端自测：真拉目录 → 真下载 → 真落盘到临时目录（不碰你的 `~/.dsh`） |
| `locale/*.json`、`icon.svg` | 面板标题/描述、占位图标 |

## 二、Host 提供的接口（浏览器半边调它）

前缀 `/digitstaff-market/api`，全部要求请求头 `x-dsh-skill-market: 1`（挡掉跨站请求）。

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | `/list`（`?refresh=1` 强制） | 市场目录，10 分钟缓存，落盘 `cache.json` |
| POST | `/install` `{id, version?}` | 下载 → 校验 → 解压 → 写 `$DSH_HOME/skills/<name>/` |
| POST | `/uninstall` `{name}` | 删除已装目录并清注册表 |
| GET | `/installed` | 已装列表（注册表 + 目录是否还在） |
| GET | `/status` | 诊断：API 地址、缓存条数、最近错误、正在安装项 |

数据落在 `$DSH_HOME/digitstaff-market/`：`cache.json`（目录快照）、`installed.json`（安装注册表）。

## 三、安装插件

```
安装本地插件：D:\云超\dsh-plugins\digitstaff-skill-market
```

或者 GUI：侧边栏 → 插件 → 安装 → `link:D:\云超\dsh-plugins\digitstaff-skill-market`

**装完刷新页面**（新插件的浏览器半边要刷新才加载模块图；Host 半边走 HMR 立即生效）。

## 四、测试步骤

1. 左侧「插件」下面出现「技能市场」→ 点进去。
2. 顶部应显示 **`真实数据 · 共 692 条 · 更新于 hh:mm`**（若是灰色警告条写着"连不上市场接口"，见第六节排错）。
3. 卡片应带**真实图标**（来自市场 `icon_url`）；网格一次渲染 48 张，底部「加载更多」。
4. 搜索「财务」、点分类「开发与工程」→ 本地实时过滤。
5. 点任意卡片 → 详情显示版本 / 权限 / 下载量 / 作者 / 层级 / 作用域 / 来源。
6. 点「安装」→ 按钮变「安装中…」→ 完成后弹提示给出**本机路径**，卡片出现「已装」，右上计数 +1。
7. 打开 `%DSH_HOME%\skills\`（默认 `C:\Users\<你>\.dsh\skills\`）→ 应看到新目录与 `SKILL.md`。
8. **回到对话，输入 `/` → 菜单里应出现该技能；或直接输入 `/技能名`**。
   （提示：DSH 的 `/` 菜单有缓存，装完不刷新可以**新开一个会话**。）
9. 再点「已装」按钮 → 确认后卸载，目录消失、计数 -1。

## 五、自测脚本（不装 DSH 也能跑）

```powershell
cd D:\云超\dsh-plugins\digitstaff-skill-market
node test/selftest.mjs                        # 离线：路径防护 + 规范化 + 真包解压
node test/selftest.mjs "D:\云超\_probe\sk"    # 指定额外 zip 目录
node test/e2e-install.mjs                     # 端到端：真联网真落盘（临时目录，跑完自动删）
node test/e2e-install.mjs <skillId>           # 指定技能
```

`e2e-install.mjs` 会打印：目录条数、安装落点、指纹状态、验签结果、告警、卸载结果。

## 六、排错

| 现象 | 原因 / 处理 |
|---|---|
| 顶部灰色警告条「连不上市场接口」 | 见下面 `Failed to fetch` 一行；客户端会退化到 10 条示例数据，不会白屏 |
| `Failed to fetch`（连不上 Host 接口） | **不是你公司的域名问题**，是插件自己的本地接口（`http://127.0.0.1:<DSH端口>/digitstaff-market/api/*`）没被浏览器取到。原因是页面地址与 Host 地址跨域（`file://`/`localhost` vs `127.0.0.1`），旧版没回答 CORS 预检。**重启 DSH** 让 Host 半边加载新代码；新版错误信息会逐条列出每个候选地址的失败原因 |
| 装上了但 `/` 菜单没有 | DSH 的 skill 菜单缓存，**新开会话**即可；模型侧下一步已经能看到 |
| 安装报「技能包里没有 SKILL.md」 | 该技能包结构不合规，属于市场内容问题，需要上架侧校验 |
| 安装报「zip 校验失败」 | 有 `download_sha256` 且与实际不符，可能是下载被截断/被替换 |
| 详情里「完整性：外部托管，跳过校验」 | 正常：该 zip 托管在第三方（`fingerprint_status=not_applicable_external_hosted`），无指纹可比；签名仍走服务端 Ed25519 验证 |

## 七、当前实现边界（按已确认的取舍）

- ✅ 列表 / 搜索 / 分类 / 详情：真实数据
- ✅ 安装 / 卸载：真实落盘，装完即被 DSH 发现
- ✅ 完整性：有 `download_sha256` 就比对；没有则跳过并在 UI 标注（**既定策略**）
- ✅ 签名：走服务端 `GET /skills/identity/verify?gsn=`（不求本地 canoncial 规范）
- ⛔ 详情里的 `SKILL.md` 正文：不单独接口拉取；**安装时从 zip 读出**并在详情里展示
- ⛔ 远程吊销/自动禁用：接口未提供，暂不做
- ⛔ 收藏 / 点赞 / 评论：需要登录态，本版不做

## 八、改配置

`cordis.patch.yml` 里的 `config` 就是 `apply(ctx, config)` 的第二个参数：

```yaml
- insert:
    - id: digitstaff-skill-market
      name: '@digitstaff/dsh-skill-market'
      config:
        apiBase: 'https://digitstaff.cn/api/v1'   # 换测试环境
        cacheTtlMs: 600000                        # 目录缓存 10 分钟
        dataSource: 'api'
```

改完保存（HMR 会让 Host 半边重载），或重启 DSH。
