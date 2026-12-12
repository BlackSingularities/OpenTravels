// Every text passed to t()/tn() must have an English counterpart, and no counterpart may be left over.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('../frontend/src/', import.meta.url)
const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(f => /\.tsx?$/.test(f) && !/i18n[\\/]/.test(f))
const literal = /'((?:[^'\\\n]|\\.)*)'/g
const unquote = s => s.replace(/\\(.)/g, (_, c) => (c === 'n' ? '\n' : c))

const used = new Map()
for (const file of files) {
  const code = readFileSync(new URL(file.replaceAll('\\', '/'), root), 'utf8')
  for (const call of code.matchAll(/(?<![\w.$])t\(\s*'((?:[^'\\\n]|\\.)*)'/g)) used.set(unquote(call[1]), file)
  for (const call of code.matchAll(/(?<![\w.$])(?:tn|pluralize|plural)\([^,]+,((?:\s*'(?:[^'\\\n]|\\.)*',?){3})/g)) {
    const [one, , many] = [...call[1].matchAll(literal)].map(m => unquote(m[1]))
    used.set(one, file)
    used.set(many, file)
  }
}
const catalogue = readFileSync(new URL('i18n/en.ts', root), 'utf8')
const known = new Set([...catalogue.matchAll(/^ {2}'((?:[^'\\\n]|\\.)*)':/gm)].map(m => unquote(m[1])))

const missing = [...used].filter(([text]) => !known.has(text))
// Stored values and messages from the server reach t() through variables, so they are marked in the catalogue.
const server = Math.min(...['// data', '// server'].map(mark => catalogue.indexOf(mark)).filter(at => at >= 0))
const own = catalogue.slice(0, server)
const unused = [...own.matchAll(/^ {2}'((?:[^'\\\n]|\\.)*)':/gm)].map(m => unquote(m[1])).filter(text => !used.has(text))

for (const [text, file] of missing) console.error(`brak tłumaczenia: ${file}: ${text}`)
for (const text of unused) console.error(`nieużywane tłumaczenie: ${text}`)
if (process.argv.includes('--list')) console.log(JSON.stringify(missing.map(([text]) => text), null, 1))
console.log(`${used.size} tekstów, brakuje ${missing.length}, zbędnych ${unused.length}`)
process.exit(missing.length || unused.length ? 1 : 0)
