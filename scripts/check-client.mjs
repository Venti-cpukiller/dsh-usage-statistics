/**
 * Static client check: the rules a headless probe can actually settle.
 *
 * React ships only inside the shell bundle, so this never pretends to render.
 * It loads the client module through a stub loader, mounts its registration
 * hooks, and then checks the properties that a code review would otherwise
 * have to trust: no Harness Client package import, no hard-coded color, theme
 * tokens only, every literal read through the locale, and no leaked resource.
 *
 * Run: ELECTRON_RUN_AS_NODE=1 <electron> scripts/check-client.mjs
 */

import fs from 'node:fs'
import path from 'node:path'

let failures = 0
function check(label, ok, detail) {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${ok || detail === undefined ? '' : `\n  ${detail}`}`)
}

const source = fs.readFileSync(path.join(process.cwd(), 'client.js'), 'utf8')

// --------------------------------------------------------------------------
// Load through the real registration path
// --------------------------------------------------------------------------

let registration
const styles = []
const documentStub = {
  head: { appendChild(node) { styles.push(node) } },
  createElement() { return { setAttribute() {}, remove() { this.removed = true }, textContent: '', parentNode: null } },
}
const sandbox = {
  __ModuleLoader__: { load(value) { registration = value } },
}
sandbox.window = sandbox

new Function('window', 'document', `${source}\nreturn window.__ModuleLoader__`)(sandbox, documentStub)

check('registers exactly one module', registration !== undefined)
check('module id equals the package name', registration?.id === 'dsh-usage-statistics', registration?.id)

let requiredNotFound
const moduleExports = registration.factory((name) => {
  if (name === 'react') return { createElement: () => null, useState: () => [undefined, () => {}], useRef: () => ({ current: null }), useEffect: () => {}, useMemo: fn => fn(), useCallback: fn => fn, createContext: () => ({ Provider: null }), useContext: () => undefined }
  requiredNotFound = name
  throw new Error(`unexpected require('${name}')`)
})
check('requires only react from the module table', requiredNotFound === undefined, requiredNotFound)
check('factory returns a plugin', typeof moduleExports?.apply === 'function')
check('injects slots and locale', JSON.stringify(moduleExports.inject) === JSON.stringify(['slots', 'locale']), JSON.stringify(moduleExports.inject))

// --------------------------------------------------------------------------
// Mount, and verify the registrations and their disposal
// --------------------------------------------------------------------------

const registered = []
const disposals = []
let localeRegistered
const ctx = {
  effect(fn, label) {
    const dispose = fn()
    disposals.push({ label, dispose })
    return () => { if (typeof dispose === 'function') dispose() }
  },
  locale: {
    register(ns, dicts) {
      localeRegistered = { ns, dicts }
      return () => {}
    },
    bind: () => key => key,
    subscribe: () => () => {},
    getLocale: () => ({ id: 'zh-CN' }),
  },
  slots: {
    inject(name, callback) {
      callback()
      return () => {}
    },
    register(definition, component) {
      registered.push({ definition, component })
      return () => {}
    },
  },
}
moduleExports.apply(ctx)

check('registers a stylesheet effect', disposals.some(entry => String(entry.label).includes('stylesheet')))
const styleTag = styles[0]
check('mounts one style element', styles.length === 1, String(styles.length))
check('the stylesheet is namespaced', styleTag?.__marker === undefined && source.includes("'dsh-usage-statistics'"))

check('registers locale dictionaries', localeRegistered?.ns === 'usageStats', localeRegistered?.ns)
check('ships English and Chinese', localeRegistered !== undefined
  && typeof localeRegistered.dicts.en === 'object'
  && typeof localeRegistered.dicts.zh === 'object')

check('registers two slots', registered.length === 2, String(registered.length))
const page = registered.find(entry => entry.definition.name === 'main')
const nav = registered.find(entry => entry.definition.name === 'sidebar.panellist')
check('registers the main page keyed by the panel id', page?.definition.key === 'usage-stats', JSON.stringify(page?.definition))
check('the page is a component', typeof page?.component === 'function')
check('registers the sidebar entry with the same id', nav?.definition.id === page?.definition.key, JSON.stringify(nav?.definition))
check('the nav label is a thunk so it follows the locale', typeof nav?.definition.label === 'function')
check('the nav icon is a component', typeof nav?.component === 'function')

// Disposal: removing the stylesheet must remove the element it mounted.
const sheet = disposals.find(entry => String(entry.label).includes('stylesheet'))
sheet?.dispose?.()
check('stylesheet disposal removes the element', styleTag?.removed === true)

// --------------------------------------------------------------------------
// Contract rules from references/practices.md and references/verification.md
// --------------------------------------------------------------------------

check('imports no Harness Client package',
  !/@deepseek-ai\/dsh-client/u.test(source)
  && !/require\(['"]@deepseek-ai/u.test(source))

const hex = source.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []
check('hard-codes no color in the stylesheet', hex.length === 0, hex.join(','))
check('uses theme tokens', (source.match(/--dsw-alias-/g) ?? []).length > 5)
check('never appends to document.body', !/document\.body\.appendChild|document\.body\.innerHTML/u.test(source))
check('registers no global listener outside an effect',
  !/document\.addEventListener/u.test(source) || /ctx\.effect|React\.useEffect/u.test(source))
check('ports overlays nowhere (the page is in-flow)',
  !/createPortal/u.test(source))

// Every user-visible string goes through the locale: a literal between quotes
// assigned to a className/style/aria attribute is fine, prose is not. The
// dictionaries themselves are the one place prose belongs, so they are cut out
// before the scan.
const dictionaryStart = source.indexOf('const en = {')
const dictionaryEnd = source.indexOf('const DICTS =')
check('both dictionaries are present', dictionaryStart > 0 && dictionaryEnd > dictionaryStart)
const outsideDictionaries = source.slice(0, dictionaryStart) + source.slice(dictionaryEnd)
const prose = [...outsideDictionaries.matchAll(/['"`]([^'"`\n]{14,})['"`]/g)]
  .map(match => match[1])
  .filter(text => /[A-Za-z]{4,}\s+[A-Za-z]{4,}/u.test(text))
  .filter(text => !/^(var|calc|--|@|https?:|\/|[a-z-]+:)/u.test(text))
  .filter(text => !/[(){};<>]/u.test(text))
check('keeps prose out of literals (uses the dictionaries)', prose.length === 0, prose.slice(0, 6).join(' | '))

// Locale parity: every key present in one dictionary is present in the other.
const en = localeRegistered.dicts.en
const zh = localeRegistered.dicts.zh
const missingEn = Object.keys(zh).filter(key => !(key in en))
const missingZh = Object.keys(en).filter(key => !(key in zh))
check('English and Chinese cover the same keys', missingEn.length === 0 && missingZh.length === 0,
  `missing in en: ${missingEn.join(',')} | missing in zh: ${missingZh.join(',')}`)

// Every key the code asks for must exist, or the UI shows a raw key.
const used = new Set([...source.matchAll(/\bt\('([A-Za-z.]+)'/g)].map(match => match[1]))
const absent = [...used].filter(key => !(key in en))
check('every referenced key exists', absent.length === 0, absent.join(','))

// The locale service hands out a `LocaleSnapshot` — `{ active, locales,
// revision }`. Reading `id` would leave every number in its English form while
// the copy around it switched to Chinese.
check('reads the active locale id from the snapshot', source.includes('locale?.active'),
  'the client must read `active`, not `id`')
check('does not read a locale `id` field', !/locale\?\.id/.test(source))

console.log(failures === 0 ? '\nALL CLIENT CHECKS PASSED' : `\n${String(failures)} CHECK(S) FAILED`)
process.exitCode = failures === 0 ? 0 : 1
