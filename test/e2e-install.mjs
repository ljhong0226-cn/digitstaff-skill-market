/**
 * 端到端自测（真的联网、真的落盘，但落在临时 DSH_HOME，不碰你的 ~/.dsh）
 * 用法：node test/e2e-install.mjs [skillId] [version]
 */

import { promises as fsp } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const home = path.join(tmpdir(), `dsm-e2e-${Date.now()}`)
process.env.DSH_HOME = home
await fsp.mkdir(home, { recursive: true })

const routes = []
const ctx = {
  effect: (fn) => {
    const dispose = fn()
    return () => {
      if (typeof dispose === 'function') dispose()
    }
  },
  logger: { warn: (message) => console.log('  [warn]', message) },
  webServer: {
    register: (route) => {
      routes.push(route)
      return () => {}
    },
  },
}

const { apply } = await import('../index.js')
// 接口地址可用 DSTEST_API_BASE 覆盖（默认打线上市场）
const apiBase = process.env.DSTEST_API_BASE ?? 'https://digitstaff.cn/api/v1'
apply(ctx, { apiBase, exposeHttpRoute: true })

const route = routes.find((r) => r.path === '/digitstaff-market/api')
if (!route) {
  console.error('没有注册到路由')
  process.exit(1)
}

function call(endpoint, payload, method = 'POST') {
  const body = payload === undefined ? [] : [Buffer.from(JSON.stringify(payload))]
  const req = {
    url: `/digitstaff-market/api/${endpoint}`,
    method,
    headers: { 'x-dsh-skill-market': '1', host: '127.0.0.1:4835' },
    async *[Symbol.asyncIterator]() {
      for (const chunk of body) yield chunk
    },
  }
  return new Promise((resolve) => {
    const res = {
      status: 0,
      headers: {},
      writableEnded: false,
      writeHead(status, headers) {
        this.status = status
        this.headers = headers
      },
      end(text) {
        this.writableEnded = true
        resolve({ status: this.status, json: JSON.parse(String(text)) })
      },
    }
    route.handler(req, res).catch((error) => {
      resolve({ status: 0, json: { ok: false, error: { message: String(error) } } })
    })
  })
}

let failed = 0
function check(label, ok, extra = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` — ${extra}` : ''}`)
  if (!ok) failed += 1
}

console.log(`临时 DSH_HOME: ${home}\n`)

console.log('[1] status')
const status = await call('status', undefined, 'GET')
check('路由可用', status.status === 200 && status.json.ok, status.json.error?.message)

console.log('[2] list（拉全量目录）')
const list = await call('list', undefined, 'GET')
const items = list.json?.data?.items ?? []
check('拿到列表', items.length > 500, `${items.length} 条`)
check('字段齐全', Boolean(items[0]?.id && items[0]?.cName && items[0]?.version !== undefined))
check('版本号已清洗', !String(items[0]?.version ?? '').includes(':'), `示例 ${items[0]?.name} v${items[0]?.version}`)
const cacheFile = path.join(home, 'digitstaff-market', 'cache.json')
check('缓存已落盘', await fsp.access(cacheFile).then(() => true, () => false))

console.log('[3] install（真实下载 + 落盘）')
const targetId = process.argv[2] ?? items[0].id
const target = items.find((item) => item.id === targetId) ?? items[0]
console.log(`  目标：${target.name} / ${target.cName} / ${target.version}`)
const preview = await call('install', { id: target.id, version: target.versionRaw, dryRun: true })
const pre = preview.json?.data
check('两段式第一段（dryRun）成功', preview.json?.ok === true, preview.json?.error?.message ?? '')
check('dryRun 回显来源/指纹/令牌', Boolean(pre?.source && /^[0-9a-f]{64}$/.test(pre?.sha256 ?? '') && pre?.confirmToken), JSON.stringify({ source: pre?.source, fp: pre?.fingerprint }))
const install = await call('install', {
  id: target.id,
  version: target.versionRaw,
  confirmToken: pre?.confirmToken,
})
check('安装成功', install.json?.ok === true, install.json?.error?.message ?? '')
const installed = install.json?.data
if (installed) {
  console.log(`  落到：${installed.path}`)
  console.log(`  指纹：${installed.fingerprint} / 验签：${installed.verified} ${installed.verifyReason ?? ''}`)
  if (installed.warnings?.length) console.log(`  告警：${installed.warnings.join('；')}`)
  const skillMd = path.join(installed.path, 'SKILL.md')
  const text = await fsp.readFile(skillMd, 'utf8').catch(() => '')
  check('SKILL.md 存在且带 frontmatter', text.startsWith('---'))
  check('name 是 kebab-case', /^---\n[\s\S]*?^name: "?[a-z0-9]+(?:-[a-z0-9]+)*"?$/m.test(text))
  check('description 存在', /^description:\s*\S/m.test(text))
  check('DSH 扫描根路径正确', installed.path.startsWith(path.join(home, 'skills')), installed.path)
}

console.log('[4] installed')
const installedList = await call('installed', undefined, 'GET')
const entry = installedList.json?.data?.entries?.find((item) => item.name === installed?.name)
check('注册表里有记录', Boolean(entry))
check('记录里 present=true', entry?.present === true)

console.log('[5] uninstall')
const uninstall = await call('uninstall', { name: installed?.name })
check('卸载成功', uninstall.json?.ok === true, uninstall.json?.error?.message ?? '')
const gone = await fsp.access(path.join(home, 'skills', installed?.name ?? '')).then(() => true, () => false)
check('目录已删除', gone === false)
// 幂等：重复卸载不应报错（上一次请求其实成功、但响应丢了时，用户再点一次就是这种情形）
const again = await call('uninstall', { name: installed?.name })
check(
  '重复卸载是幂等的',
  again.json?.ok === true && again.json?.data?.already === true,
  again.json?.error?.message ?? JSON.stringify(again.json?.data),
)

console.log('[6] 错误路径')
// 读接口不要求守护头（简单请求）；写接口必须带
const badGuard = await new Promise((resolve) => {
  const req = {
    url: '/digitstaff-market/api/install',
    method: 'POST',
    headers: { host: '127.0.0.1:4835' },
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(JSON.stringify({ id: 'x' }))
    },
  }
  const res = {
    writableEnded: false,
    writeHead(status) {
      this.status = status
    },
    end(text) {
      resolve({ status: this.status, json: JSON.parse(String(text)) })
    },
  }
  route.handler(req, res)
})
check('写接口缺守护头被拒绝', badGuard.status === 400 && badGuard.json.ok === false)
const badInstall = await call('install', { id: 'ffffffff-ffff-ffff-ffff-ffffffffffff' })
check('未知技能给出可读错误', badInstall.json.ok === false && /不在本地缓存/.test(badInstall.json.error.message), badInstall.json.error?.message)

await fsp.rm(home, { recursive: true, force: true })
console.log(`\n结果：${failed === 0 ? '全部通过' : `${failed} 项失败`}`)
process.exitCode = failed === 0 ? 0 : 1
