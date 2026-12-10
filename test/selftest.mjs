/**
 * 离线自测：不装 DSH 也能验证解压 / SKILL.md 规范化 / 路径防护。
 * 用法：node test/selftest.mjs [zip 目录...]
 */

import { promises as fsp } from 'node:fs'
import path from 'node:path'

import { unzip, safeEntryName } from '../lib/zip.js'
import { locateSkillMd, normalizeSkillMd, rebaseToBundleRoot, slugify, isKebab } from '../lib/skillmd.js'

let failures = 0
function check(label, ok, extra = '') {
  if (ok) {
    console.log(`  ok   ${label}`)
  } else {
    failures += 1
    console.log(`  FAIL ${label} ${extra}`)
  }
}

/* ---------------- 纯函数 ---------------- */

console.log('\n[1] 路径防护')
check('拒绝 ../', safeEntryName('../evil.txt') === null)
check('拒绝 a/../b', safeEntryName('a/../../b.txt') === null)
check('拒绝绝对路径', safeEntryName('/etc/passwd') === null)
check('拒绝盘符', safeEntryName('C:/win.ini') === null)
check('正常路径保留', safeEntryName('scripts/run.sh') === 'scripts/run.sh')
check('反斜杠归一', safeEntryName('a\\b\\c.txt') === 'a/b/c.txt')
check('删掉 ./', safeEntryName('./a/./b.txt') === 'a/b.txt')

console.log('\n[2] 名称规范化')
check('kebab 判定', isKebab('load-tester') && !isKebab('Load Tester') && !isKebab('a_b'))
check('slugify 中文丢弃', slugify('接口压力测试工具') === '')
check('slugify 混排', slugify('Load Tester v2.0.3') === 'load-tester-v2-0-3')

console.log('\n[3] SKILL.md 规范化')
{
  const raw = '---\nname: "Article Illustrator"\ndescription: "文章配图"\n---\n\n# body\n'
  const out = normalizeSkillMd(raw)
  check('大写带空格被改写', out.name === 'article-illustrator', out.name)
  check('description 保留', out.description === '文章配图')
  check('有告警', out.warnings.length > 0)
}
{
  const raw = '# no frontmatter\n\njust markdown\n'
  const out = normalizeSkillMd(raw, { fallbackName: 'arxiv-translate', fallbackDescription: '论文翻译' })
  check('无 frontmatter 也能落 name', out.name === 'arxiv-translate', out.name)
  check('无 frontmatter 也能落 description', out.description === '论文翻译')
  check('正文保留', out.content.includes('just markdown'))
}
{
  const raw = '---\nname: load-tester\n---\nbody'
  const out = normalizeSkillMd(raw, { fallbackDescription: '压力测试' })
  check('缺 description 补上', out.description === '压力测试', out.description)
  check('已有 name 不动', out.name === 'load-tester')
}

/* ---------------- 真包解压 ---------------- */

const roots = process.argv.slice(2)
if (roots.length === 0) roots.push(path.resolve('.', '..', '_probe', 'sk'), path.resolve('.', '..', '_probe'))

console.log('\n[4] 真实技能包')
let seen = 0
for (const root of roots) {
  let entries = []
  try {
    entries = await fsp.readdir(root)
  } catch {
    continue
  }
  for (const name of entries) {
    if (!name.toLowerCase().endsWith('.zip')) continue
    const file = path.join(root, name)
    const buffer = await fsp.readFile(file)
    seen += 1
    try {
      const files = unzip(buffer)
      const skillMd = locateSkillMd(files)
      if (!skillMd) {
        console.log(`  --   ${name}: 无 SKILL.md（会被拒绝安装，符合预期）`)
        continue
      }
      const bundle = rebaseToBundleRoot(files, skillMd)
      const out = normalizeSkillMd(skillMd.data.toString('utf8'), {
        fallbackName: name.replace(/\.zip$/i, ''),
        fallbackDescription: 'fallback description',
      })
      const ok = isKebab(out.name)
      check(
        `${name}: ${files.length} 个文件 → name=${out.name}${out.warnings.length ? ` (${out.warnings.length} 条告警)` : ''}`,
        ok,
      )
      check(`  ${name}: bundle 根有 SKILL.md`, bundle.some((f) => f.path.toLowerCase() === 'skill.md'))
    } catch (error) {
      check(`${name}: 解压`, false, String(error?.message ?? error))
    }
  }
}
check('至少测试到 1 个真实 zip', seen > 0, `检查目录：${roots.join(', ')}`)

console.log(`\n结果：${failures === 0 ? '全部通过' : `${failures} 项失败`}`)
process.exitCode = failures === 0 ? 0 : 1
