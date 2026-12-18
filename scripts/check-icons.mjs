// 图标统一门禁：注册表内所有 SVG 图标必须使用同一 viewBox / 描边宽度，
// 且不得回退到按钮内的字符字形图标（×、⇄、+）。
// 用法：node scripts/check-icons.mjs
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const iconDir = join(root, 'src/assets/icons')
const files = readdirSync(iconDir).filter(
  (name) => name.endsWith('.tsx') && name !== 'index.tsx' && name !== 'types.ts',
)
const problems = []

// SVG 弧命令 a/A 的第 4、5 个参数是大弧/扫描标志，只能是 0 或 1；
// 等比缩放坐标时不能把它们一起放大，否则浏览器解析 path 报错。
function arcFlagsInvalid(d) {
  for (const segment of d.match(/[aA][^a-zA-Z]*/g) ?? []) {
    const nums = (segment.slice(1).match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number)
    for (let i = 0; i + 4 < nums.length; i += 7) {
      if (![0, 1].includes(nums[i + 3]) || ![0, 1].includes(nums[i + 4])) return true
    }
  }
  return false
}

for (const name of files) {
  const source = readFileSync(join(iconDir, name), 'utf8')
  if (!source.includes('viewBox: "0 0 24 24"')) {
    problems.push(`${name}: viewBox 不是 0 0 24 24`)
  }
  if (!source.includes('strokeWidth: 1.7')) {
    problems.push(`${name}: strokeWidth 不是 1.7`)
  }
  const exportName = source.match(/export const (\w+)/)?.[1]
  if (!exportName) {
    problems.push(`${name}: 缺少 export const 图标定义`)
    continue
  }
  for (const [, d] of source.matchAll(/\bd="([^"]*)"/g)) {
    if (arcFlagsInvalid(d)) problems.push(`${name}: 弧命令标志位被缩放（d="${d}"）`)
  }
  const index = readFileSync(join(iconDir, 'index.tsx'), 'utf8')
  if (!index.includes(`import { ${exportName} } from "./${name.slice(0, -4)}"`)) {
    problems.push(`${name}: ${exportName} 未在 index.tsx 导入`)
  }
  if (!new RegExp(`^\\s*${exportName},\\s*$`, 'm').test(index)) {
    problems.push(`${name}: ${exportName} 未注册进 ICONS`)
  }
}

// 字符字形图标残留：按钮里直接写 × / ⇄ / + 会让描边图标与文字图标混排。
const literalIcon = /<span[^>]*aria-hidden="true"[^>]*>\s*[×⇄+]\s*<\/span>/
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      walk(path)
    } else if (entry.name.endsWith('.tsx') && literalIcon.test(readFileSync(path, 'utf8'))) {
      problems.push(`${path.replace(root, '')}: 仍有字符字形图标，请改用 Icon 组件`)
    }
  }
}
walk(join(root, 'src'))

if (problems.length > 0) {
  console.error('✗ 图标规格不统一：')
  for (const problem of problems) console.error(`  - ${problem}`)
  process.exit(1)
}
console.log(`✓ 图标规格统一（${files.length} 个图标，viewBox 0 0 24 24 / strokeWidth 1.7，无字符字形图标残留）`)
