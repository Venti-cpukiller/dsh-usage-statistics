/**
 * Host half of the usage statistics page.
 *
 * Two jobs:
 *
 * 1. Fold every stored session log into per-day and per-model token totals.
 *    Each durable `assistant/message` (and each settlement-only
 *    `assistant/attempt`) carries the provider-reported `usage`, so the
 *    figures are exactly what the provider billed rather than an estimate.
 * 2. Serve one JSON report over a Host HTTP route. The browser receives
 *    finished aggregates: it never reads a session log itself, and the day
 *    buckets stay meaningful after paging or compaction because they come
 *    from the complete durable log.
 *
 * Per-session folds are cached by storage revision, so a repeat request over
 * an unchanged library re-reads no log.
 *
 * @module dsh-usage-statistics
 */

/** Cordis plugin name. */
export const name = 'usage-stats'

/** Host route prefix serving the report. */
const CHANNEL = '/usage-stats'

/** How long a finished report is reused before the logs are re-read. */
const DEFAULT_CACHE_TTL_MS = 30_000

/** Concurrent session-log reads while building the report. */
const READ_CONCURRENCY = 3

/** Millisecond length of one civil day, for date arithmetic on UTC keys. */
const DAY_MS = 86_400_000

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/**
 * Validate the plugin config.
 *
 * A malformed value rejects the row instead of silently falling back, because
 * a wrong cache lifetime is invisible once the page renders.
 *
 * @param raw - the row's `config` object (may be absent).
 * @returns the normalized configuration.
 */
export function normalizeConfig(raw) {
  const config = raw === undefined || raw === null ? {} : raw
  if (typeof config !== 'object' || Array.isArray(config)) {
    throw new TypeError('usage-stats: config must be an object')
  }
  const ttl = config.cacheTtlMs === undefined ? DEFAULT_CACHE_TTL_MS : config.cacheTtlMs
  if (typeof ttl !== 'number' || !Number.isFinite(ttl) || ttl < 0) {
    throw new TypeError('usage-stats: cacheTtlMs must be a non-negative number')
  }
  return { cacheTtlMs: ttl }
}

// ---------------------------------------------------------------------------
// Date keys
// ---------------------------------------------------------------------------
//
// Days are civil days in the Host's local time zone, because the page answers
// "what did this day cost" for the person reading it, not for UTC.

function pad(value) {
  return value < 10 ? `0${String(value)}` : String(value)
}

/** `YYYY-MM-DD` for one epoch-millisecond instant, in the Host time zone. */
function localDayKey(time) {
  const date = new Date(time)
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** UTC midnight of a day key, used only for calendar arithmetic. */
function dayKeyToUtc(key) {
  const [year, month, day] = key.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

/** Shift one day key by `delta` days. */
function shiftDayKey(key, delta) {
  const date = new Date(dayKeyToUtc(key) + delta * DAY_MS)
  return `${String(date.getUTCFullYear())}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

// ---------------------------------------------------------------------------
// Token folding
// ---------------------------------------------------------------------------

/** A finite non-negative count, or 0. */
function count(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
}

/** Whether a value looks like the LLM `TokenUsage` record. */
function isUsage(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Buckets the contract keeps disjoint; the page totals all of them. */
function usageTokens(usage) {
  return count(usage.inputTokens)
    + count(usage.cacheReadTokens)
    + count(usage.cacheWriteTokens)
    + count(usage.outputTokens)
}

/**
 * The usage one committed model settlement reports.
 *
 * Newer logs carry `data.usage` on `assistant/message`. Older logs embedded
 * the same sample only in the compact stream, so the last `usage` chunk is
 * read as a fallback — the same source the token meter uses.
 *
 * @param event - an `assistant/message` or `assistant/attempt` event.
 * @returns the usage record, or undefined.
 */
function usageOf(event) {
  const data = event.data
  if (data === undefined || data === null) return undefined
  if (isUsage(data.usage)) return data.usage
  const stream = data.stream
  if (!Array.isArray(stream)) return undefined
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index]
    if (record === null || typeof record !== 'object') continue
    const chunk = record.type === 'chunk' ? record.chunk : undefined
    if (chunk !== null && typeof chunk === 'object' && chunk.type === 'usage' && isUsage(chunk.usage)) {
      return chunk.usage
    }
  }
  return undefined
}

/**
 * Provider/model route of one settlement.
 *
 * An `assistant/message` names its route on the message source. An
 * `assistant/attempt` commits no message, so it carries no source and its
 * route comes from the `request/context` the log records for the request that
 * produced it. Without that fallback an attempt would be attributed to a
 * placeholder model and split one model's usage into two rows.
 *
 * The report groups by MODEL, not by the exact route. A provider id can
 * change shape across restarts and configurations (an account pool turned
 * `zcode-start-plan` into `zcode-start-plan-<account>`), which would present
 * one model as two rows; the model id is the stable identity the reader
 * knows, and the providers that served it are kept for the tooltip.
 *
 * @param event - the settlement event.
 * @param context - the route in force, read from the latest `request/context`.
 * @returns the route key plus its provider and model.
 */
function routeOf(event, context) {
  const source = event.data?.message?.source
  const provider = pick(source?.provider) ?? pick(context?.provider) ?? 'unknown'
  const model = pick(source?.model) ?? pick(context?.model) ?? 'unknown'
  return { key: model, provider, model }
}

/** A non-empty string, or undefined. */
function pick(value) {
  return typeof value === 'string' && value !== '' ? value : undefined
}

/**
 * Fold one session's complete event log.
 *
 * One step can report usage twice. A failed or retried attempt commits an
 * `assistant/attempt` carrying the usage it settled with, and the step's
 * `assistant/message` may then report again; both describe the same step, so
 * adding them bills the prompt twice. `llm/retry-started` closes the slot: an
 * attempt settlement after it belongs to the replacement attempt and is its
 * own charge. The rule mirrors the token meter's fold, which the host's own
 * per-session total already follows, so the two never disagree.
 *
 * @param events - the session's validated log.
 * @returns per-day and per-model token totals plus the session's wall span.
 */
function foldEvents(events) {
  let firstTime
  let lastTime
  let tokens = 0
  let requests = 0
  const turns = new Set()
  /** day key → model id → tokens. */
  const days = new Map()
  /** case-folded model id → { model, providers:Set, tokens, requests }. */
  const models = new Map()
  /** The step whose usage is already counted, until a retry reopens it. */
  let counted
  /** The route in force, read from the latest `request/context`. */
  let context

  /** Remove one previously counted settlement from every total. */
  const uncharge = (entry) => {
    tokens -= entry.amount
    requests -= 1
    const dayBucket = days.get(entry.day)
    if (dayBucket !== undefined) {
      const left = (dayBucket.get(entry.model) ?? 0) - entry.amount
      if (left > 0) dayBucket.set(entry.model, left)
      else dayBucket.delete(entry.model)
    }
    const model = models.get(entry.folded)
    if (model !== undefined) {
      model.tokens -= entry.amount
      model.requests -= 1
      if (model.tokens <= 0 || model.requests <= 0) models.delete(entry.folded)
    }
  }

  /** Add one counted settlement to every total. */
  const charge = (entry) => {
    tokens += entry.amount
    requests += 1
    let dayBucket = days.get(entry.day)
    if (dayBucket === undefined) {
      dayBucket = new Map()
      days.set(entry.day, dayBucket)
    }
    dayBucket.set(entry.model, (dayBucket.get(entry.model) ?? 0) + entry.amount)

    const model = models.get(entry.folded)
    if (model === undefined) {
      models.set(entry.folded, {
        model: entry.model,
        providers: new Set([entry.provider]),
        tokens: entry.amount,
        requests: 1,
      })
    } else {
      model.tokens += entry.amount
      model.requests += 1
      model.providers.add(entry.provider)
    }
  }

  for (const event of events) {
    const time = typeof event.time === 'number' ? event.time : undefined
    if (time !== undefined) {
      if (firstTime === undefined || time < firstTime) firstTime = time
      if (lastTime === undefined || time > lastTime) lastTime = time
    }
    if (event.type === 'turn/start' && typeof event.data?.turn === 'number') turns.add(event.data.turn)
    if (event.type === 'request/context') {
      const provider = pick(event.data?.provider)
      const model = pick(event.data?.model)
      if (provider !== undefined || model !== undefined) context = { provider, model }
      continue
    }

    if (event.type === 'llm/retry-started') {
      counted = undefined
      continue
    }
    if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') continue

    const usage = usageOf(event)
    if (usage === undefined) continue
    const amount = usageTokens(usage)
    if (amount === 0) continue

    const route = routeOf(event, context)
    const stamp = `${String(event.data?.turn)}:${String(event.data?.step)}`
    const entry = {
      amount,
      day: localDayKey(time ?? Date.now()),
      folded: route.key.toLowerCase(),
      provider: route.provider,
      model: route.model,
    }
    if (counted !== undefined && counted.stamp === stamp) uncharge(counted.entry)
    charge(entry)
    counted = { stamp, entry }
  }

  return { tokens, requests, turns: turns.size, days, models, firstTime, lastTime }
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

/** Streak lengths over the set of days that consumed tokens. */
function streaksOf(dayKeys, today) {
  const unique = [...new Set(dayKeys)].sort()
  let longest = 0
  let run = 0
  let previous
  for (const key of unique) {
    run = previous !== undefined && shiftDayKey(previous, 1) === key ? run + 1 : 1
    if (run > longest) longest = run
    previous = key
  }

  const known = new Set(unique)
  let cursor = known.has(today) ? today : shiftDayKey(today, -1)
  let current = 0
  while (known.has(cursor)) {
    current += 1
    cursor = shiftDayKey(cursor, -1)
  }
  return { current, longest }
}

/**
 * Fold a bounded number of items with bounded concurrency.
 * @param items - work items.
 * @param limit - maximum operations in flight.
 * @param operation - per-item work.
 */
async function forEachLimited(items, limit, operation) {
  let cursor = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = cursor++
      if (index >= items.length) return
      await operation(items[index])
    }
  })
  await Promise.all(workers)
}

/** The report served to the browser. */
async function buildReport(ctx, cache) {
  const today = localDayKey(Date.now())
  const empty = { tokens: 0, requests: 0, turns: 0, sessions: 0, activeDays: 0 }
  const persistence = ctx.get('sessionPersistence')
  if (persistence === undefined) {
    return {
      generatedAt: Date.now(),
      today,
      reason: 'no-persistence',
      days: [],
      models: [],
      totals: empty,
      peak: null,
      streaks: { current: 0, longest: 0 },
      longestSessionMs: 0,
      unreadable: 0,
    }
  }

  const listed = await persistence.list()
  /** day key → route key → tokens. */
  const dayMap = new Map()
  /** route key → { provider, model, tokens, requests }. */
  const modelMap = new Map()
  let tokens = 0
  let requests = 0
  let turns = 0
  let sessions = 0
  let unreadable = 0
  let longestSessionMs = 0

  await forEachLimited(listed, READ_CONCURRENCY, async (snapshot) => {
    const id = snapshot.header.id
    const revision = String(snapshot.revision)
    const remembered = cache.bySession.get(id)
    let fold = remembered !== undefined && remembered.revision === revision ? remembered.fold : undefined
    if (fold === undefined) {
      try {
        const handle = await persistence.open(id, 'read')
        try {
          fold = foldEvents((await handle.read()).events)
        } finally {
          await handle.close()
        }
      } catch {
        // A body that cannot be read (a format requiring migration, a
        // concurrent writer) contributes nothing rather than failing the
        // whole report; the count tells the page something was skipped.
        unreadable += 1
        return
      }
      cache.bySession.set(id, { revision, fold })
    }

    if (fold.tokens > 0) sessions += 1
    tokens += fold.tokens
    requests += fold.requests
    turns += fold.turns

    if (fold.firstTime !== undefined && fold.lastTime !== undefined) {
      const span = fold.lastTime - fold.firstTime
      if (span > longestSessionMs) longestSessionMs = span
    }

    for (const [day, bucket] of fold.days) {
      let local = dayMap.get(day)
      if (local === undefined) {
        local = new Map()
        dayMap.set(day, local)
      }
      for (const [model, amount] of bucket) local.set(model, (local.get(model) ?? 0) + amount)
    }
    for (const [folded, entry] of fold.models) {
      const known = modelMap.get(folded)
      if (known === undefined) {
        modelMap.set(folded, {
          model: entry.model,
          providers: new Set(entry.providers),
          tokens: entry.tokens,
          requests: entry.requests,
        })
      } else {
        known.tokens += entry.tokens
        known.requests += entry.requests
        for (const provider of entry.providers) known.providers.add(provider)
      }
    }
  })

  const days = [...dayMap.entries()]
    .map(([date, bucket]) => {
      let dayTokens = 0
      const models = {}
      for (const [model, amount] of bucket) {
        dayTokens += amount
        models[model] = amount
      }
      return { date, tokens: dayTokens, models }
    })
    .sort((left, right) => (left.date < right.date ? -1 : left.date > right.date ? 1 : 0))

  let peak = null
  for (const day of days) {
    if (peak === null || day.tokens > peak.tokens) peak = { date: day.date, tokens: day.tokens }
  }

  const models = [...modelMap.entries()]
    .map(([key, entry]) => ({
      key,
      model: entry.model,
      providers: [...entry.providers].sort(),
      tokens: entry.tokens,
      requests: entry.requests,
    }))
    .sort((left, right) => right.tokens - left.tokens)

  return {
    generatedAt: Date.now(),
    today,
    days,
    models,
    totals: { tokens, requests, turns, sessions, activeDays: days.length },
    peak,
    streaks: streaksOf(days.map(day => day.date), today),
    longestSessionMs,
    unreadable,
  }
}

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

/** Content type every request and response uses. */
const JSON_TYPE = 'application/json; charset=utf-8'

/**
 * Read one bounded JSON request body.
 * @param request - the HTTP request.
 * @param limit - maximum accepted bytes.
 * @returns the parsed body, or undefined when empty.
 */
async function readJson(request, limit = 1024 * 1024) {
  const chunks = []
  let total = 0
  for await (const chunk of request) {
    total += chunk.length
    if (total > limit) throw new Error('request body is too large')
    chunks.push(chunk)
  }
  if (total === 0) return undefined
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

/** Write one JSON response. */
function sendJson(response, status, value) {
  const body = JSON.stringify(value)
  response.writeHead(status, {
    'content-type': JSON_TYPE,
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  response.end(body)
}

// ---------------------------------------------------------------------------
// Plugin body
// ---------------------------------------------------------------------------

/**
 * Register the report route.
 * @param ctx - Host plugin context.
 * @param rawConfig - the row's config object.
 */
export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig)
  const cache = { bySession: new Map(), report: undefined, reportAt: 0 }

  ctx.inject(['webServer'], (scope) => {
    scope.effect(() => scope.webServer.register({
      kind: 'prefix',
      path: CHANNEL,
      handler: async (request, response) => {
        // The Host's own fence: refuse an untrusted Host/Origin before a byte
        // of the body is read.
        const connection = ctx.get('connection')
        if (connection !== undefined && typeof connection.requestRejection === 'function') {
          let rejection
          try {
            rejection = connection.requestRejection(request)
          } catch {
            rejection = 403
          }
          if (rejection !== undefined && rejection !== null && rejection !== false) {
            response.writeHead(typeof rejection === 'number' ? rejection : 403)
            response.end()
            return
          }
        }

        if (request.method !== 'POST') {
          response.writeHead(405, { allow: 'POST' })
          response.end()
          return
        }

        const pathname = (request.url ?? '').split('?', 1)[0]
        const endpoint = pathname.startsWith(`${CHANNEL}/`)
          ? decodeURIComponent(pathname.slice(CHANNEL.length + 1))
          : ''

        let envelope
        try {
          envelope = await readJson(request)
        } catch (error) {
          sendJson(response, 400, {
            ok: false,
            error: { code: 'transport/body', message: String(error?.message ?? error), details: {} },
          })
          return
        }

        if (endpoint !== 'report') {
          sendJson(response, 200, {
            ok: false,
            error: { code: 'usage-stats/unknown-endpoint', message: `unknown endpoint '${endpoint}'`, details: {} },
          })
          return
        }

        try {
          const fresh = envelope?.payload?.fresh === true
          const now = Date.now()
          if (!fresh && cache.report !== undefined && now - cache.reportAt < config.cacheTtlMs) {
            sendJson(response, 200, { ok: true, result: cache.report })
            return
          }
          const report = await buildReport(ctx, cache)
          cache.report = report
          cache.reportAt = now
          sendJson(response, 200, { ok: true, result: report })
        } catch (error) {
          sendJson(response, 200, {
            ok: false,
            error: {
              code: 'usage-stats/report-failed',
              message: error instanceof Error ? error.message : String(error),
              details: {},
            },
          })
        }
      },
    }), 'usage-stats: report route')
  })
}
