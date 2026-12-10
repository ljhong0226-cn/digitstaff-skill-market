/**
 * 最小 zip 读取器：只依赖 node:zlib，支持 store(0) 与 deflate(8)。
 * 只用于解压技能包（几 KB ~ 几 MB），因此一次性读入内存、逐条目解压。
 */

import { inflateRawSync } from 'node:zlib'

const SIG_EOCD = 0x06054b50
const SIG_CENTRAL = 0x02014b50
const SIG_LOCAL = 0x04034b50

/** 把 zip 内的路径规范化成安全的相对路径；越界（绝对路径 / .. / 盘符）返回 null。 */
export function safeEntryName(raw) {
  if (typeof raw !== 'string' || raw.length === 0) return null
  let name = raw.replace(/\\/g, '/')
  if (name.startsWith('/') || /^[a-zA-Z]:/.test(name)) return null
  // 去掉空段与 "."，遇到 ".." 直接拒绝
  const parts = []
  for (const part of name.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') return null
    parts.push(part)
  }
  if (parts.length === 0) return null
  const clean = parts.join('/')
  if (clean.length > 512) return null
  return clean
}

/**
 * 解析 zip 中央目录。
 * @returns {{name: string, method: number, compSize: number, uncompSize: number, localOff: number}[]}
 */
export function readCentralDirectory(buf) {
  const min = Math.max(0, buf.length - 22 - 0xffff)
  let eocd = -1
  for (let i = buf.length - 22; i >= min; i -= 1) {
    if (buf.readUInt32LE(i) === SIG_EOCD) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('不是有效的 zip（找不到 EOCD）')

  const count = buf.readUInt16LE(eocd + 10)
  if (count > 4096) throw new Error(`zip 条目过多（${count}）`)
  let off = buf.readUInt32LE(eocd + 16)
  const entries = []

  for (let i = 0; i < count; i += 1) {
    if (off + 46 > buf.length || buf.readUInt32LE(off) !== SIG_CENTRAL) {
      throw new Error('zip 中央目录损坏')
    }
    const method = buf.readUInt16LE(off + 10)
    const compSize = buf.readUInt32LE(off + 20)
    const uncompSize = buf.readUInt32LE(off + 24)
    const nameLen = buf.readUInt16LE(off + 28)
    const extraLen = buf.readUInt16LE(off + 30)
    const commentLen = buf.readUInt16LE(off + 32)
    const localOff = buf.readUInt32LE(off + 42)
    const name = buf.toString('utf8', off + 46, off + 46 + nameLen)
    entries.push({ name, method, compSize, uncompSize, localOff })
    off += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

/** 解压单个条目。 */
export function extractEntry(buf, entry) {
  const lo = entry.localOff
  if (lo + 30 > buf.length || buf.readUInt32LE(lo) !== SIG_LOCAL) {
    throw new Error(`zip 本地头损坏：${entry.name}`)
  }
  const nameLen = buf.readUInt16LE(lo + 26)
  const extraLen = buf.readUInt16LE(lo + 28)
  const start = lo + 30 + nameLen + extraLen
  const end = start + entry.compSize
  if (end > buf.length) throw new Error(`zip 数据越界：${entry.name}`)
  const data = buf.subarray(start, end)
  if (entry.method === 0) return Buffer.from(data)
  if (entry.method === 8) return inflateRawSync(data)
  throw new Error(`不支持的压缩方式 ${entry.method}：${entry.name}`)
}

/**
 * 解压整包为 [{ path, data }]，带体积/条目/路径防护。
 * @param {Buffer} buf
 * @param {{maxEntries?: number, maxFileBytes?: number, maxTotalBytes?: number}} limits
 */
export function unzip(buf, limits = {}) {
  const maxEntries = limits.maxEntries ?? 400
  const maxFileBytes = limits.maxFileBytes ?? 20 * 1024 * 1024
  const maxTotalBytes = limits.maxTotalBytes ?? 80 * 1024 * 1024

  const entries = readCentralDirectory(buf)
  const files = []
  let total = 0

  for (const entry of entries) {
    if (entry.name.endsWith('/')) continue // 目录项
    const safe = safeEntryName(entry.name)
    if (safe === null) throw new Error(`zip 含非法路径：${entry.name}`)
    if (entry.uncompSize > maxFileBytes) throw new Error(`zip 内文件过大：${safe}`)
    const data = extractEntry(buf, entry)
    total += data.length
    if (total > maxTotalBytes) throw new Error('zip 解压后总体积超限')
    if (files.length >= maxEntries) throw new Error('zip 条目数超限')
    files.push({ path: safe, data })
  }
  return files
}
