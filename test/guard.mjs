/**
 * 策略门禁自测（不联网、不落真实目录）：走 HTTP 路由直接调 handlers，
 * 用全局 fetch 桩模拟市场接口，验证：
 *   - 无 SHA-256 时 fingerprintPolicy=require 拒装 / warn 放行
 *   - 验签 verified=false 时 signaturePolicy=require 拒装
 *   - 下载地址不在白名单被拒
 * 用法：node test/guard.mjs
 */

import { createHash } from 'node:crypto'
import { promises as fsp } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const home = path.join(tmpdir(), `dsm-guard-${Date.now()}`)
process.env.DSH_HOME = home
await fsp.mkdir(home, { recursive: true })

const ZIP_BYTES = Buffer.from('PK-not-a-real-zip') // 只需在解压步骤前被拦住或走到解压报错
const ZIP_SHA = createHash('sha256').update(ZIP_BYTES).digest('hex')

let verifyFlag = true
let shaField = ''
let downloadHost = 'https://mock.dl'

globalThis.fetch = async (input) => {
  const url = String(input)
  const json = (body) => new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
  if (url.startsWith('https://mock.api/api/v1/skills?')) {
    return json({
      data: [
        {
          id: 's1',
          name: 'demo',
          c_name: '演示',
          slug: 'demo',
          description: 'demo skill',
          current_version: '1.0.0',
        },
      ],
    })
  }
  if (url.includes('/skills/s1/download')) {
    return json({
      data: {
        download_url: `${downloadHost}/x.zip`,
        download_sha256: shaField,
        gsn: 'g1',
        version: '1.0.0',
      },
    })
  }
  if (url.includes('/skills/identity/verify')) {
    return json({ data: { verified: verifyFlag, reason: verifyFlag ? null : 'bad-sig' } })
  }
  if (url.startsWith('https://mock.dl/')) {
    return new Response(ZIP_BYTES, {
      status: 200,
      headers: { 'content-type': 'application/zip', 'content-length': String(ZIP_BYTES.length) },
    })
  }
  throw new Error(`unexpected fetch: ${url}`)
}

const { apply } = await import('../index.js')

let failed = 0
function check(label, ok, extra = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` — ${extra}` : ''}`)
  if (!ok) failed += 1
}

function makeCtx(routes) {
  return {
    effect: (fn) => fn(),
    logger: { warn: () => {} },
    webServer: { register: (route) => (routes.push(route), () => {}) },
  }
}

function caller(route) {
  return function call(endpoint, payload) {
    const chunks = [Buffer.from(JSON.stringify(payload ?? {}))]
    const req = {
      url: `/digitstaff-market/api/${endpoint}`,
      method: 'POST',
      headers: {
        host: '127.0.0.1:7414',
        origin: 'http://127.0.0.1:7414',
        'x-dsh-skill-market': '1',
      },
      async *[Symbol.asyncIterator]() {
        for (const chunk of chunks) yield chunk
      },
    }
    return new Promise((resolve) => {
      const res = {
        writableEnded: false,
        writeHead(status, hdrs) {
          this.status = status
          this.headers = hdrs
        },
        end(text) {
          resolve({ status: this.status, json: JSON.parse(String(text)) })
        },
      }
      route.handler(req, res)
    })
  }
}

async function withPlugin(overrides) {
  const routes = []
  apply(makeCtx(routes), {
    apiBase: 'https://mock.api/api/v1',
    exposeHttpRoute: true,
    allowedDownloadHosts: ['mock.dl'],
    maxListPageSize: 5,
    ...overrides,
  })
  const route = routes.find((r) => r.path === '/digitstaff-market/api')
  const call = caller(route)
  // 触发一次目录快照
  const list = await call('list', {})
  if (!list.json?.ok) throw new Error(`list 失败：${JSON.stringify(list.json)}`)
  return call
}

console.log('\n[1] fingerprintPolicy=require 且无 SHA-256 → 拒装')
{
  shaField = ''
  verifyFlag = true
  const call = await withPlugin({ fingerprintPolicy: 'require', signaturePolicy: 'require' })
  const res = await call('install', { id: 's1' })
  check('被拒', res.json.ok === false && /SHA-256/.test(res.json.error.message), res.json.error?.message)
  const left = await fsp.readdir(path.join(home, 'skills')).catch(() => [])
  check('未落盘任何文件', left.length === 0, JSON.stringify(left))
}

console.log('\n[2] signaturePolicy=require 且 verified=false → 拒装')
{
  shaField = ZIP_SHA
  verifyFlag = false
  const call = await withPlugin({ fingerprintPolicy: 'require', signaturePolicy: 'require' })
  const res = await call('install', { id: 's1' })
  check('被拒', res.json.ok === false && /验签未通过/.test(res.json.error.message), res.json.error?.message)
  const left = await fsp.readdir(path.join(home, 'skills')).catch(() => [])
  check('未落盘任何文件', left.length === 0, JSON.stringify(left))
}

console.log('\n[3] 下载地址不在白名单 → 拒装')
{
  shaField = ZIP_SHA
  verifyFlag = true
  downloadHost = 'https://evil.example.com'
  const call = await withPlugin({
    fingerprintPolicy: 'require',
    signaturePolicy: 'require',
    allowedDownloadHosts: ['mock.dl'],
  })
  const res = await call('install', { id: 's1' })
  check('被拒', res.json.ok === false && /白名单/.test(res.json.error.message), res.json.error?.message)
}

console.log('\n[4] fingerprintPolicy=warn 且无 SHA-256 → 不因指纹被拒（后续解压失败符合预期）')
{
  shaField = ''
  verifyFlag = true
  downloadHost = 'https://mock.dl'
  const call = await withPlugin({ fingerprintPolicy: 'warn', signaturePolicy: 'require' })
  const res = await call('install', { id: 's1' })
  check(
    '不是指纹错误',
    res.json.ok === false && !/SHA-256/.test(res.json.error.message),
    res.json.error?.message,
  )
}

console.log('\n[5] 两段式安装：dryRun 出令牌，confirmToken 一次性')
{
  shaField = ZIP_SHA
  verifyFlag = true
  downloadHost = 'https://mock.dl'
  const call = await withPlugin({
    fingerprintPolicy: 'require',
    signaturePolicy: 'require',
  })
  const preview = await call('install', { id: 's1', dryRun: true })
  const data = preview.json?.data
  check('dryRun 成功', preview.json?.ok === true, preview.json?.error?.message ?? '')
  check('回显来源与指纹', data?.source === 'mock.api' && data?.sha256 === ZIP_SHA, JSON.stringify(data?.source))
  check('拿到确认令牌', typeof data?.confirmToken === 'string' && data.confirmToken.length >= 16)
  const confirmed = await call('install', { id: 's1', confirmToken: data.confirmToken })
  check(
    '凭令牌继续（走到解压步骤，说明令牌被接受）',
    confirmed.json?.ok === false && /zip/.test(confirmed.json.error?.message ?? '') && !/确认/.test(confirmed.json.error?.message ?? ''),
    confirmed.json?.error?.message,
  )
  const reuse = await call('install', { id: 's1', confirmToken: data.confirmToken })
  check('令牌只能使用一次', reuse.json?.ok === false && /确认已失效/.test(reuse.json.error?.message ?? ''), reuse.json?.error?.message)
  const bogus = await call('install', { id: 's1', confirmToken: 'bogus-token' })
  check('无效令牌被拒', bogus.json?.ok === false && /确认已失效/.test(bogus.json.error?.message ?? ''), bogus.json?.error?.message)
}

await fsp.rm(home, { recursive: true, force: true }).catch(() => {})
console.log(`\n结果：${failed === 0 ? '全部通过' : `${failed} 项失败`}`)
process.exitCode = failed === 0 ? 0 : 1
