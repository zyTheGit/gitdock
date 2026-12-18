// 设计令牌对比度门禁：解析 src/styles/uiSchemes.css 的三套方案 × 深/浅令牌，按 WCAG 2.1 计算对比度。
// 用法：node scripts/check-contrast.mjs（verify.mjs 调用）；纯函数同时导出供 node --test 使用。
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const CSS_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '../src/styles/uiSchemes.css')
const SCHEMES = ['a', 'b', 'c']
const THEMES = ['dark', 'light']
const SCHEME_NAMES = { a: 'A 深岩 Slate', b: 'B 晨纸 Paper', c: 'C 指挥舱 Deck' }
const THEME_NAMES = { dark: '深色', light: '浅色' }
const MIN_TEXT = 4.5
const MIN_NON_TEXT = 3

// --- 颜色计算（纯函数，导出供测试） ---

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

function parseChannel(token) {
  const text = token.trim()
  return clamp(text.endsWith('%') ? (parseFloat(text) / 100) * 255 : parseFloat(text), 0, 255)
}

function parseAlpha(token) {
  if (token === undefined) return 1
  const text = token.trim()
  return clamp(text.endsWith('%') ? parseFloat(text) / 100 : parseFloat(text), 0, 1)
}

/** 解析 #rgb / #rrggbb / rgb() / rgba() 为 { r, g, b, a }；无法解析返回 null。 */
export function parseColor(input) {
  if (typeof input !== 'string') return null
  const text = input.trim().toLowerCase()
  const hex3 = text.match(/^#([0-9a-f]{3})$/)
  if (hex3) {
    const [r, g, b] = [...hex3[1]].map((ch) => parseInt(ch + ch, 16))
    return { r, g, b, a: 1 }
  }
  const hex6 = text.match(/^#([0-9a-f]{6})$/)
  if (hex6) {
    const hex = hex6[1]
    return { r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16), a: 1 }
  }
  const fn = text.match(/^rgba?\(([^)]+)\)$/)
  if (!fn) return null
  const body = fn[1].replace(/\//g, ',').replace(/\s+/g, ' ').trim()
  const parts = body.includes(',') ? body.split(',').map((part) => part.trim()) : body.split(' ')
  if (parts.length < 3 || parts.length > 4) return null
  const color = { r: parseChannel(parts[0]), g: parseChannel(parts[1]), b: parseChannel(parts[2]), a: parseAlpha(parts[3]) }
  return [color.r, color.g, color.b, color.a].some((n) => Number.isNaN(n)) ? null : color
}

function toRgba(input) {
  const color = typeof input === 'string' ? parseColor(input) : input
  if (!color || [color.r, color.g, color.b].some((n) => Number.isNaN(n))) throw new Error(`无法解析颜色：${String(input)}`)
  return { r: color.r, g: color.g, b: color.b, a: color.a ?? 1 }
}

function compositeOver(fg, bg) {
  const alpha = fg.a
  return { r: fg.r * alpha + bg.r * (1 - alpha), g: fg.g * alpha + bg.g * (1 - alpha), b: fg.b * alpha + bg.b * (1 - alpha), a: 1 }
}

/** WCAG 2.1 相对亮度（忽略 alpha，调用方负责先合成）。 */
export function relativeLuminance(color) {
  const { r, g, b } = toRgba(color)
  const linear = (channel) => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

/** WCAG 2.1 对比度（1–21）：半透明前景先按 alpha 合成到背景上。 */
export function contrastRatio(fg, bg) {
  const fgColor = toRgba(fg)
  const bgRaw = toRgba(bg)
  const bgColor = bgRaw.a >= 1 ? bgRaw : compositeOver(bgRaw, { r: 255, g: 255, b: 255, a: 1 })
  const fgOpaque = fgColor.a >= 1 ? fgColor : compositeOver(fgColor, bgColor)
  const l1 = relativeLuminance(fgOpaque)
  const l2 = relativeLuminance(bgColor)
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1]
  return (hi + 0.05) / (lo + 0.05)
}

// --- 轻量 CSS 解析：@media 块、规则块、自定义属性（不依赖浏览器） ---

function parseDeclarations(body) {
  const declarations = []
  for (const chunk of body.split(';')) {
    const colon = chunk.indexOf(':')
    if (colon === -1) continue
    const name = chunk.slice(0, colon).trim()
    const value = chunk.slice(colon + 1).trim()
    if (name.startsWith('--') && value.length > 0) declarations.push([name, value])
  }
  return declarations
}

function findBlockEnd(css, openIndex) {
  let depth = 0
  for (let i = openIndex; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1
    else if (css[i] === '}') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

function parseInto(css, media, rules, counter) {
  let i = 0
  while (i < css.length) {
    while (i < css.length && /\s/.test(css[i])) i += 1
    if (i >= css.length) break
    const brace = css.indexOf('{', i)
    if (brace === -1) break
    const prelude = css.slice(i, brace).trim()
    const end = findBlockEnd(css, brace)
    if (end === -1) break
    const body = css.slice(brace + 1, end)
    if (prelude.startsWith('@media')) {
      const matched = /prefers-color-scheme:\s*(light|dark)/.exec(prelude)
      parseInto(body, matched ? matched[1] : media, rules, counter)
    } else {
      const selectors = prelude.split(',').map((selector) => selector.trim()).filter(Boolean)
      rules.push({ selectors, declarations: parseDeclarations(body), media, order: counter.value++ })
    }
    i = end + 1
  }
}

/** 把 uiSchemes.css 解析为规则列表（含媒体上下文与源码顺序）。 */
export function parseRules(cssText) {
  const rules = []
  parseInto(cssText.replace(/\/\*[\s\S]*?\*\//g, ''), null, rules, { value: 0 })
  return rules
}

// 仅支持 uiSchemes.css 用到的根选择器形态：:root、[attr="v"]、:not([attr="v"])。
function attrValue(state, attr) {
  if (attr === 'data-ui-scheme') return state.scheme
  if (attr === 'data-theme') return state.theme
  return undefined
}

/** 判断单条根选择器是否匹配给定状态（scheme/theme 可为 null 表示属性缺失）。 */
export function selectorMatches(selector, state) {
  let rest = selector.trim()
  if (!rest.startsWith(':root')) return false
  const notRe = /:not\(\[(data-ui-scheme|data-theme)="([^"]+)"\]\)/g
  let match
  while ((match = notRe.exec(rest))) {
    if (attrValue(state, match[1]) === match[2]) return false
  }
  rest = rest.replace(notRe, '')
  if (!rest.startsWith(':root')) return false
  rest = rest.slice(':root'.length)
  const attrRe = /\[(data-ui-scheme|data-theme)="([^"]+)"\]/g
  let consumed = ''
  while ((match = attrRe.exec(rest))) {
    if (attrValue(state, match[1]) !== match[2]) return false
    consumed += match[0]
  }
  return consumed === rest
}

function specificityOf(selector) {
  const text = selector.trim()
  return (text.match(/:root/g) ?? []).length + (text.match(/\[/g) ?? []).length
}

function ruleMatches(rule, state) {
  if (rule.media && rule.media !== state.system) return false
  return rule.selectors.some((selector) => selectorMatches(selector, state))
}

function cascade(rules, state) {
  const matched = rules
    .filter((rule) => ruleMatches(rule, state))
    .map((rule) => ({ rule, specificity: Math.max(...rule.selectors.map(specificityOf)) }))
    .sort((left, right) => left.specificity - right.specificity || left.rule.order - right.rule.order)
  const vars = new Map()
  for (const { rule } of matched) {
    for (const [name, value] of rule.declarations) vars.set(name, value)
  }
  return vars
}

function splitVarArgs(inner) {
  let depth = 0
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i]
    if (ch === '(') depth += 1
    else if (ch === ')') depth -= 1
    else if (ch === ',' && depth === 0) return [inner.slice(0, i).trim(), inner.slice(i + 1).trim()]
  }
  return [inner.trim(), null]
}

/** 展开 var(--x[, fallback])，支持嵌套与回退。 */
export function resolveValue(value, vars, seen = new Set()) {
  let text = value
  let guard = 0
  while (text.includes('var(') && guard < 20) {
    guard += 1
    const start = text.indexOf('var(')
    let depth = 0
    let end = -1
    for (let i = start + 4; i < text.length; i += 1) {
      if (text[i] === '(') depth += 1
      else if (text[i] === ')') {
        if (depth === 0) {
          end = i
          break
        }
        depth -= 1
      }
    }
    if (end === -1) break
    const [name, fallback] = splitVarArgs(text.slice(start + 4, end))
    let replacement = ''
    if (!seen.has(name) && vars.has(name)) replacement = resolveValue(vars.get(name), vars, new Set([...seen, name]))
    else if (fallback !== null) replacement = resolveValue(fallback, vars, seen)
    text = text.slice(0, start) + replacement + text.slice(end + 1)
  }
  return text.trim()
}

function resolveState(rules, state) {
  const vars = cascade(rules, state)
  const resolved = {}
  for (const name of vars.keys()) resolved[name] = resolveValue(vars.get(name), vars, new Set([name]))
  return resolved
}

// --- 方案令牌加载与对比度评估（导出） ---

/**
 * 解析 uiSchemes.css，返回 { a: { dark, light }, b: { dark, light }, c: { dark, light } } 的解析后令牌表。
 * 每个主题取“跟随系统”场景（无 data-theme）的级联结果；强制覆盖的一致性由 checkCascadeParity 校验。
 */
export function loadSchemeTokens(cssText) {
  const rules = parseRules(cssText)
  const out = {}
  for (const scheme of SCHEMES) {
    out[scheme] = {}
    for (const theme of THEMES) out[scheme][theme] = resolveState(rules, { scheme, theme: null, system: theme })
  }
  return out
}

/** 校验：强制 data-theme 覆盖与跟随系统结果一致；缺省 data-ui-scheme 等同方案 A。 */
export function checkCascadeParity(cssText) {
  const rules = parseRules(cssText)
  const issues = []
  const diffKeys = (left, right) => {
    const keys = new Set([...Object.keys(left), ...Object.keys(right)])
    return [...keys].filter((key) => left[key] !== right[key]).sort()
  }
  for (const scheme of SCHEMES) {
    for (const theme of THEMES) {
      const follow = resolveState(rules, { scheme, theme: null, system: theme })
      const forced = resolveState(rules, { scheme, theme, system: theme === 'dark' ? 'light' : 'dark' })
      const diff = diffKeys(follow, forced)
      if (diff.length > 0) {
        issues.push(`方案 ${scheme.toUpperCase()} ${theme}: 强制 data-theme 与跟随系统结果不一致（${diff.join(', ')}）`)
      }
    }
  }
  for (const system of THEMES) {
    const explicit = resolveState(rules, { scheme: 'a', theme: null, system })
    const absent = resolveState(rules, { scheme: null, theme: null, system })
    const diff = diffKeys(explicit, absent)
    if (diff.length > 0) issues.push(`缺省 data-ui-scheme 未等同方案 A（system=${system}）：${diff.join(', ')}`)
  }
  return issues
}

function evaluateGroup(tokens, scheme, theme) {
  const rows = []
  const failures = []
  const notes = []
  const check = (fgName, bgName, min, informational = false) => {
    const label = `${fgName.replace(/^--/, '')} / ${bgName.replace(/^--/, '')}`
    const fg = tokens[fgName]
    const bg = tokens[bgName]
    if (fg === undefined || bg === undefined) {
      const missing = fg === undefined ? fgName : bgName
      rows.push({ label, ratio: null, min, pass: false, informational, missing })
      failures.push(`方案 ${scheme.toUpperCase()} ${theme}: 缺少令牌 ${missing}`)
      return
    }
    const ratio = contrastRatio(fg, bg)
    const pass = ratio >= min
    rows.push({ label, ratio, min, pass, informational })
    const text = `方案 ${scheme.toUpperCase()} ${theme}: ${label} = ${ratio.toFixed(2)}`
    if (!pass && !informational) failures.push(`${text} < ${min.toFixed(1)}（${fg} on ${bg}）`)
    if (!pass && informational) notes.push(`${text}（低于 ${min.toFixed(1)}，仅提示）`)
  }
  // 主面板（--surface）与画布（--canvas）三级文本均按 WCAG AA 正文 4.5:1 校验。
  check('--text', '--surface', MIN_TEXT)
  check('--text-2', '--surface', MIN_TEXT)
  check('--text-3', '--surface', MIN_TEXT)
  check('--text', '--canvas', MIN_TEXT)
  check('--text-2', '--canvas', MIN_TEXT)
  check('--text-3', '--canvas', MIN_TEXT)
  // 强调色作为强调文字色对两种底达标；主按钮 accent-ink on accent 达标。
  check('--accent', '--surface', MIN_TEXT)
  check('--accent', '--canvas', MIN_TEXT)
  check('--accent-ink', '--accent', MIN_TEXT)
  // 语义色作为文字色在主面板上达标。
  check('--add', '--surface', MIN_TEXT)
  check('--del', '--surface', MIN_TEXT)
  check('--warn', '--surface', MIN_TEXT)
  // 图谱泳道：--surface 与图谱实际绘制的 --canvas 均按非文本 3:1 阻断校验。
  for (let lane = 1; lane <= 8; lane += 1) {
    check(`--lane-${lane}`, '--surface', MIN_NON_TEXT)
    check(`--lane-${lane}`, '--canvas', MIN_NON_TEXT)
  }
  return { scheme, theme, rows, failures, notes }
}

/** 对 6 组令牌执行全部对比度检查，返回明细与失败项。 */
export function evaluateContrast(tokensByScheme) {
  const groups = []
  const failures = []
  const notes = []
  for (const scheme of SCHEMES) {
    for (const theme of THEMES) {
      const tokens = tokensByScheme[scheme]?.[theme]
      if (!tokens) {
        failures.push(`缺少方案 ${scheme.toUpperCase()} ${theme} 的令牌`)
        continue
      }
      const group = evaluateGroup(tokens, scheme, theme)
      groups.push(group)
      failures.push(...group.failures)
      notes.push(...group.notes)
    }
  }
  return { groups, failures, notes, passed: failures.length === 0 }
}

// --- CLI ---

function displayWidth(text) {
  let width = 0
  for (const ch of text) width += /[\u2e80-\uffff]/.test(ch) ? 2 : 1
  return width
}

const padEnd = (text, width) => text + ' '.repeat(Math.max(0, width - displayWidth(text)))

function printReport(result) {
  console.log('设计令牌对比度实测（WCAG 2.1，解析 src/styles/uiSchemes.css）')
  for (const group of result.groups) {
    console.log(`\n[${SCHEME_NAMES[group.scheme]} · ${THEME_NAMES[group.theme]}]`)
    console.log(`  ${padEnd('检查项', 28)}${padEnd('实测', 10)}${padEnd('阈值', 8)}结果`)
    for (const row of group.rows) {
      const ratio = row.ratio === null ? 'N/A' : row.ratio.toFixed(2)
      const mark = row.missing ? `缺少 ${row.missing}` : row.pass ? '✓' : row.informational ? '· 提示' : '✗'
      console.log(`  ${padEnd(row.label, 28)}${padEnd(ratio, 10)}${padEnd(row.min.toFixed(1), 8)}${mark}`)
    }
  }
  if (result.notes.length > 0) {
    console.log('\n提示（不阻断）：')
    for (const note of result.notes) console.log(`  - ${note}`)
  }
  if (result.failures.length > 0) {
    console.error(`\n✗ 对比度未达标（${result.failures.length} 项）：`)
    for (const failure of result.failures) console.error(`  - ${failure}`)
  } else {
    console.log(`\n✓ 三套方案 × 深/浅共 ${result.groups.length} 组令牌对比度全部达标`)
  }
}

export function main() {
  const cssText = readFileSync(CSS_PATH, 'utf8')
  const tokens = loadSchemeTokens(cssText)
  const parityIssues = checkCascadeParity(cssText)
  const result = evaluateContrast(tokens)
  printReport(result)
  if (parityIssues.length > 0) {
    console.error(`\n✗ 令牌级联规则异常（${parityIssues.length} 项）：`)
    for (const issue of parityIssues) console.error(`  - ${issue}`)
  }
  const ok = result.passed && parityIssues.length === 0
  process.exitCode = ok ? 0 : 1
  return ok
}

function isDirectRun() {
  if (!process.argv[1]) return false
  return resolve(process.argv[1]).toLowerCase() === resolve(fileURLToPath(import.meta.url)).toLowerCase()
}

if (isDirectRun()) main()
