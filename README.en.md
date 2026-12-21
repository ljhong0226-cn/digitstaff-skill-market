<div align="center">

<img src="./icon.svg" width="76" height="76" alt="digitstaff skill market" />

# Skill Market for DSH

**数字员工 · 技能市场** — browse, install and manage DSH skills from [digitstaff.cn](https://digitstaff.cn/skill-overview) without leaving the chat window.

[English](./README.en.md) · [简体中文](./README.md)

<a href="https://digitstaff.cn"><img alt="Website" src="https://img.shields.io/badge/website-digitstaff.cn-0b0b0f?style=flat-square"></a>
<a href="https://digitstaff.cn/skill-overview"><img alt="Skill Market" src="https://img.shields.io/badge/skill%20market-692%20skills-0b0b0f?style=flat-square"></a>
<img alt="DSH" src="https://img.shields.io/badge/DSH-0.2.x-26262d?style=flat-square">
<img alt="Version" src="https://img.shields.io/badge/version-0.1.0-0b0b0f?style=flat-square">
<img alt="Zero deps" src="https://img.shields.io/badge/dependencies-0-26262d?style=flat-square">

</div>

---

## What it does

A DSH plugin that puts the **digitstaff skill catalog** one click away inside the harness:

- a **Skill Market** entry right below *Plugins* in the sidebar, opening a full-page catalog
- live search, category filters, pagination over **692 published skills**
- **one-click install** — the zip is downloaded, verified, unpacked and written to `$DSH_HOME/skills/<name>/`
- the DSH filesystem skill provider picks it up immediately (Chokidar watch), so `/skill-name` works without restarting
- uninstall, integrity fingerprint and signature status shown per skill

Data comes from the public market API at `https://digitstaff.cn/api/v1`. The catalog is proxied through the **Host** half of the plugin, which is what makes it work at all: the API sends no CORS headers, so a browser-only implementation could never read it.

## Features

| | |
|---|---|
| **Live catalog** | 692 skills, 10-minute cache, snapshot persisted to disk |
| **Instant search** | client-side filter over name / Chinese name / description / author / category |
| **Pagination** | 24 · 48 · 96 per page, numbered pager with ellipsis window |
| **Detail view** | version, permissions, downloads, author, scope, hierarchy, `SKILL.md` preview, deep link to the web page |
| **Install / uninstall** | atomic write (staging dir → rename), auto kebab-case rename on collision |
| **Normalization** | repairs the ~1/3 of upstream packages whose `SKILL.md` frontmatter is invalid, so they are not silently dropped by DSH |
| **Diagnostics** | `/status` endpoint, on-page failure JSON, `rpc.log` trace |
| **Light / dark** | black-and-white design with a theme toggle persisted in `localStorage` |
| **Bilingual UI** | Chinese and English dictionaries |
| **Zero dependencies** | no build step, no `node_modules`, just ESM + native `fetch` |

## Requirements

- **DSH 0.2.x** (built and tested against `0.2.1-rc.2`)
- Network access to `https://digitstaff.cn`
- Node.js 20+ *only* if you want to run the test scripts

## Installation

### Option A — DSH plugin manager (recommended)

Sidebar → **Plugins** → **Add plugin**, then paste one of:

```
https://github.com/ljhong0226-cn/digitstaff-skill-market
https://github.com/ljhong0226-cn/digitstaff-skill-market#main
```

Then **reload the page** (`Ctrl+R`). The client half is loaded as a module graph at page load; the Host half takes effect immediately through HMR.

### Option B — declare it in the profile

Edit the profile manifest (`<DSH_HOME>/profiles/desktop/package.json`):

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

Restart DSH. Equivalent one-liner:

```powershell
pnpm add "github:ljhong0226-cn/digitstaff-skill-market#main"
```

> Pin a release in production: `#v0.1.0` instead of `#main`. Git installs carry **no tarball integrity hash** (unlike npm), so a tag is what keeps a deployment reproducible.

### Option C — local development (`link:`)

Clone first, then point the profile at the working copy:

```powershell
git clone https://github.com/ljhong0226-cn/digitstaff-skill-market
cd "$env:USERPROFILE\.dsh\profiles\desktop"
pnpm add "link:D:/path/to/digitstaff-skill-market"
```

Add the package name to `dsh.profile.bundles` as in Option B, restart DSH. Edits to `client.js` need a page reload; edits to `index.js` reload through HMR.

### After installing

The catalog appears at **Sidebar → Skill Market**. Installing a skill writes to:

```
$DSH_HOME/skills/<kebab-case-name>/SKILL.md
```

`DSH_HOME` defaults to `%USERPROFILE%\.dsh`.

## Usage

1. Sidebar → **Skill Market**
2. Search (`财务`, `translate`, `pricing`…), or pick a category
3. Click a card for details, then **Install**
4. Back in a chat, type `/` — or `/skill-name` directly

> The `/` menu is cached by DSH. If a freshly installed skill does not show up, **open a new session**.

## Configuration

`cordis.patch.yml` in this package inserts one row; its `config` object is the second argument of `apply(ctx, config)`:

```yaml
- insert:
    - id: digitstaff-skill-market
      name: '@digitstaff/dsh-skill-market'
      config:
        apiBase: 'https://digitstaff.cn/api/v1'
        cacheTtlMs: 600000
        dataSource: 'api'
```

| Key | Default | Meaning |
|---|---|---|
| `apiBase` | `https://digitstaff.cn/api/v1` | Market API root; point at a staging host if needed |
| `dataSource` | `api` | Reported by `/status`, no behavior branch |
| `cacheTtlMs` | `600000` | Catalog cache lifetime; expired cache is refreshed in the background |
| `requestTimeoutMs` | `20000` | Timeout for catalog / metadata requests |
| `downloadTimeoutMs` | `60000` | Timeout for the skill zip download |
| `maxZipBytes` | `52428800` | Hard cap on the downloaded zip (50 MB) |
| `maxListPageSize` | `200` | Page size; the catalog is pulled page by page (`maxCatalogPages`, default 50) |
| `exposeHttpRoute` | `false` | Register the loopback HTTP route `/digitstaff-market/api/*`; off by default, the page uses Connection RPC only |
| `allowedDownloadHosts` | `digitstaff.cn`, `wry-manatee-359.convex.site`, `clawhub.ai` | Host allowlist for download URLs (subdomains included); re-checked on every redirect hop |
| `maxDownloadRedirects` | `3` | Maximum redirect hops followed for a download URL |
| `fingerprintPolicy` | `warn` | `require` = reject when the registered SHA-256 is missing or mismatched; `warn` = install but record `unverified` |
| `signaturePolicy` | `require` | `require` = reject when `verified !== true`; `warn` = record only |

## Architecture

The plugin is split into a Host half and a client half because of two hard constraints: **the market API sends no CORS headers**, and **only the Host can write to disk**.

```
┌────────────────────────── Browser half (client.js) ─────────────────────────┐
│  Sidebar entry → Skill Market page                                           │
│  search · category chips · pagination · detail modal · install / uninstall    │
└───────────▲───────────────────────────────────────────────▲─────────────────┘
            │ ① DSH Connection RPC  /digitstaff              │ ② HTTP fallback
            │    preferred — same origin, no preflight        │    /digitstaff-market/api/*
┌───────────┴───────────────────────────────────────────────┴─────────────────┐
│                        Host half (index.js, DSH process)                     │
│  catalog cache (10 min) → $DSH_HOME/digitstaff-market/cache.json             │
│  install: download → sha256 → unzip → normalize → atomic rename              │
│  install registry → installed.json    signature → /skills/identity/verify     │
└──────────────────────────────────┬──────────────────────────────────────────┘
                                   │ HTTPS
                         https://digitstaff.cn/api/v1
```

**Install pipeline (two phase: confirm first, then write)**

1. `POST /skills/{id}/download` → real download URL, `gsn`, `download_sha256`, `content_hash`
2. download the zip (https + host allowlist only, redirects re-checked hop by hop; size capped before and after)
3. integrity: a registered hash must match; a missing hash is governed by `fingerprintPolicy`
4. **signature first**: `signaturePolicy=require` rejects any install where `verified !== true`, before anything is written
5. phase one (`dryRun`) returns the source, version, SHA-256, signature state, target path and a one-time `confirmToken` (5 min TTL)
6. after the user confirms in the dialog, phase two continues with `confirmToken` (single use)
7. unzip with guards — 400 entries / 20 MB per file / 80 MB total / no `..`, no absolute paths
8. locate `SKILL.md`, rebase to the bundle root, normalize `name` (kebab-case) and `description`
9. write into `skills/.staging-xxxx`, then `rename` into place (no half-installed trees)
10. record the install in `installed.json`

**Every install is idempotent in effect**: a directory-name collision appends `-2`, `-3`… and the `name:` field inside `SKILL.md` is rewritten to match.

## Files & data

| Path | Contents |
|---|---|
| `$DSH_HOME/digitstaff-market/cache.json` | catalog snapshot |
| `$DSH_HOME/digitstaff-market/installed.json` | install registry (skill id, version, sha256, signature state, path) |
| `$DSH_HOME/digitstaff-market/rpc.log` | one line per RPC call, useful when the UI shows nothing |
| `$DSH_HOME/skills/<name>/` | installed skill bundles |

Repository layout:

```
index.js            Host half: API proxy, cache, install, verification, HTTP + RPC surface
client.js           Browser half: sidebar entry and the market page (no build step)
lib/zip.js          minimal zip reader (store + deflate) with path/size guards
lib/skillmd.js      SKILL.md discovery and normalization
cordis.patch.yml    loader row inserted into the profile
locale/*.json       panel title / description for the plugin list
test/*.mjs          offline self-test, CORS test, end-to-end install test
icon.svg            plugin icon
```

## HTTP API

Mounted at `/digitstaff-market/api`. Read endpoints need no extra header; **write endpoints require `x-dsh-skill-market: 1`** (a cross-site form cannot set a custom header, which is what that guard blocks). Origins are restricted to `null` and loopback addresses.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/list` (`?refresh=1`) | catalog snapshot, 10-minute TTL |
| `GET` | `/installed` | install registry + whether each directory still exists |
| `POST` | `/install` `{id, version?}` | download, verify, unpack, install |
| `POST` | `/uninstall` `{name}` | remove the skill directory (idempotent) |
| `GET` | `/status` | apiBase, cache size, last error, in-flight installs |

The same handlers are also exposed over DSH's Connection RPC channel `/digitstaff`, which the client half prefers because it never leaves the page origin.

## Verification and trust

Be precise about what this plugin does and does not prove:

- **Integrity** — the SHA-256 of the downloaded zip is compared with `download_sha256`; when the market publishes no hash `fingerprintPolicy` decides. It defaults to `warn` (install, but record `unverified` and add an install warning); switch it to `require` once the market backfills hashes so a missing hash rejects the install. The UI and the confirmation dialog say so instead of pretending otherwise.
- **Signature** — checked server-side via `GET /skills/identity/verify?gsn=` and enforced **before** unzipping: `signaturePolicy=require` (default) rejects any install where `verified !== true`. The download response also carries `identity_signature` / `signer_pub_key` (Ed25519); local verification is a possible next step.
- **What lands on disk** — the skill body becomes model instructions, and any scripts inside the zip are written unchanged. The confirmation dialog shows source, version, SHA-256, signature state and target path before anything is written.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Grey banner “can't reach the market API”, 10 sample rows shown | The Host half is not answering. Check `GET /digitstaff-market/api/status`, then restart DSH |
| `Failed to fetch` in the page | Page origin and Host origin differ; the loopback HTTP route is off by default (the page uses Connection RPC). If you did enable `exposeHttpRoute`, the page origin must be loopback (`localhost` / `127.0.0.1`); `null` origins are rejected |
| Installed, but `/` menu does not list it | DSH caches the skill menu — open a new session |
| “技能包里没有 SKILL.md” | The upstream package is malformed; that is a catalog-side problem |
| “zip 校验失败” | `download_sha256` mismatched — truncated or substituted download |
| Details show “未校验 / 未提供指纹” | The market published no `download_sha256`: installs pass under `warn`, set `fingerprintPolicy: 'require'` to reject them |
| Install fails with “身份验签未通过” | `signaturePolicy=require` (default) and `verified !== true`; fix or republish the skill, or set the policy to `warn` temporarily |
| `Failed to connect to 127.0.0.1 port 7897` (git) | A stale `http.proxy` config after your proxy changed ports: `git config --unset http.proxy` |

## Development

```powershell
node test/selftest.mjs                 # offline: path guards, slugify, real zip unpack
node test/selftest.mjs "D:\probe\sk"   # add a directory of zips
node test/cors.mjs                     # loopback route off by default, preflight, origin allowlist, write guard
node test/guard.mjs                    # policy gates: fingerprint / signature / download allowlist / one-time confirm token (offline, fetch stub)
node test/e2e-install.mjs              # live download into a temp DSH_HOME (needs network)
node test/e2e-install.mjs <skillId>    # target a specific skill
```

`e2e-install.mjs` prints the catalog size, install path, fingerprint state, signature result, warnings and the uninstall result, and never touches your real `~/.dsh`.

## Links

| | |
|---|---|
| Website | <https://digitstaff.cn> |
| Skill market | <https://digitstaff.cn/skill-overview> |
| Email | <zjd@digitstaff.ai> |
| Phone | 400-680-5775 |
| Address | Tianhe District, Guangzhou, China |

## License and trademark

The code is released under the **MIT** license (see [LICENSE](./LICENSE)) — © digitstaff. The **数字员工** name, the logo and the black-and-white mark are trademarks of digitstaff and are **not** covered by the MIT license; do not use them to imply endorsement or to run a competing market. Licensing and trademark questions: <zjd@digitstaff.ai>.
