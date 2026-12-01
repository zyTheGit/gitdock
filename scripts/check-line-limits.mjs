// 源码与测试物理行数门禁：对标 AGENTS.md 的 600 行上限，防止超限合入。
// 用法：node scripts/check-line-limits.mjs（verify.mjs 调用）
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const MAX_LINES = 600
const ROOTS = ['src', 'src-tauri/src', 'crates']
const SKIP_DIRS = new Set(['node_modules', 'target', 'dist', 'poc'])
const TARGET_EXT = /\.(rs|ts|tsx|css)$/

function collectFiles(dir, out) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue
    const path = join(dir, name).split('\\').join('/')
    if (statSync(path).isDirectory()) {
      collectFiles(path, out)
    } else if (TARGET_EXT.test(name)) {
      out.push(path)
    }
  }
  return out
}

function countLines(file) {
  const content = readFileSync(file, 'utf8')
  if (content.length === 0) return 0
  return content.replace(/\r?\n$/, '').split(/\r?\n/).length
}

const files = ROOTS.flatMap((root) => collectFiles(root, []))
const violations = []
let maxFile = { path: '', lines: 0 }

for (const path of files) {
  const lines = countLines(path)
  if (lines > maxFile.lines) maxFile = { path, lines }
  if (lines > MAX_LINES) violations.push({ path, lines })
}

if (violations.length > 0) {
  violations.sort((a, b) => b.lines - a.lines)
  console.error(`✗ 存在超过 ${MAX_LINES} 行的文件（${violations.length} 个）：`)
  for (const v of violations) {
    console.error(`  ${v.lines} 行  ${v.path}`)
  }
  process.exit(1)
}

console.log(`✓ 文件行数上限检查通过（共 ${files.length} 个文件，最大 ${maxFile.lines} 行：${maxFile.path}）`)
