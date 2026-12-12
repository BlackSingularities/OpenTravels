// Exports frontend/src/config/entityFields.ts (the single source of truth for which fields
// exist, their Polish labels, option lists and which ones the server derives) to
// backend/app/data/entity_schema.json, so every AI prompt on the backend describes
// exactly the same shape as the forms. Run after changing entityFields.ts or constants.ts:
//
//   node tools/gen_entity_schema.mjs
//
// backend/tests/test_app_schema.py fails when the JSON is older than the TS sources.
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(join(root, 'frontend', 'package.json'))
const ts = require('typescript')

const cfg = join(root, 'frontend', 'src', 'config')
const sources = ['constants.ts', 'entityFields.ts']
const out = mkdtempSync(join(tmpdir(), 'entity-schema-'))
const hash = createHash('sha256')
try {
  // The backend always gets the Polish texts.
  writeFileSync(join(out, 'i18n.mjs'), 'export const t = text => text\n')
  for (const name of sources) {
    const src = readFileSync(join(cfg, name), 'utf8')
    hash.update(src.replace(/\r\n/g, '\n'))
    const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
    writeFileSync(join(out, name.replace(/\.ts$/, '.mjs')), js.replace(/from '\.\/constants'/g, "from './constants.mjs'").replace(/from '\.\.\/i18n'/g, "from './i18n.mjs'"))
  }
  const ef = await import(pathToFileURL(join(out, 'entityFields.mjs')).href)
  const constants = await import(pathToFileURL(join(out, 'constants.mjs')).href)

  // `when` predicates are functions — describe the two that exist instead of dropping them
  const describeWhen = fn => {
    if (!fn) return undefined
    const purchase = fn({ kind: 'purchase' })
    const activity = fn({ kind: 'activity' })
    if (purchase && !activity) return 'kind == "purchase"'
    if (activity && !purchase) return 'kind != "purchase"'
    return String(fn)
  }
  const field = f => {
    const o = { key: f.key, label: f.label, kind: f.kind }
    if (f.group) o.group = f.group
    if (f.options?.length) o.options = [...f.options]
    if (f.derived) o.derived = true
    if (f.placeholder) o.hint = f.placeholder
    const w = describeWhen(f.when)
    if (w) o.onlyWhen = w
    if (f.itemFields) o.itemFields = f.itemFields.map(field)
    return o
  }
  const schema = {
    generatedFrom: 'frontend/src/config/entityFields.ts + constants.ts',
    sourceHash: hash.digest('hex'),
    sections: Object.fromEntries(Object.entries(ef.SECTION_FIELDS).map(([name, defs]) => [
      name, { label: ef.SECTION_LABELS[name], fields: defs.map(field) },
    ])),
    enums: {
      currencies: constants.CURRENCIES,
      activityCategories: constants.ACTIVITY_CATEGORIES,
      purchaseCategories: constants.PURCHASE_CATEGORIES,
      paymentMethods: constants.PAYMENT_METHODS,
      transportTypes: constants.CANONICAL_TRANSPORT_TYPES,
      transportTypeLabels: constants.TRANSPORT_TYPE_LABELS,
      attractionSubcategories: constants.ATTRACTION_SUBCATEGORY_LABELS,
    },
  }
  const target = join(root, 'backend', 'app', 'data', 'entity_schema.json')
  writeFileSync(target, JSON.stringify(schema, null, 1) + '\n')
  console.log(`wrote ${target}: ${Object.keys(schema.sections).length} sections`)
} finally {
  rmSync(out, { recursive: true, force: true })
}
