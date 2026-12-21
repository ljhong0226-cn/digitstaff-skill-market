/**
 * 跨域/预检自测：验证回环路由默认关闭、OPTIONS、ACAO 回显、来源白名单、写接口守护头。
 * 用法：node test/cors.mjs
 */

import { promises as fsp } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const home = path.join(tmpdir(), `dsm-cors-${Date.now()}`)
process.env.DSH_HOME = home
await fsp.mkdir(home, { recursive: true })

let failed = 0
function check(label, ok, extra = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` — ${extra}` : ''}`)
  if (!ok) failed += 1
}
console.log(`临时 DSH_HOME: ${home}\n`)

const { apply } = await import('../index.js')

function makeCtx(routes) {
  return {
    effect: (fn) => fn(),
    logger: { warn: () => {} },
    webServer: { register: (route) => (routes.push(route), () => {}) },
  }
}

/* ───────────── 默认配置：回环路由不注册 ───────────── */
{
  const routes = []
  apply(makeCtx(routes), { apiBase: 'https://digitstaff.cn/api/v1' })
  console.log('[0] 默认配置（exposeHttpRoute=false）')
  check('不注册 /digitstaff-market/api 路由', routes.length === 0, `routes=${routes.length}`)
}

/* ───────────── 显式打开回环路由后的行为 ───────────── */
const routes = []
apply(makeCtx(routes), {
  apiBase: 'https://digitstaff.cn/api/v1',
  exposeHttpRoute: true,
  maxListPageSize: 5,
})
const route = routes.find((r) => r.path === '/digitstaff-market/api')
if (!route) {
  console.error('没有注册到路由')
  process.exit(1)
}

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

console.log('\n[1] Origin: null 被拒（沙箱 iframe / file:// / data: 都是 null）')
const nullPre = await raw({ method: 'OPTIONS', origin: 'null' })
check('预检 403', nullPre.status === 403, String(nullPre.status))
check('不回 ACAO', nullPre.headers['access-control-allow-origin'] === undefined)
const nullGet = await raw({ method: 'GET', endpoint: 'status', origin: 'null' })
check('读接口也 403', nullGet.status === 403, String(nullGet.status))
const nullPost = await raw({ method: 'POST', endpoint: 'status', origin: 'null', guardHeader: true, body: {} })
check('写接口 403', nullPost.status === 403, String(nullPost.status))

console.log('\n[2] OPTIONS 预检（localhost 页面）')
const pre2 = await raw({ method: 'OPTIONS', origin: 'http://localhost:7414' })
check('状态 204', pre2.status === 204, String(pre2.status))
check('回显具体来源', pre2.headers['access-control-allow-origin'] === 'http://localhost:7414')
check('允许自定义头', /x-dsh-skill-market/.test(pre2.headers['access-control-allow-headers'] ?? ''))

console.log('\n[3] GET 只读接口（本机回环来源，不带自定义头）')
const get = await raw({ method: 'GET', endpoint: 'status', origin: 'http://127.0.0.1:7414' })
check('状态 200', get.status === 200, String(get.status))
check('带 ACAO', get.headers['access-control-allow-origin'] === 'http://127.0.0.1:7414')
check('业务成功', get.json?.ok === true, get.json?.error?.message ?? '')

console.log('\n[4] POST 写接口守护头 + Sec-Fetch-Site')
const postNoHeader = await raw({ method: 'POST', endpoint: 'install', origin: 'http://127.0.0.1:7414', body: { id: 'x' } })
check('缺头被拒 400', postNoHeader.status === 400, String(postNoHeader.status))

const crossSite = await new Promise((resolve) => {
  const req = {
    url: '/digitstaff-market/api/install',
    method: 'POST',
    headers: {
      host: '127.0.0.1:7414',
      origin: 'http://127.0.0.1:7414',
      'sec-fetch-site': 'cross-site',
      'x-dsh-skill-market': '1',
    },
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(JSON.stringify({ id: 'x' }))
    },
  }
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
check('sec-fetch-site: cross-site 被拒 400', crossSite.status === 400, JSON.stringify(crossSite.json?.error?.code))

const postHeader = await raw({
  method: 'POST',
  endpoint: 'install',
  origin: 'http://127.0.0.1:7414',
  guardHeader: true,
  body: { id: 'ffffffff-ffff-ffff-ffff-ffffffffffff' },
})
check('带头放行（业务层报错）', postHeader.status === 200 && postHeader.json?.ok === false, postHeader.json?.error?.message ?? '')

console.log('\n[5] 非本机来源被拒')
const evil = await raw({ method: 'GET', endpoint: 'status', origin: 'https://evil.example.com' })
check('403', evil.status === 403, String(evil.status))
check('不回 ACAO', evil.headers['access-control-allow-origin'] === undefined)

await fsp.rm(home, { recursive: true, force: true }).catch(() => {})
console.log(`\n结果：${failed === 0 ? '全部通过' : `${failed} 项失败`}`)
process.exitCode = failed === 0 ? 0 : 1
