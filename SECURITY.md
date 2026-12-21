# 安全策略 / Security Policy

## 报告问题

发现漏洞请**不要**开公开 Issue，直接发邮件到 **zjd@digitstaff.ai**，标题带 `[SECURITY] digitstaff-skill-market`。

请尽量包含：

- 受影响版本（`package.json` 的 `version`）
- 复现步骤或 PoC（能最小化最好）
- 影响范围（是否可导致任意文件写入 / 远程代码执行 / 数据泄露）
- 你的联系方式（用于确认修复）

**72 小时内**首次回复；修复发布后在 Release 说明里致谢（除非你要求匿名）。

## 范围

在范围内：

- 插件 Host 半边（`index.js`、`lib/*.js`）的路径处理、下载校验、验签门禁
- 浏览器半边（`client.js`）与 Host 之间的 RPC / HTTP 通道
- 插件的安装包内容与 `package.json`

不在范围内：

- `digitstaff.cn` 后端与 `clawhub.ai` 上游服务本身的漏洞（请直接报告给对应方）
- DSH 宿主自身（请报告给 DeepSeek Harness）
- 社会工程、DoS、需要物理接触的攻击

## 已知的安全边界（设计如此，不是漏洞）

- 本插件把 `SKILL.md` 与包内脚本原样写入 `$DSH_HOME/skills/<name>/`，**技能正文会成为模型指令**。
  安装前的确认弹窗会显示来源、版本、SHA-256、验签状态与目标路径——请据此判断。
- `fingerprintPolicy` 默认 `warn`：服务端 `download_sha256` 覆盖率补齐前，安装可能记录为 `unverified`。
- `signaturePolicy` 默认 `require`：`verified !== true` 直接拒绝安装。
- Host 侧默认**不注册**回环 HTTP 路由（`exposeHttpRoute: false`），浏览器只走 DSH 的 Connection RPC。

## 支持版本

只对最新发布的 minor 版本提供安全修复。
