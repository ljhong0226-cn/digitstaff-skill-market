/**
 * 数字员工技能市场 —— Host 半边（真正干活的那一半）
 *
 * 职责：
 *   1. 代理 digitstaff 市场 API（Host 侧 fetch，不受浏览器 CORS 限制）
 *   2. 缓存全量技能目录到 $DSH_HOME/digitstaff-market/cache.json（默认 10 分钟）
 *   3. 安装：POST /skills/{id}/download 拿链接 → 下 zip → 校验 → 解压
 *            → 规范化 SKILL.md → 原子写入 $DSH_HOME/skills/<name>/
 *            → DSH 的文件系统 skill provider 会自动发现（Chokidar 监视，无需重启）
 *   4. 提供同源 HTTP 接口给浏览器半边：/digitstaff-market/api/*
 *
 * 零依赖：只用 node:http（由 ctx.webServer 提供）、node:crypto、node:zlib、全局 fetch。
 */

import { createHash, randomBytes } from 'node:crypto'
import { promises as fsp } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

import { unzip } from './lib/zip.js'
import {
  locateSkillMd,
  normalizeSkillMd,
  rebaseToBundleRoot,
  slugify,
} from './lib/skillmd.js'

export const inject = ['webServer']

const ROUTE_PREFIX = '/digitstaff-market/api'
const RPC_CHANNEL = '/digitstaff'
const GUARD_HEADER = 'x-dsh-skill-market'

const DEFAULTS = {
  apiBase: 'https://digitstaff.cn/api/v1',
  dataSource: 'api',
  cacheTtlMs: 10 * 60 * 1000,
  requestTimeoutMs: 20_000,
  downloadTimeoutMs: 60_000,
  maxZipBytes: 50 * 1024 * 1024,
  // 每页条数；目录靠分页拉全，不再用一次 1000 条把后端的 page_size 打满
  maxListPageSize: 200,
  // 目录分页上限（防御服务端异常导致无限翻页）：200 × 50 = 10000 条
  maxCatalogPages: 50,
  // 默认不注册回环 HTTP 路由：浏览器侧改走 DSH 的 Connection RPC（同一条链路、无跨域面）
  exposeHttpRoute: false,
  // 下载地址主机白名单（含子域）。服务端返回的 download_url 及其重定向目标只能落在这些主机上
  // 备注：digitstaff.cn 的下载链接会 307 跳到 clawhub.ai（上游源），所以这里必须带上它
  allowedDownloadHosts: ['digitstaff.cn', 'wry-manatee-359.convex.site', 'clawhub.ai'],
  // 下载链接最多跟随几次重定向（每一跳都重新过主机白名单）
  maxDownloadRedirects: 3,
  // 指纹策略：require = 没有登记值或对不上就拒装；warn = 没有登记值照装但记未校验
  // （当前服务端 download_sha256 覆盖率 0，先 warn；服务端补齐后改 require）
  fingerprintPolicy: 'warn',
  // 验签策略：require = verified 不为 true 就拒装；warn = 只记录状态
  signaturePolicy: 'require',
}

function dshHomeDir() {
  return process.env.DSH_HOME || path.join(homedir(), '.dsh')
}

function skillsRootDir() {
  return path.join(dshHomeDir(), 'skills')
}

function dataDir() {
  return path.join(dshHomeDir(), 'digitstaff-market')
}

/** 去掉线上版本号里 release:/release：这类前缀，只留可读版本。 */
function cleanVersion(raw) {
  if (typeof raw !== 'string') return ''
  return raw
    .replace(/^\s*(?:release|stable|beta)\s*[:：]\s*/i, '')
    .replace(/^v(?=\d)/i, '')
    .trim()
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** 把线上列表项裁成插件真正用得到的字段。 */
function toMarketItem(raw) {
  const id = String(raw?.id ?? '')
  const name = String(raw?.name ?? '')
  const cName = String(raw?.c_name ?? '')
  return {
    id,
    name,
    cName,
    slug: String(raw?.slug ?? ''),
    description: String(raw?.description ?? ''),
    iconUrl: raw?.icon_url ?? null,
    category: String(raw?.category ?? ''),
    fields: typeof raw?.fields === 'string' ? raw.fields.split(';').filter(Boolean) : [],
    versionRaw: String(raw?.current_version ?? ''),
    version: cleanVersion(String(raw?.current_version ?? '')),
    fileSize: typeof raw?.file_size === 'number' ? raw.file_size : null,
    downloads: Number(raw?.download_count ?? 0),
    likes: Number(raw?.like_count ?? 0),
    favorites: Number(raw?.favorite_count ?? 0),
    isHot: Boolean(raw?.is_hot),
    hierarchy: String(raw?.hierarchy_level ?? ''),
    scope: String(raw?.scope ?? ''),
    security: String(raw?.security_level ?? ''),
    maintenance: String(raw?.maintenance_status ?? ''),
    author: String(raw?.author ?? ''),
    platform: String(raw?.platform_source ?? ''),
    developerName: raw?.developer_name ?? null,
    developerCertified: Boolean(raw?.developer_certified),
  }
}

export function apply(ctx, config = {}) {
  const settings = { ...DEFAULTS, ...config }

  const state = {
    fetchedAt: 0,
    items: [],
    error: null,
    inflight: null,
    installing: new Set(),
    lastError: null,
  }

  /** 安装注册表：name -> 记录 */
  let registry = {}
  let registryLoaded = false

  /* ───────────────────────── 网络 ───────────────────────── */

  async function fetchWithRetry(url, init = {}, attempt = 0) {
    const response = await fetch(url, {
      // 一律不跟随重定向：接口与下载都必须打在已校验过的主机上
      redirect: 'error',
      ...init,
      headers: {
        accept: 'application/json, */*',
        'user-agent': 'DigitStaff-DSH-SkillMarket/0.2',
        // 客户端自报身份：服务端用它做分级限速（这个值会随开源公开，不是鉴权凭据）
        'x-ds-client': 'dsh-skill-market/0.2.0',
        ...(init.headers ?? {}),
      },
      signal: init.signal ?? AbortSignal.timeout(settings.requestTimeoutMs),
    })
    if (response.status === 429 && attempt === 0) {
      const retryAfter = Number(response.headers.get('retry-after') ?? 0)
      await sleep(Math.min(Math.max(retryAfter, 1), 10) * 1000)
      return fetchWithRetry(url, init, 1)
    }
    // 网关偶发 502/503/504：等一秒重试一次（观察下来多为瞬时超时）
    if ((response.status === 502 || response.status === 503 || response.status === 504) && attempt < 1) {
      await sleep(1500)
      return fetchWithRetry(url, init, attempt + 1)
    }
    return response
  }

  /** 主机是否落在下载白名单内（精确匹配或子域匹配）。 */
  function isAllowedDownloadHost(hostname) {
    const dlHost = String(hostname).toLowerCase()
    return (settings.allowedDownloadHosts ?? [])
      .map((host) => String(host).toLowerCase())
      .some((host) => host.length > 0 && (dlHost === host || dlHost.endsWith(`.${host}`)))
  }

  /**
   * 下载技能包：只走 https、只打白名单主机，重定向手动跟随并对每一跳重新校验主机。
   * 这样服务端即使被改成返回任意 URL（含内网地址），Host 也不会替它发起请求。
   */
  async function fetchDownload(url) {
    let current
    try {
      current = new URL(url)
    } catch {
      throw new Error(`下载地址不是合法 URL：${String(url)}`)
    }
    const maxRedirects = Math.max(Number(settings.maxDownloadRedirects) || 0, 0)
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      if (current.protocol !== 'https:' || !isAllowedDownloadHost(current.hostname)) {
        throw new Error(`下载地址不在白名单内：${current.hostname}`)
      }
      const response = await fetchWithRetry(current.href, {
        redirect: 'manual',
        signal: AbortSignal.timeout(settings.downloadTimeoutMs),
      })
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location')
        if (!location) throw new Error('下载地址返回了没有 Location 的重定向')
        if (hop === maxRedirects) throw new Error('下载地址重定向次数过多')
        current = new URL(location, current)
        continue
      }
      return response
    }
    throw new Error('下载地址重定向次数过多')
  }

  async function getJson(url) {
    const response = await fetchWithRetry(url)
    if (!response.ok) throw new Error(`市场接口 ${response.status}：${url}`)
    const json = await response.json()
    if (json?.error_code) throw new Error(`市场接口返回 ${json.error_code}：${json.message ?? ''}`)
    return json
  }

  async function postJson(url, body) {
    const response = await fetchWithRetry(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    })
    if (!response.ok) throw new Error(`市场接口 ${response.status}：${url}`)
    return response.json()
  }

  /* ───────────────────────── 目录快照 ───────────────────────── */

  /** 轻量追踪：每个 RPC 调用一行，写入 $DSH_HOME/digitstaff-market/rpc.log，便于排查链路。 */
  const LOG_FILE_LIMIT = 256 * 1024

  /** 落盘前脱敏：id / hash / token 形状一律抹掉，并截断长度。 */
  function redact(text) {
    return String(text)
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>')
      .replace(/[0-9a-f]{32,}/gi, '<hex>')
      .replace(/(token|key|secret|password)=?\s*[^\s&]+/gi, '$1=<redacted>')
      .slice(0, 300)
  }

  async function trace(line) {
    try {
      const file = path.join(dataDir(), 'rpc.log')
      const st = await fsp.stat(file).catch(() => null)
      if (st && st.size > LOG_FILE_LIMIT) await fsp.rename(file, `${file}.1`).catch(() => {})
      await fsp.mkdir(dataDir(), { recursive: true })
      await fsp.appendFile(file, `${new Date().toISOString()} ${redact(line)}\n`, 'utf8')
    } catch {
      /* 日志失败不影响业务 */
    }
  }

  function cacheFile() {
    return path.join(dataDir(), 'cache.json')
  }

  async function loadCacheFromDisk() {
    try {
      const text = await fsp.readFile(cacheFile(), 'utf8')
      const parsed = JSON.parse(text)
      if (Array.isArray(parsed?.items) && typeof parsed?.fetchedAt === 'number') {
        state.items = parsed.items
        state.fetchedAt = parsed.fetchedAt
      }
    } catch {
      /* 首次运行没有缓存，正常 */
    }
  }

  async function saveCacheToDisk() {
    try {
      await fsp.mkdir(dataDir(), { recursive: true })
      await fsp.writeFile(
        cacheFile(),
        JSON.stringify({ fetchedAt: state.fetchedAt, items: state.items }),
        'utf8',
      )
    } catch (error) {
      ctx.logger?.warn?.(`digitstaff-market: 写缓存失败 ${String(error)}`)
    }
  }

  async function refreshSnapshot() {
    if (state.inflight) return state.inflight
    state.inflight = (async () => {
      try {
        // 分页拉全量：每页最多 maxListPageSize 条，连续翻页直到某页不满一页或到上限
        const perPage = Math.min(Math.max(Number(settings.maxListPageSize) || 200, 1), 1000)
        const maxPages = Math.max(Number(settings.maxCatalogPages) || 50, 1)
        const collected = []
        for (let page = 1; page <= maxPages; page += 1) {
          const json = await getJson(
            `${settings.apiBase}/skills?page=${page}&page_size=${perPage}`,
          )
          const list = Array.isArray(json?.data) ? json.data : []
          collected.push(...list)
          if (list.length < perPage) break
          if (page < maxPages) await sleep(120)
        }
        if (collected.length === 0) throw new Error('市场返回空列表')
        state.items = collected.map(toMarketItem)
        state.fetchedAt = Date.now()
        state.error = null
        await saveCacheToDisk()
      } catch (error) {
        state.error = String(error?.message ?? error)
        state.lastError = { at: Date.now(), message: state.error }
        if (state.items.length === 0) throw error
      } finally {
        state.inflight = null
      }
      return snapshotPayload()
    })()
    return state.inflight
  }

  function snapshotPayload() {
    return {
      items: state.items,
      fetchedAt: state.fetchedAt,
      total: state.items.length,
      stale: state.fetchedAt === 0 ? true : Date.now() - state.fetchedAt > settings.cacheTtlMs,
      error: state.error,
      apiBase: settings.apiBase,
    }
  }

  async function getSnapshot({ refresh = false } = {}) {
    if (!registryLoaded) await loadRegistry()
    if (!refresh && state.items.length === 0) await loadCacheFromDisk()
    const fresh = state.fetchedAt > 0 && Date.now() - state.fetchedAt < settings.cacheTtlMs
    if (refresh || (!fresh && state.items.length === 0)) return refreshSnapshot()
    if (!fresh) refreshSnapshot().catch(() => {}) // 后台续期，不阻塞本次请求
    return snapshotPayload()
  }

  /* ───────────────────────── 安装注册表 ───────────────────────── */

  function registryFile() {
    return path.join(dataDir(), 'installed.json')
  }

  async function loadRegistry() {
    registryLoaded = true
    try {
      const text = await fsp.readFile(registryFile(), 'utf8')
      const parsed = JSON.parse(text)
      if (parsed && typeof parsed === 'object') registry = parsed
    } catch {
      registry = {}
    }
  }

  async function saveRegistry() {
    await fsp.mkdir(dataDir(), { recursive: true })
    await fsp.writeFile(registryFile(), JSON.stringify(registry, null, 2), 'utf8')
  }

  async function installedPayload() {
    if (!registryLoaded) await loadRegistry()
    const root = skillsRootDir()
    const entries = []
    for (const [name, record] of Object.entries(registry)) {
      let present = false
      try {
        await fsp.access(path.join(root, name, 'SKILL.md'))
        present = true
      } catch {
        present = false
      }
      entries.push({ name, ...record, present })
    }
    entries.sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
    return { entries, skillsRoot: root }
  }

  /* ───────────────────────── 安装 ───────────────────────── */

  async function pickFreeName(base) {
    const root = skillsRootDir()
    const root_ = slugify(base) || `skill-${randomBytes(3).toString('hex')}`
    let candidate = root_
    for (let i = 2; i < 50; i += 1) {
      const ownedByUs = registry[candidate] !== undefined
      let exists = true
      try {
        await fsp.access(path.join(root, candidate))
      } catch {
        exists = false
      }
      if (!exists || ownedByUs) return candidate
      candidate = `${root_}-${i}`
    }
    return `${root_}-${randomBytes(2).toString('hex')}`
  }

  function assertInside(base, target) {
    const rel = path.relative(base, target)
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new Error(`解压路径越界：${target}`)
    }
  }

  async function writeBundle(files, targetDir, normalizedContent) {
    await fsp.mkdir(targetDir, { recursive: true })
    for (const file of files) {
      if (file.path.toLowerCase() === 'skill.md') continue // 统一最后重写
      const target = path.join(targetDir, ...file.path.split('/'))
      assertInside(targetDir, target)
      await fsp.mkdir(path.dirname(target), { recursive: true })
      await fsp.writeFile(target, file.data)
    }
    const skillMdPath = path.join(targetDir, 'SKILL.md')
    await fsp.writeFile(skillMdPath, normalizedContent, 'utf8')
  }

  const pendingInstalls = new Map() // confirmToken -> 暂存的安装包（确认后一次性使用）
  const CONFIRM_TTL_MS = 5 * 60 * 1000

  async function installSkill({ id, version, dryRun = false, confirmToken }) {
    if (!confirmToken && !id) throw new Error('缺少技能 id')

    // 第二段：凭确认令牌继续（包体已在第一段暂存，不再重新下载、不再重新验签）
    let prepared = null
    if (confirmToken) {
      prepared = pendingInstalls.get(String(confirmToken)) ?? null
      pendingInstalls.delete(String(confirmToken)) // 一次性，用完即废
      if (!prepared || prepared.expires < Date.now()) throw new Error('安装确认已失效，请重新确认')
    }

    const snapshot = prepared ? null : await getSnapshot({})
    const item = prepared
      ? prepared.item
      : snapshot.items.find((entry) => entry.id.toLowerCase() === String(id).toLowerCase())
    if (!item) throw new Error('该技能不在本地缓存里，请先刷新列表再安装')

    const key = item.id
    if (state.installing.has(key)) throw new Error('该技能正在安装中')
    state.installing.add(key)

    try {
      let wanted
      let info
      let buffer
      let sha256
      let fingerprint
      let verified
      let verifyReason

      if (prepared) {
        ;({ wanted, info, buffer, sha256, fingerprint, verified, verifyReason } = prepared)
      } else {
        // ① 记录下载并拿到真实链接 + 指纹 + 签名信息
        wanted = version || item.versionRaw
        const query = wanted ? `?version=${encodeURIComponent(wanted)}` : ''
        const downloadJson = await postJson(
          `${settings.apiBase}/skills/${encodeURIComponent(item.id)}/download${query}`,
          {},
        )
        if (downloadJson?.error_code === 'VERSION_NOT_FOUND') throw new Error('指定的版本不存在')
        info = downloadJson?.data
        if (!info?.download_url) throw new Error('市场没有返回下载地址')

        // ② 下载 zip（限制体积）
        // 地址校验在 fetchDownload 里：https + 主机白名单 + 逐跳校验重定向
        const response = await fetchDownload(info.download_url)
        if (!response.ok) throw new Error(`下载失败 HTTP ${response.status}`)
        const declared = Number(response.headers.get('content-length') ?? 0)
        if (declared > settings.maxZipBytes) throw new Error('技能包超过体积上限')
        buffer = Buffer.from(await response.arrayBuffer())
        if (buffer.length === 0) throw new Error('下载到的技能包为空')
        if (buffer.length > settings.maxZipBytes) throw new Error('技能包超过体积上限')

        // ③ 完整性：有登记值就必须一致；没有登记值时按策略决定拒装还是记录未校验
        sha256 = createHash('sha256').update(buffer).digest('hex')
        const declaredHash = /^[0-9a-fA-F]{64}$/.test(String(info.download_sha256 ?? ''))
          ? String(info.download_sha256).toLowerCase()
          : ''
        fingerprint = 'unverified'
        if (declaredHash) {
          if (sha256 !== declaredHash) throw new Error('zip 校验失败：SHA-256 与市场登记值不一致')
          fingerprint = 'verified'
        } else if (settings.fingerprintPolicy === 'require') {
          throw new Error('市场未提供该版本的 SHA-256 指纹，已拒绝安装')
        }

        // ③.5 身份验签：先验签、再解压落盘（策略 require 时未通过直接拒装）
        verified = null
        verifyReason = null
        if (info.gsn) {
          try {
            const verifyJson = await getJson(
              `${settings.apiBase}/skills/identity/verify?gsn=${encodeURIComponent(info.gsn)}`,
            )
            verified = verifyJson?.data?.verified ?? null
            verifyReason = verifyJson?.data?.reason ?? null
          } catch (error) {
            verifyReason = `验签请求失败：${String(error?.message ?? error)}`
          }
        } else if (settings.signaturePolicy === 'require') {
          verifyReason = '市场未提供 gsn'
        }
        if (settings.signaturePolicy === 'require' && verified !== true) {
          throw new Error(`身份验签未通过（${verifyReason ?? 'verified 不为 true'}），已拒绝安装`)
        }
      }

      // 第一段（dryRun）：只回显将要装什么、从哪来、校验状态如何，不落盘
      if (dryRun) {
        const token = randomBytes(16).toString('hex')
        for (const [existing, pending] of pendingInstalls) {
          if (pending.key === key) pendingInstalls.delete(existing)
        }
        pendingInstalls.set(token, {
          key,
          item,
          info,
          buffer,
          sha256,
          fingerprint,
          verified,
          verifyReason,
          wanted,
          expires: Date.now() + CONFIRM_TTL_MS,
        })
        return {
          dryRun: true,
          confirmToken: token,
          name: item.name,
          cName: item.cName,
          slug: item.slug,
          version: cleanVersion(info.version ?? wanted),
          source: new URL(settings.apiBase).hostname,
          target: path.join(skillsRootDir(), item.slug || item.name),
          size: buffer.length,
          sha256,
          fingerprint,
          verified,
          verifyReason,
          warnings:
            fingerprint === 'verified'
              ? []
              : ['市场未提供该版本的 SHA-256 指纹，本次安装未经完整性校验'],
        }
      }

      // ④ 解压 + 规范化
      const files = unzip(buffer, {
        maxEntries: 400,
        maxFileBytes: 20 * 1024 * 1024,
        maxTotalBytes: 80 * 1024 * 1024,
      })
      const skillMdFile = locateSkillMd(files)
      if (!skillMdFile) throw new Error('技能包里没有 SKILL.md，无法安装')
      const bundleFiles = rebaseToBundleRoot(files, skillMdFile)
      const warnings = []
      if (fingerprint !== 'verified') {
        warnings.push('市场未提供该版本的 SHA-256 指纹，本次安装未经完整性校验')
      }
      const normalized = normalizeSkillMd(skillMdFile.data.toString('utf8'), {
        fallbackName: item.slug || item.name,
        fallbackDescription: item.description,
        warnings,
      })
      if (!normalized.name) throw new Error('无法为该技能确定合法名称')

      // ⑤ 落盘（先写临时目录，再改名，失败不留半成品）
      const root = skillsRootDir()
      await fsp.mkdir(root, { recursive: true })
      const finalName = await pickFreeName(normalized.name)
      if (finalName !== normalized.name) {
        warnings.push(`目录名 "${normalized.name}" 已被占用，改用 "${finalName}"`)
        normalized.content = normalized.content.replace(
          /^name:\s*.*$/m,
          `name: ${JSON.stringify(finalName)}`,
        )
      }
      const staging = path.join(root, `.staging-${randomBytes(4).toString('hex')}`)
      const finalDir = path.join(root, finalName)
      await writeBundle(bundleFiles, staging, normalized.content)
      try {
        await fsp.access(finalDir)
        await fsp.rm(finalDir, { recursive: true, force: true }) // 只可能命中我们自己记录的旧目录
      } catch {
        /* 目录不存在，正常 */
      }
      await fsp.rename(staging, finalDir)

      // ⑥ 记账（验签已在 ③.5 完成并作为门禁）
      if (!registryLoaded) await loadRegistry()
      registry[finalName] = {
        skillId: item.id,
        displayName: item.cName || item.name,
        slug: item.slug,
        version: info.version ?? wanted,
        versionClean: cleanVersion(info.version ?? wanted),
        gsn: info.gsn ?? null,
        sha256,
        contentHash: info.content_hash ?? null,
        fingerprint,
        verified,
        verifyReason,
        path: finalDir,
        size: buffer.length,
        at: Date.now(),
      }
      await saveRegistry()

      const head = normalized.content.slice(0, 1500)
      return {
        name: finalName,
        path: finalDir,
        version: cleanVersion(info.version ?? wanted),
        fingerprint,
        verified,
        verifyReason,
        warnings,
        skillMdHead: head,
        skillsRoot: root,
      }
    } finally {
      state.installing.delete(key)
    }
  }

  async function uninstallSkill({ name }) {
    if (!name) throw new Error('缺少技能名')
    if (!registryLoaded) await loadRegistry()
    const record = registry[name]
    const dir = path.join(skillsRootDir(), name)
    assertInside(skillsRootDir(), dir)

    let exists = true
    try {
      await fsp.access(dir)
    } catch {
      exists = false
    }

    // 幂等：注册表里没有、目录也不在 → 直接当作"已经卸载"，不报错
    // （重复点击、或上一次请求其实已经成功但响应丢失，都会走到这里）
    if (!record && !exists) return { name, removed: null, already: true }

    await fsp.rm(dir, { recursive: true, force: true })
    if (record) {
      delete registry[name]
      await saveRegistry()
    }
    return { name, removed: dir, already: false }
  }

  /* ───────────────────────── HTTP 接口 ───────────────────────── */

  function send(res, status, payload, extraHeaders = {}) {
    if (res.writableEnded) return
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    })
    res.end(JSON.stringify(payload))
  }

  /**
   * 桌面版的页面可能是 file://（Origin: null），也可能跑在 localhost，
   * 而 Host 监听在 127.0.0.1 —— 对浏览器来说就是跨域：不回答预检（OPTIONS）
   * 并回 CORS 头，fetch 会直接抛 "Failed to fetch"。
   * 只放行本机回环来源（具体 origin）；`null` 来源（沙箱 iframe / file:// / data:）
   * 一律拒绝——那是可被任意网页伪造的来源，不能用于写接口。
   */
  const LOOPBACK_ORIGIN = /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/

  function corsHeadersFor(origin) {
    if (typeof origin !== 'string' || origin.length === 0) return {}
    if (!LOOPBACK_ORIGIN.test(origin)) return null
    return {
      'access-control-allow-origin': origin,
      'access-control-allow-methods': 'GET,POST,OPTIONS',
      'access-control-allow-headers': 'content-type, x-dsh-skill-market',
      'access-control-allow-private-network': 'true',
      'access-control-max-age': '600',
      vary: 'origin',
    }
  }

  async function readBody(req, limit = 1024 * 1024) {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > limit) throw new Error('请求体过大')
      chunks.push(chunk)
    }
    if (chunks.length === 0) return {}
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      return {}
    }
  }

  /**
   * 读接口（GET）不要求自定义头；写接口（POST）必须带 x-dsh-skill-market，
   * 用来挡掉"别的站点用表单直接 POST 过来"这类请求（跨站请求带不了自定义头，
   * 浏览器会先发预检，而我们只在放行来源时回答预检）。
   */
  function guard(req) {
    if (req.method === 'GET' || req.method === 'HEAD') return null
    if (req.headers['sec-fetch-site'] === 'cross-site') return 'cross-site'
    if (req.headers[GUARD_HEADER] !== '1') return 'missing-guard'
    return null
  }

  const handlers = {
    async list(payload, _req, query) {
      // RPC 通道把参数放在 payload，HTTP 通道放在 query，两种都认
      const refresh = payload?.refresh === true || query?.get?.('refresh') === '1'
      return getSnapshot({ refresh })
    },
    async installed() {
      return installedPayload()
    },
    async install(payload) {
      return installSkill(payload ?? {})
    },
    async uninstall(payload) {
      return uninstallSkill(payload ?? {})
    },
    async status() {
      const snapshot = await getSnapshot({})
      return {
        apiBase: settings.apiBase,
        dataSource: settings.dataSource,
        skillsRoot: skillsRootDir(),
        dataDir: dataDir(),
        cacheTtlMs: settings.cacheTtlMs,
        cached: snapshot.total,
        fetchedAt: snapshot.fetchedAt,
        lastError: state.lastError,
        installing: [...state.installing],
        platform: process.platform,
      }
    },
  }

  let registered = false
  const registerRoute = () => {
    if (!settings.exposeHttpRoute) return
    if (registered) return
    registered = true
    ctx.effect(() =>
      ctx.webServer.register({
        kind: 'prefix',
        path: ROUTE_PREFIX,
        handler: async (req, res) => {
          const origin = req.headers.origin
          const cors = corsHeadersFor(origin)
          if (cors === null) {
            send(res, 403, {
              ok: false,
              error: { code: 'bad-origin', message: `来源不被允许：${String(origin)}` },
            })
            return
          }
          // 预检：不读 body、不做鉴权，直接把允许的方法/头回给浏览器
          if (req.method === 'OPTIONS') {
            res.writeHead(204, { 'cache-control': 'no-store', ...cors })
            res.end()
            return
          }
          const rejection = guard(req)
          if (rejection) {
            send(
              res,
              400,
              { ok: false, error: { code: rejection, message: '请求被拒绝（写接口必须带插件请求头）' } },
              cors,
            )
            return
          }
          const url = new URL(req.url ?? '/', 'http://localhost')
          const endpoint = url.pathname.slice(ROUTE_PREFIX.length).replace(/^\/+/, '').split('/')[0]
          const handler = handlers[endpoint]
          if (!handler) {
            send(
              res,
              404,
              { ok: false, error: { code: 'unknown-endpoint', message: `未知接口：${endpoint}` } },
              cors,
            )
            return
          }
          try {
            const payload =
              req.method === 'POST' || req.method === 'PUT' ? await readBody(req) : {}
            const data = await handler(payload, req, url.searchParams)
            send(res, 200, { ok: true, data }, cors)
          } catch (error) {
            const message = String(error?.message ?? error)
            ctx.logger?.warn?.(`digitstaff-market: ${endpoint} 失败：${message}`)
            send(res, 200, { ok: false, error: { code: 'failed', message } }, cors)
          }
        },
      }),
    )
  }

  // 安装后预热一次目录（失败不抛，页面会显示离线提示）
  registerRoute()

  /**
   * 首选通道：DSH 自带的 Connection RPC。
   * 浏览器半边用 ctx.connection.rpc.call('/digitstaff', endpoint, payload) 调进来，
   * 和内置插件同一条链路（相对本页地址 → 不涉及跨域、没有 CORS 预检）。
   * 依赖拿不到时静默跳过，退回上面的 HTTP 路由。
   */
  if (typeof ctx.inject === 'function') {
    ctx.inject(['connection'], (connectionCtx) => {
      const dispose = connectionCtx.effect(
        () =>
          connectionCtx.connection.register(connectionCtx, RPC_CHANNEL, async (endpoint, payload) => {
            const handler = handlers[endpoint]
            if (!handler) {
              await trace(`rpc ${endpoint} → unknown endpoint`)
              return {
                ok: false,
                error: { code: 'unknown-endpoint', message: `未知接口：${endpoint}`, details: {} },
              }
            }
            try {
              const data = await handler(payload ?? {}, null, new URLSearchParams())
              const shape = data && typeof data === 'object'
                ? Object.keys(data).join(',') || '(empty object)'
                : String(data)
              await trace(`rpc ${endpoint} → ok, data keys: ${shape}`)
              // 注意：Connection RPC 的成功包是 { ok: true, value }，不是 { ok: true, data }
              return { ok: true, value: data }
            } catch (error) {
              const message = String(error?.message ?? error)
              await trace(`rpc ${endpoint} → failed`)
              connectionCtx.logger?.warn?.(`digitstaff-market: rpc ${endpoint} 失败：${message}`)
              return { ok: false, error: { code: 'failed', message, details: {} } }
            }
          }),
        'digitstaff-market: rpc channel',
      )
      return () => {
        if (typeof dispose === 'function') dispose()
      }
    })
  }

  loadRegistry()
    .then(() => getSnapshot({}))
    .catch((error) => {
      state.lastError = { at: Date.now(), message: String(error?.message ?? error) }
    })
}
