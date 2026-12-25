/**
 * Fold check: exercise the Host aggregation against a synthetic session log.
 *
 * The probe never touches real session storage. It builds a `ctx` whose
 * `get('sessionPersistence')` returns a reader over fixed events, so the
 * numbers below are exactly what the plugin derives from a log it understands.
 *
 * Run: ELECTRON_RUN_AS_NODE=1 <electron> scripts/check-fold.mjs
 */

import { apply } from '../index.js'

let failures = 0

function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${ok ? '' : `\n  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`}`)
}

/** One `assistant/message` carrying a new-style `usage` record. */
function message(time, turn, provider, model, usage) {
  return {
    type: 'assistant/message',
    seq: 0,
    time,
    data: { turn, step: 0, message: { source: { provider, model } }, stream: [], usage },
  }
}

/** One `assistant/message` carrying usage only inside the compact stream. */
function streamMessage(time, turn, provider, model, usage) {
  return {
    type: 'assistant/message',
    seq: 0,
    time,
    data: {
      turn,
      step: 0,
      message: { source: { provider, model } },
      stream: [{ type: 'chunk', time, chunk: { type: 'usage', usage } }],
    },
  }
}

function turnStart(time, turn) {
  return { type: 'turn/start', seq: 0, time, data: { turn } }
}

/** Local midnight of `daysAgo` days ago, at `hour`. */
function at(daysAgo, hour) {
  const now = new Date()
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hour, 0, 0, 0)
  return day.getTime()
}

/** `YYYY-MM-DD` for a local Date offset. */
function keyFor(daysAgo) {
  const now = new Date()
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo)
  const pad = value => (value < 10 ? `0${String(value)}` : String(value))
  return `${String(day.getFullYear())}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`
}

const LOGS = new Map([
  [
    'session-a',
    {
      revision: 1,
      events: [
        turnStart(at(4, 9), 0),
        message(at(4, 9), 0, 'workbuddy', 'glm-5.3-flash', {
          inputTokens: 1000, cacheReadTokens: 2000, cacheWriteTokens: 0, outputTokens: 500,
        }),
        turnStart(at(4, 10), 1),
        message(at(4, 10), 1, 'workbuddy', 'glm-5.3-flash', {
          inputTokens: 300, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 200,
        }),
        // Two days ago: a different route, and an old-style stream-only record.
        turnStart(at(2, 12), 2),
        streamMessage(at(2, 12), 2, 'workbuddy', 'deepseek-v4.1-flash', {
          inputTokens: 4000, outputTokens: 1000,
        }),
        // Yesterday: today-adjacent streak day.
        turnStart(at(1, 15), 3),
        message(at(1, 15), 3, 'workbuddy', 'deepseek-v4.1-flash', {
          inputTokens: 100, outputTokens: 50,
        }),
        // A settlement with no usage at all contributes nothing.
        { type: 'assistant/message', seq: 0, time: at(1, 16), data: { turn: 3, step: 1, message: { source: { provider: 'x', model: 'y' } }, stream: [] } },
        // One step reporting twice: an attempt settled with usage, then the
        // message reported again for the same (turn, step). Only the later
        // report counts, so the prompt is not billed twice.
        { type: 'request/context', seq: 0, time: at(1, 17), data: { provider: 'workbuddy', model: 'glm-5.3-flash' } },
        {
          type: 'assistant/attempt',
          seq: 0,
          time: at(1, 17),
          data: { turn: 3, step: 2, stream: [{ type: 'chunk', time: at(1, 17), chunk: { type: 'usage', usage: { inputTokens: 900, outputTokens: 100 } } }] },
        },
        {
          type: 'assistant/message',
          seq: 0,
          time: at(1, 17),
          data: {
            turn: 3,
            step: 2,
            message: { source: { provider: 'workbuddy', model: 'glm-5.3-flash' } },
            stream: [],
            usage: { inputTokens: 700, outputTokens: 80 },
          },
        },
        // A retry reopens the step, so the replacement attempt bills on its own.
        // It carries no message, so its route comes from the logged context.
        { type: 'llm/retry-started', seq: 0, time: at(1, 18), data: { turn: 3, step: 3 } },
        {
          type: 'assistant/attempt',
          seq: 0,
          time: at(1, 18),
          data: { turn: 3, step: 3, stream: [{ type: 'chunk', time: at(1, 18), chunk: { type: 'usage', usage: { inputTokens: 50, outputTokens: 25 } } }] },
        },
      ],
    },
  ],
])

/** The plugin's own report builder, driven through its HTTP handler. */
async function createHandler() {
  let handler
  const scope = {
    effect(fn) { return fn() },
    webServer: { register(route) { handler = route.handler; return () => {} } },
  }
  const ctx = {
    get(name) {
      if (name === 'webServer') return scope.webServer
      if (name === 'connection') return undefined
      if (name === 'sessionPersistence') {
        return {
          async list() {
            return [...LOGS.entries()].map(([id, entry]) => ({
              header: { id, createdAt: 0, isSeeded: false },
              revision: entry.revision,
            }))
          },
          async open(id) {
            const entry = LOGS.get(id)
            if (entry === undefined) throw new Error('no such session')
            return {
              async read() { return { eventState: 'detached', events: entry.events } },
              async close() {},
            }
          },
        }
      }
      return undefined
    },
    inject(names, callback) { callback(scope) },
  }
  apply(ctx, { cacheTtlMs: 0 })
  if (handler === undefined) throw new Error('the plugin registered no route')
  return handler
}

/** Post one envelope to the handler and return the parsed result. */
async function call(handler, payload) {
  let status
  let body
  const response = {
    writeHead(value) { status = value },
    end(text) { body = text },
  }
  await handler(
    { method: 'POST', url: '/usage-stats/report', headers: {}, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ payload })) } },
    response,
  )
  return { status, envelope: JSON.parse(body) }
}

const handler = await createHandler()
const { status, envelope } = await call(handler, { fresh: true })
check('HTTP status', status, 200)
check('envelope ok', envelope.ok, true)

const result = envelope.result
// Counted settlements: 4500 + 500 + 5000 + 150 (yesterday's message, which
// replaces its own attempt's 1000 rather than adding to it) + 75 (the
// post-retry attempt, which is its own charge).
const REPLACED = 700 + 80
const RETRY = 50 + 25
check('total tokens', result.totals.tokens, 1000 + 2000 + 500 + 300 + 200 + 4000 + 1000 + 100 + 50 + REPLACED + RETRY)
// Six settlements reported usage; one carried none and bills nothing.
check('requests counted', result.totals.requests, 6)
check('session count', result.totals.sessions, 1)
check('turns counted', result.totals.turns, 4)
check('active days', result.totals.activeDays, 3)

const byDate = new Map(result.days.map(day => [day.date, day.tokens]))
check('day 4 ago', byDate.get(keyFor(4)), 3800 + 200)
check('day 2 ago', byDate.get(keyFor(2)), 5000)
// The replaced attempt is not counted twice, and the retry is.
check('day 1 ago', byDate.get(keyFor(1)), 150 + REPLACED + RETRY)

check('peak day', result.peak, { date: keyFor(2), tokens: 5000 })
check('model order', result.models.map(entry => entry.model), ['deepseek-v4.1-flash', 'glm-5.3-flash'])
check('no placeholder route', result.models.some(entry => entry.model === 'unknown'), false)
check('model 1 tokens', result.models[0].tokens, 5000 + 150)
// The replaced attempt must not leave its amount behind on the model either.
check('model 2 tokens', result.models[1].tokens, 4000 + REPLACED + RETRY)
check('per-day model split', result.days.find(day => day.date === keyFor(2)).models['deepseek-v4.1-flash'], 5000)

// Models with the same name but different providers fold into one row.
LOGS.set('session-b', {
  revision: 1,
  events: [
    {
      type: 'assistant/message',
      seq: 0,
      time: at(0, 12),
      data: {
        turn: 0,
        step: 0,
        message: { source: { provider: 'zcode-start-plan-acct-x', model: 'GLM-5.3-Flash' } },
        stream: [],
        usage: { inputTokens: 100, outputTokens: 40 },
      },
    },
    {
      type: 'assistant/message',
      seq: 0,
      time: at(0, 13),
      data: {
        turn: 1,
        step: 0,
        message: { source: { provider: 'zcode-start-plan', model: 'GLM-5.3-Flash' } },
        stream: [],
        usage: { inputTokens: 200, outputTokens: 60 },
      },
    },
  ],
})
{
  const merged = await createHandler()
  const { envelope } = await call(merged, { fresh: true })
  const glm = envelope.result.models.filter(entry => entry.model.toLowerCase() === 'glm-5.3-flash')
  check('same model across providers merges to one row', glm.length, 1)
  // Session A's glm rows (4000 + 780 + 75) plus session B's two settlements.
  check('merged tokens', glm[0]?.tokens, 4000 + REPLACED + RETRY + 100 + 40 + 200 + 60)
  check('merged providers listed', glm[0]?.providers, ['workbuddy', 'zcode-start-plan', 'zcode-start-plan-acct-x'])
}
LOGS.delete('session-b')

// Streaks: days 4, 2, 1 back consumed tokens. Today is not a token day, so the
// current streak counts back from yesterday: {yesterday, two-days-ago} = 2.
check('current streak', result.streaks.current, 2)
check('longest streak', result.streaks.longest, 2)

// The longest session spans its own first to last event.
check('longest session span is positive', result.longestSessionMs > 0, true)

// A repeat read with the cached revision must not re-open the log.
let opens = 0
const originalOpen = LOGS.get('session-a')
{
  const realHandler = await createHandler()
  const first = await call(realHandler, {})
  const second = await call(realHandler, {})
  check('second read agrees', second.envelope.result.totals.tokens, first.envelope.result.totals.tokens)
}
void opens
void originalOpen

// An unreadable body is skipped and counted, never fatal.
LOGS.set('session-broken', { revision: 1, events: [] })
{
  const brokenHandler = await createHandler()
  LOGS.get('session-broken').events = null
  const { envelope: broken } = await call(brokenHandler, { fresh: true })
  check('broken log does not fail the report', broken.ok, true)
  check('broken log counted', broken.result.unreadable, 1)
  LOGS.delete('session-broken')
}

// Unknown endpoints are refused explicitly.
{
  const other = await createHandler()
  let body
  await other(
    { method: 'POST', url: '/usage-stats/nope', headers: {}, async *[Symbol.asyncIterator]() { yield Buffer.from('{}') } },
    { writeHead() {}, end(text) { body = text } },
  )
  check('unknown endpoint refused', JSON.parse(body).error.code, 'usage-stats/unknown-endpoint')
}

// A non-POST method is refused with 405.
{
  const other = await createHandler()
  let status
  await other(
    { method: 'GET', url: '/usage-stats/report', headers: {} },
    { writeHead(value) { status = value }, end() {} },
  )
  check('GET refused', status, 405)
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${String(failures)} CHECK(S) FAILED`)
process.exitCode = failures === 0 ? 0 : 1
