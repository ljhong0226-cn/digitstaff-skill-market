/**
 * SKILL.md 规范化。
 *
 * DSH 的文件系统 skill provider 只认：目录 bundle `<root>/<name>/SKILL.md`，
 * frontmatter 必填 kebab-case 的 `name` 与 `description`，否则**静默丢弃**。
 * 线上技能包实测约 1/3 不合规（name 带空格大写 / 没有 frontmatter），
 * 所以安装时必须在这里补齐，而不是指望内容方马上改。
 */

/** DSH 接受的 skill 名：kebab-case。 */
export const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isKebab(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 64 && KEBAB.test(name)
}

/** 把任意字符串压成 kebab-case（中文会被丢弃，因此调用方要准备兜底）。 */
export function slugify(input) {
  if (typeof input !== 'string') return ''
  const ascii = input
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '')
  return ascii.length > 64 ? ascii.slice(0, 64).replace(/-+$/, '') : ascii
}

/** 拆出 YAML frontmatter（不解析成对象，逐行保留原始写法）。 */
export function splitFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---(\r?\n)?/.exec(text)
  if (!m) return { fm: null, body: text }
  return { fm: m[1], body: text.slice(m[0].length) }
}

function readField(fm, key) {
  const m = new RegExp(`^${key}\\s*:\\s*(.*)$`, 'm').exec(fm)
  if (!m) return undefined
  return m[1].trim().replace(/^["']|["']$/g, '')
}

function writeField(fm, key, value) {
  const line = `${key}: ${JSON.stringify(String(value))}`
  const re = new RegExp(`^${key}\\s*:.*$`, 'm')
  if (re.test(fm)) return fm.replace(re, line)
  return fm.length > 0 ? `${fm}\n${line}` : line
}

/**
 * 生成可被 DSH 发现的 SKILL.md。
 * @param {string} text 原始 SKILL.md 内容
 * @param {{fallbackName?: string, fallbackDescription?: string, warnings?: string[]}} options
 * @returns {{content: string, name: string, description: string, warnings: string[]}}
 */
export function normalizeSkillMd(text, options = {}) {
  const warnings = options.warnings ?? []
  const { fm, body } = splitFrontmatter(String(text ?? ''))
  let fields = fm ?? ''

  const rawName = readField(fields, 'name')
  let name = ''
  if (isKebab(rawName)) {
    name = rawName
  } else if (rawName) {
    const slug = slugify(rawName)
    if (slug) {
      name = slug
      warnings.push(`frontmatter name "${rawName}" 不合规，已改写为 "${slug}"`)
    }
  }
  if (!name) {
    const slug = slugify(options.fallbackName ?? '')
    if (slug) {
      name = slug
      warnings.push(`frontmatter 缺少合规 name，已改用 "${slug}"`)
    }
  }

  const rawDesc = readField(fields, 'description')
  const description =
    (rawDesc && rawDesc.trim()) ||
    String(options.fallbackDescription ?? '').replace(/\s+/g, ' ').trim() ||
    `${name} skill`
  if (!rawDesc) warnings.push('frontmatter 缺少 description，已用市场描述补齐')

  fields = writeField(fields, 'name', name)
  fields = writeField(fields, 'description', description)

  const content = `---\n${fields}\n---\n${body.startsWith('\n') ? body.slice(1) : body}`
  return { content, name, description, warnings }
}

/**
 * 在解压出的文件里定位 SKILL.md：优先根目录，其次唯一的一层子目录。
 * @param {{path: string, data: Buffer}[]} files
 */
export function locateSkillMd(files) {
  const candidates = files.filter((file) => /(^|\/)skill\.md$/i.test(file.path))
  if (candidates.length === 0) return null
  const root = candidates.find((file) => file.path.toLowerCase() === 'skill.md')
  if (root) return root
  // 单层子目录：<dir>/SKILL.md
  const shallow = candidates
    .filter((file) => file.path.split('/').length === 2)
    .sort((a, b) => a.path.length - b.path.length)
  if (shallow.length === 1) return shallow[0]
  if (shallow.length > 1) {
    const shortest = shallow[0].path.split('/')[0]
    const sameDir = shallow.filter((file) => file.path.startsWith(`${shortest}/`))
    if (sameDir.length === 1) return sameDir[0]
  }
  return candidates.sort((a, b) => a.path.split('/').length - b.path.split('/').length)[0]
}

/** 去掉 skill bundle 的前缀目录，返回相对 bundle 根的路径。 */
export function rebaseToBundleRoot(files, skillMd) {
  const dir = skillMd.path.includes('/') ? skillMd.path.slice(0, skillMd.path.lastIndexOf('/')) : ''
  if (!dir) return files
  const prefix = `${dir}/`
  return files
    .filter((file) => file.path.startsWith(prefix))
    .map((file) => ({ path: file.path.slice(prefix.length), data: file.data }))
}
