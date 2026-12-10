/**
 * 跨域/预检自测：验证 OPTIONS、ACAO 回显、来源白名单、写接口守护头。
 * 用法：node test/cors.mjs
 */

import { promises as fsp } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const home = path.join(tmpdir(), `dsm-cors-${Date.now()}`)
process.env.DSH_HOME = home
await fsp.mkdir(home, { recursive: true })

const routes = []
const ctx = {
  effect: (fn) => fn(),
  logger: { warn: () => {} },
  webServer: { register: (route) => (routes.push(route), () => {}) },
}

const { apply } = await import('../index.js')
apply(ctx, { apiBase: 'https://digitstaff.cn/api/v1' })
const route = routes.find((r) => r.path === '/digitstaff-market/api')

function raw({ method = 'GET', endpoint = 'status', origin, guardHeader = false, body }) {
  const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))]
  const headers = { host: '127.0.0.1:7414' }
  if (origin !== undefined) headers.origin = origin
  if (guardHeader) headers['x-dsh-skill-market'] = '1'
  const req = {
    url: `/digitstaff-market/api/${endpoint}`,
    method,
    headers,
    async *[Symbol.asyncIterator]() {
      for (const chunk of chunks) yield chunk
    },
  }
  return new Promise((resolve) => {
    const res = {
      status: 0,
      headers: {},
      writableEnded: false,
      writeHead(status, hdrs) {
        this.status = status
        this.headers = hdrs
      },
      end(text) {
        this.writableEnded = true
        let json = null
        try {
          json = text ? JSON.parse(String(text)) : null
        } catch {
          json = null
        }
        resolve({ status: this.status, headers: this.headers, json })
      },
    }
    route.handler(req, res)
  })
}

let failed = 0
function check(label, ok, extra = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` — ${extra}` : ''}`)
  if (!ok) failed += 1
}

console.log(`临时 DSH_HOME: ${home}\n`)

console.log('[1] OPTIONS 预检（file:// 页面 = Origin: null）')
const pre = await raw({ method: 'OPTIONS', origin: 'null' })
check('状态 204', pre.status === 204, String(pre.status))
check('回显 ACAO: null', pre.headers['access-control-allow-origin'] === 'null')
check('允许自定义头', /x-dsh-skill-market/.test(pre.headers['access-control-allow-headers'] ?? ''))
check('允许私有网络', pre.headers['access-control-allow-private-network'] === 'true')

console.log('[2] OPTIONS 预检（localhost 页面）')
const pre2 = await raw({ method: 'OPTIONS', origin: 'http://localhost:7414' })
check('状态 204', pre2.status === 204)
check('回显具体来源', pre2.headers['access-control-allow-origin'] === 'http://localhost:7414')

console.log('[3] GET 只读接口（不带自定义头，简单请求）')
const get = await raw({ method: 'GET', endpoint: 'status', origin: 'null' })
check('状态 200', get.status === 200, String(get.status))
check('带 ACAO', get.headers['access-control-allow-origin'] === 'null')
check('业务成功', get.json?.ok === true, get.json?.error?.message ?? '')

console.log('[4] POST 写接口守护头')
const postNoHeader = await raw({ method: 'POST', endpoint: 'install', origin: 'null', body: { id: 'x' } })
check('缺头被拒 400', postNoHeader.status === 400, String(postNoHeader.status))
const postHeader = await raw({ method: 'POST', endpoint: 'install', origin: 'null', guardHeader: true, body: { id: 'ffffffff-ffff-ffff-ffff-ffffffffffff' } })
check('带头放行（业务层报错）', postHeader.status === 200 && postHeader.json?.ok === false, postHeader.json?.error?.message ?? '')

console.log('[5] 非本机来源被拒')
const evil = await raw({ method: 'GET', endpoint: 'status', origin: 'https://evil.example.com' })
check('403', evil.status === 403, String(evil.status))
check('不回 ACAO', evil.headers['access-control-allow-origin'] === undefined)

await fsp.rm(home, { recursive: true, force: true }).catch(() => {})
console.log(`\n结果：${failed === 0 ? '全部通过' : `${failed} 项失败`}`)
process.exitCode = failed === 0 ? 0 : 1
