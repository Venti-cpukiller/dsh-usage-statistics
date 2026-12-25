window.__ModuleLoader__.load({
  id: 'dsh-usage-statistics',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'usageStats'
    const PANEL_ID = 'usage-stats'
    const CHANNEL = '/usage-stats'

    // ---------------------------------------------------------------------
    // Locale
    // ---------------------------------------------------------------------

    const en = {
      'nav': 'Usage',
      'title': 'Usage',
      'badge': 'App usage',
      'loading': 'Reading session logs…',
      'failed': 'Could not read the usage report: {message}',
      'retry': 'Retry',
      'refresh': 'Refresh',
      'refreshing': 'Refreshing…',
      'totalTokens': 'Total tokens',
      'peakTokens': 'Peak tokens',
      'longestSession': 'Longest chat',
      'currentStreak': 'Current streak',
      'longestStreak': 'Longest streak',
      'days': '{count} days',
      'activity': 'Token activity',
      'daily': 'Daily',
      'weekly': 'Weekly',
      'cumulative': 'Cumulative',
      'range': 'Time range',
      'last7': 'Last 7 days',
      'last30': 'Last 30 days',
      'trend': 'Daily token trend',
      'models': 'Models',
      'tokensUnit': '{value} tokens',
      'cellNone': '{date}: no tokens',
      'cellDay': '{date}: {value} tokens',
      'cellWeek': 'Week of {date}: {value} tokens',
      'cellCumulative': '{date}: {value} tokens in total',
      'emptyTitle': 'No token usage recorded yet',
      'emptyBody': 'Figures come from the provider-reported usage in this machine\'s saved session logs. Finish one reply and reopen this page.',
      'noPersistence': 'Session storage is not available in this profile, so there is nothing to report.',
      'sessions': '{count} sessions',
      'requests': '{count} requests',
      'activeDays': '{count} active days',
      'note': 'Figures fold the complete saved session logs of this machine by local day. A session still open counts at its current log.',
      'skipped': '{count} log(s) could not be read and are not included.',
      'share': '{percent}% of total',
      'other': 'Other',
      'allModels': 'All models',
      'peakOn': 'on {date}',
      'noSeries': 'No tokens were consumed in this range.',
      'hoverHint': 'Hover a point to read that day.',
      'model': 'Model',
      'refused': 'The Host refused the request.',
      'scaleLess': 'Less',
      'scaleMore': 'More',
    }

    const zh = {
      'nav': '使用统计',
      'title': '使用统计',
      'badge': '应用用量',
      'loading': '正在读取会话日志…',
      'failed': '读取使用统计失败：{message}',
      'retry': '重试',
      'refresh': '刷新',
      'refreshing': '正在刷新…',
      'totalTokens': '累计 Token 数',
      'peakTokens': '峰值 Token 数',
      'longestSession': '最长聊天时长',
      'currentStreak': '当前连续天数',
      'longestStreak': '最长连续天数',
      'days': '{count} 天',
      'activity': 'Token 活动',
      'daily': '每日',
      'weekly': '每周',
      'cumulative': '累计',
      'range': '时间范围',
      'last7': '近 7 日',
      'last30': '近 30 日',
      'trend': '每日 Token 趋势图',
      'models': '模型用量',
      'tokensUnit': '{value} tokens',
      'cellNone': '{date}：无消耗',
      'cellDay': '{date}：{value} tokens',
      'cellWeek': '{date} 当周：{value} tokens',
      'cellCumulative': '{date}：累计 {value} tokens',
      'emptyTitle': '还没有记录到 Token 消耗',
      'emptyBody': '统计来自本机已保存会话日志里模型上报的用量。完成一次回复后重新打开本页即可看到。',
      'noPersistence': '当前配置未挂载会话存储，因此没有可统计的数据。',
      'sessions': '{count} 个会话',
      'requests': '{count} 次请求',
      'activeDays': '{count} 个活跃日',
      'note': '统计按本地日期汇总本机全部已保存的会话日志；仍在打开的会话按其当前日志计入。',
      'skipped': '有 {count} 个日志无法读取，未计入统计。',
      'share': '占 {percent}%',
      'other': '其它',
      'allModels': '全部模型',
      'peakOn': '{date}',
      'noSeries': '该时间范围内没有消耗。',
      'hoverHint': '悬停查看某一天的用量。',
      'model': '模型',
      'refused': 'Host 拒绝了该请求。',
      'scaleLess': '少',
      'scaleMore': '多',
    }

    const DICTS = { en, zh }

    // ---------------------------------------------------------------------
    // Numbers and dates
    // ---------------------------------------------------------------------

    function pad(value) {
      return value < 10 ? `0${String(value)}` : String(value)
    }

    /**
     * Whether the active UI language reads as Chinese.
     *
     * `ctx.locale.getLocale()` returns a `LocaleSnapshot` — `{ active,
     * locales, revision }` — so the active id lives on `active`, not on `id`.
     * Reading the wrong field would silently keep every number in its
     * English form.
     *
     * @param locale - the snapshot from the locale service.
     * @returns true for a Chinese-language UI.
     */
    function isChinese(locale) {
      const active = locale?.active
      return typeof active === 'string' && active.toLowerCase().startsWith('zh')
    }

    /** Large token counts in the host's own compact style. */
    function formatTokens(value, locale) {
      const number = Number.isFinite(value) ? value : 0
      if (isChinese(locale)) {
        if (number >= 1e8) return `${(number / 1e8).toFixed(1)} 亿`
        if (number >= 1e4) return `${(number / 1e4).toFixed(1)} 万`
        return String(Math.round(number))
      }
      if (number >= 1e9) return `${(number / 1e9).toFixed(1)}B`
      if (number >= 1e6) return `${(number / 1e6).toFixed(1)}M`
      if (number >= 1e3) return `${(number / 1e3).toFixed(1)}K`
      return String(Math.round(number))
    }

    /** Exact count with locale grouping. */
    function formatExact(value, locale) {
      const number = Number.isFinite(value) ? Math.round(value) : 0
      return number.toLocaleString(isChinese(locale) ? 'zh-CN' : 'en-US')
    }

    /**
     * `11 小时 39 分钟` / `11h 39m`; spans of a day or more lead with days so
     * the summary card never ellipsizes a long session.
     */
    function formatDuration(ms, locale) {
      if (!Number.isFinite(ms) || ms <= 0) return isChinese(locale) ? '0 分钟' : '0m'
      const totalMinutes = Math.round(ms / 60000)
      const days = Math.floor(totalMinutes / (60 * 24))
      const hours = Math.floor((totalMinutes % (60 * 24)) / 60)
      const minutes = totalMinutes % 60
      if (isChinese(locale)) {
        if (days > 0) return `${String(days)} 天 ${String(hours)} 小时`
        if (hours > 0) return `${String(hours)} 小时 ${String(minutes)} 分钟`
        return `${String(minutes)} 分钟`
      }
      if (days > 0) return `${String(days)}d ${String(hours)}h`
      if (hours > 0) return `${String(hours)}h ${String(minutes)}m`
      return `${String(minutes)}m`
    }

    /** Parse a `YYYY-MM-DD` key into a local midnight Date. */
    function dayKeyDate(key) {
      const parts = String(key).split('-').map(Number)
      return new Date(parts[0], (parts[1] ?? 1) - 1, parts[2] ?? 1)
    }

    /** `YYYY-MM-DD` of one local Date. */
    function dateKey(date) {
      return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    }

    /** A new Date `delta` days away. */
    function addDays(date, delta) {
      return new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta)
    }

    /** Monday of the week containing `date`. */
    function mondayOf(date) {
      const weekday = (date.getDay() + 6) % 7
      return addDays(date, -weekday)
    }

    /** `11月21日` / `Nov 21`. */
    function monthDayLabel(key, locale) {
      const date = dayKeyDate(key)
      if (isChinese(locale)) return `${String(date.getMonth() + 1)}月${String(date.getDate())}日`
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    }

    // ---------------------------------------------------------------------
    // Styles
    // ---------------------------------------------------------------------

    const P = 'us'

    const CSS = `
.${P}-page{
  --us-muted:var(--dsw-alias-label-tertiary,color-mix(in srgb,var(--dsw-alias-label-secondary) 72%,transparent));
  --us-border:var(--dsw-alias-border-l2,var(--dsw-alias-border-l1));
  --us-card:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-layer-1));
  /* Five theme-aware hues. Grey-on-grey opacity ramps were indistinguishable
     once several models stacked up, so series are told apart by hue; each
     token flips with the light/dark theme and is contrast-checked there. */
  --us-c1:var(--dsw-alias-brand-primary);
  --us-c2:var(--dsw-alias-state-success-primary);
  --us-c3:var(--dsw-alias-state-warn-primary);
  --us-c4:var(--dsw-alias-state-idle-primary);
  --us-c5:var(--dsw-alias-state-error-primary);
  box-sizing:border-box;height:100%;overflow-y:auto;padding:28px 32px 48px;
  color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px;
}
.${P}-wrap{max-width:980px;margin:0 auto}
.${P}-head{display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin:0 0 20px}
.${P}-h1{margin:0;color:var(--dsw-alias-label-primary);font-size:20px;font-weight:600;line-height:28px;letter-spacing:-.01em}
.${P}-badge{padding:1px 8px;border-radius:999px;background:var(--us-card);color:var(--us-muted);font-size:11px;line-height:18px}
.${P}-headActions{margin-left:auto;display:flex;align-items:center;gap:8px}
.${P}-button{padding:3px 12px;border:.5px solid var(--us-border);border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer}
.${P}-button:hover:not(:disabled){background:var(--us-card);color:var(--dsw-alias-label-primary)}
.${P}-button:disabled{opacity:.5;cursor:default}

.${P}-stats{display:flex;align-items:stretch;gap:0;padding:18px 8px;border-radius:14px;background:var(--us-card)}
.${P}-stat{flex:1 1 0;min-width:0;padding:0 16px;text-align:center;border-left:.5px solid var(--us-border)}
.${P}-stat:first-child{border-left:0}
.${P}-statValue{display:block;color:var(--dsw-alias-label-primary);font-size:20px;font-weight:600;line-height:28px;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.${P}-statLabel{display:block;margin-top:2px;color:var(--us-muted);font-size:12px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

.${P}-card{margin-top:16px;padding:18px 20px 20px;border-radius:14px;background:var(--us-card)}
.${P}-cardHead{display:flex;align-items:center;gap:12px;margin:0 0 16px}
.${P}-cardTitle{margin:0;color:var(--dsw-alias-label-primary);font-size:13px;font-weight:600;line-height:20px}
.${P}-seg{margin-left:auto;display:inline-flex;align-items:center;gap:2px;padding:2px;border-radius:999px;background:var(--dsw-alias-bg-layer-1,transparent);border:.5px solid var(--us-border)}
.${P}-segButton{padding:2px 12px;border:0;border-radius:999px;background:transparent;color:var(--us-muted);font:inherit;font-size:12px;line-height:18px;cursor:pointer}
.${P}-segButton:hover{color:var(--dsw-alias-label-primary)}
.${P}-segButton[aria-pressed='true']{background:var(--us-card);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-elevation-raise,0 1px 2px rgba(0,0,0,.08))}

.${P}-heat{width:100%}
.${P}-heatMonths{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:3px;margin-bottom:5px;color:var(--us-muted);font-size:11px;line-height:15px;overflow:visible}
.${P}-heatMonth{white-space:nowrap}
.${P}-heatGrid{display:grid;grid-template-rows:repeat(7,13px);grid-auto-flow:column;grid-auto-columns:1fr;gap:3px}
.${P}-cell{width:100%;height:100%;min-height:11px;border-radius:3px;background:color-mix(in srgb,var(--us-muted) 16%,transparent)}
.${P}-cell[data-level='1']{background:color-mix(in srgb,var(--us-c1) 30%,var(--us-card))}
.${P}-cell[data-level='2']{background:color-mix(in srgb,var(--us-c1) 55%,var(--us-card))}
.${P}-cell[data-level='3']{background:color-mix(in srgb,var(--us-c1) 80%,var(--us-card))}
.${P}-cell[data-level='4']{background:var(--us-c1)}
.${P}-cell[data-empty='true']{background:color-mix(in srgb,var(--us-muted) 9%,transparent)}
.${P}-heatFoot{display:flex;align-items:center;justify-content:flex-end;gap:4px;margin-top:10px;color:var(--us-muted);font-size:11px;line-height:15px}
.${P}-heatKey{margin:0 4px}
.${P}-heatFoot .${P}-cell{width:9px;height:9px;min-height:9px;flex:none;border-radius:2px}
.${P}-refreshError{margin-top:16px;padding:8px 12px;border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,transparent);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px}

.${P}-rangeRow{display:flex;align-items:center;gap:12px;margin:22px 0 12px}
.${P}-rangeLabel{margin:0;color:var(--dsw-alias-label-primary);font-size:13px;font-weight:600;line-height:20px}

.${P}-legend{display:flex;align-items:center;flex-wrap:wrap;gap:16px;margin:0 0 10px;color:var(--us-muted);font-size:12px;line-height:18px}
.${P}-legendItem{display:inline-flex;align-items:center;gap:6px}
.${P}-dot{width:8px;height:8px;border-radius:50%;background:var(--us-c1);flex:none}
.${P}-legendItem[data-series='1'] .${P}-dot{background:var(--us-c2)}
.${P}-legendItem[data-series='2'] .${P}-dot{background:var(--us-c3)}
.${P}-legendItem[data-series='3'] .${P}-dot{background:var(--us-c4)}
.${P}-legendItem[data-series='4'] .${P}-dot{background:var(--us-c5)}

.${P}-chart{position:relative;width:100%}
.${P}-chart svg{display:block;width:100%;overflow:visible}
.${P}-grid{stroke:var(--us-border);stroke-width:1;stroke-dasharray:4 5;opacity:.75}
.${P}-axis{fill:var(--us-muted);font-size:11px}
.${P}-guide{stroke:var(--us-border);stroke-width:1}
.${P}-tip{position:absolute;z-index:5;pointer-events:none;transform:translate(-50%,-100%);padding:8px 10px;border-radius:10px;background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-1));border:.5px solid var(--us-border);box-shadow:0 6px 20px rgba(0,0,0,.14);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;white-space:nowrap}
.${P}-tipDate{color:var(--us-muted);margin-bottom:2px}
.${P}-tipRow{display:flex;align-items:center;gap:8px;font-variant-numeric:tabular-nums}
.${P}-tipRow span:last-child{margin-left:auto;padding-left:14px}
.${P}-tipSwatch{width:8px;height:8px;border-radius:50%;flex:none}
.${P}-tipRow[data-series='0'] .${P}-tipSwatch{background:var(--us-c1)}
.${P}-tipRow[data-series='1'] .${P}-tipSwatch{background:var(--us-c2)}
.${P}-tipRow[data-series='2'] .${P}-tipSwatch{background:var(--us-c3)}
.${P}-tipRow[data-series='3'] .${P}-tipSwatch{background:var(--us-c4)}
.${P}-tipRow[data-series='4'] .${P}-tipSwatch{background:var(--us-c5)}

.${P}-modelRow{position:relative;display:flex;align-items:center;gap:20px;flex-wrap:wrap}
.${P}-donutSeat{position:relative;flex:none}
.${P}-donut{display:block;width:172px;height:172px}
.${P}-ringTip{position:absolute;z-index:6;transform:translate(-50%,-100%);pointer-events:none;padding:8px 10px;border-radius:10px;background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-1));border:.5px solid var(--us-border);box-shadow:0 6px 20px rgba(0,0,0,.14);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;white-space:nowrap}
.${P}-donutCenter{fill:var(--dsw-alias-label-primary);font-size:15px;font-weight:600}
.${P}-donutSub{fill:var(--us-muted);font-size:10px}
.${P}-modelList{flex:1 1 260px;min-width:220px;display:flex;flex-direction:column;gap:2px}
.${P}-modelItem{display:flex;align-items:center;gap:10px;padding:7px 0;border-top:.5px solid var(--us-border);font-size:12px;line-height:18px}
.${P}-modelItem:first-child{border-top:0}
.${P}-modelItem[data-series='0'] .${P}-dot{background:var(--us-c1)}
.${P}-modelItem[data-series='1'] .${P}-dot{background:var(--us-c2)}
.${P}-modelItem[data-series='2'] .${P}-dot{background:var(--us-c3)}
.${P}-modelItem[data-series='3'] .${P}-dot{background:var(--us-c4)}
.${P}-modelItem[data-series='4'] .${P}-dot{background:var(--us-c5)}
.${P}-modelItem[data-series='5'] .${P}-dot{background:var(--us-muted)}
.${P}-modelItem[data-dim='true']{opacity:.45}
.${P}-modelItem{transition:opacity .15s ease}
.${P}-modelName{flex:1 1 auto;min-width:0;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.${P}-modelShare{color:var(--us-muted);font-variant-numeric:tabular-nums}
.${P}-modelTokens{color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;min-width:76px;text-align:right}

.${P}-empty{padding:40px 8px;text-align:center}
.${P}-emptyTitle{margin:0 0 6px;color:var(--dsw-alias-label-primary);font-size:14px;font-weight:600}
.${P}-emptyBody{margin:0 auto;max-width:460px;color:var(--us-muted)}
.${P}-notice{margin:16px 0 0;color:var(--us-muted);font-size:12px;line-height:18px}
.${P}-error{margin:0;color:var(--dsw-alias-state-error-primary,var(--dsw-alias-label-primary))}
`

    function installStyles(ctx) {
      ctx.effect(() => {
        const tag = document.createElement('style')
        tag.setAttribute('data-plugin-css', 'dsh-usage-statistics')
        tag.textContent = CSS
        document.head.appendChild(tag)
        return () => { tag.remove() }
      }, 'usage-stats: stylesheet')
    }

    // ---------------------------------------------------------------------
    // Icons
    // ---------------------------------------------------------------------

    /** Left-navigation entry: three rising activity bars. */
    function NavIcon(props) {
      const size = props !== undefined && props !== null && typeof props.size === 'number' && props.size > 0 ? props.size : 20
      const active = props !== undefined && props !== null && props.active === true
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: active ? 2 : 1.7,
        strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: 'false',
        style: { display: 'block', opacity: active ? 1 : 0.82 },
      },
        h('path', { d: 'M4 20h16' }),
        h('path', { d: 'M7 20v-5' }),
        h('path', { d: 'M12 20V9' }),
        h('path', { d: 'M17 20v-8' }),
      )
    }

    // ---------------------------------------------------------------------
    // Report transport
    // ---------------------------------------------------------------------

    /**
     * Call one Host endpoint over this plugin's own HTTP route.
     * @param endpoint - endpoint name.
     * @param payload - request body.
     * @returns the envelope result or an error.
     */
    async function callHost(endpoint, payload) {
      let response
      try {
        response = await fetch(`${CHANNEL}/${endpoint}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ payload }),
        })
      } catch (reason) {
        return { ok: false, error: { message: reason instanceof Error ? reason.message : String(reason), refused: false } }
      }
      if (!response.ok) return { ok: false, error: { message: `HTTP ${String(response.status)}`, refused: false } }
      let envelope
      try {
        envelope = await response.json()
      } catch (reason) {
        return { ok: false, error: { message: reason instanceof Error ? reason.message : String(reason), refused: false } }
      }
      if (envelope?.ok === true) return { ok: true, value: envelope.result }
      return { ok: false, error: { message: String(envelope?.error?.message ?? ''), refused: envelope?.error?.message === undefined } }
    }

    /** Translate helper bound to the live locale. */
    function useTranslator(ctx) {
      const [tick, setTick] = React.useState(0)
      React.useEffect(() => {
        if (typeof ctx.locale.subscribe !== 'function') return undefined
        return ctx.locale.subscribe(() => { setTick(value => value + 1) })
      }, [ctx, tick])
      const t = ctx.locale.bind(NS)
      const locale = typeof ctx.locale.getLocale === 'function' ? ctx.locale.getLocale() : ctx.locale.getSnapshot()
      return { t, locale }
    }

    /** Load the report once, with an explicit refresh path. */
    function useReport() {
      const [state, setState] = React.useState({ phase: 'loading', report: undefined, error: undefined, refused: false })
      const live = React.useRef(true)

      const load = React.useCallback(async (fresh) => {
        setState(current => ({ ...current, phase: current.report === undefined ? 'loading' : 'refreshing', error: undefined }))
        const result = await callHost('report', { fresh: fresh === true })
        if (!live.current) return
        if (result.ok) setState({ phase: 'ready', report: result.value, error: undefined, refused: false })
        else {
          // A refresh that fails keeps the already-loaded report on screen —
          // one transient HTTP hiccup must not blank the whole page — and
          // surfaces the failure as a notice beside it.
          setState(current => ({
            phase: current.report === undefined ? 'error' : 'ready',
            report: current.report,
            error: result.error.message,
            refused: result.error.refused === true,
          }))
        }
      }, [])

      React.useEffect(() => {
        live.current = true
        void load(false)
        return () => { live.current = false }
      }, [load])

      return { state, load }
    }

    // ---------------------------------------------------------------------
    // Summary cards
    // ---------------------------------------------------------------------

    function StatCards({ report, t, locale }) {
      const totals = report.totals ?? {}
      const peak = report.peak
      const streaks = report.streaks ?? { current: 0, longest: 0 }
      const cards = [
        {
          key: 'total',
          value: formatTokens(totals.tokens ?? 0, locale),
          label: t('totalTokens'),
          title: t('tokensUnit', { value: formatExact(totals.tokens ?? 0, locale) }),
        },
        {
          key: 'peak',
          value: peak === null || peak === undefined ? '—' : formatTokens(peak.tokens, locale),
          label: t('peakTokens'),
          title: peak === null || peak === undefined ? '' : `${t('peakOn', { date: monthDayLabel(peak.date, locale) })} · ${t('tokensUnit', { value: formatExact(peak.tokens, locale) })}`,
        },
        {
          key: 'longest',
          value: formatDuration(report.longestSessionMs ?? 0, locale),
          label: t('longestSession'),
          title: '',
        },
        {
          key: 'current',
          value: t('days', { count: String(streaks.current ?? 0) }),
          label: t('currentStreak'),
          title: '',
        },
        {
          key: 'longestStreak',
          value: t('days', { count: String(streaks.longest ?? 0) }),
          label: t('longestStreak'),
          title: '',
        },
      ]
      return h('section', { className: `${P}-stats` },
        cards.map(card => h('div', { key: card.key, className: `${P}-stat`, title: card.title || undefined },
          h('span', { className: `${P}-statValue` }, card.value),
          h('span', { className: `${P}-statLabel` }, card.label),
        )))
    }

    // ---------------------------------------------------------------------
    // Activity heatmap
    // ---------------------------------------------------------------------

    /** Total tokens of one day record. */
    function dayTokens(entry) {
      if (entry === undefined || entry === null) return 0
      if (typeof entry.tokens === 'number') return entry.tokens
      let total = 0
      for (const value of Object.values(entry.models ?? {})) {
        if (typeof value === 'number') total += value
      }
      return total
    }

    /**
     * Build the grid of weeks and the per-cell value for one mode.
     * @returns weeks, values by day key, and the display thresholds.
     */
    function buildHeat(report, mode) {
      const byDay = new Map()
      for (const day of report.days ?? []) byDay.set(day.date, day)

      const todayKey = report.today ?? dateKey(new Date())
      const today = dayKeyDate(todayKey)
      const firstMonday = addDays(mondayOf(today), -52 * 7)

      const weeks = []
      for (let index = 0; index < 53; index += 1) {
        const monday = addDays(firstMonday, index * 7)
        if (monday > today) break
        const days = []
        for (let offset = 0; offset < 7; offset += 1) {
          const date = addDays(monday, offset)
          days.push(date > today ? null : dateKey(date))
        }
        weeks.push({ monday, days })
      }

      // Values first, then thresholds from their quartiles so a handful of very
      // large days cannot flatten the whole year.
      const values = new Map()
      if (mode === 'cumulative') {
        let running = 0
        for (const week of weeks) {
          for (const key of week.days) {
            if (key === null) continue
            running += dayTokens(byDay.get(key))
            values.set(key, running)
          }
        }
      } else if (mode === 'weekly') {
        for (const week of weeks) {
          let total = 0
          for (const key of week.days) {
            if (key !== null) total += dayTokens(byDay.get(key))
          }
          for (const key of week.days) {
            if (key !== null) values.set(key, total)
          }
        }
      } else {
        for (const week of weeks) {
          for (const key of week.days) {
            if (key !== null) values.set(key, dayTokens(byDay.get(key)))
          }
        }
      }

      const nonZero = [...values.values()].filter(value => value > 0).sort((left, right) => left - right)
      const max = nonZero.length > 0 ? nonZero[nonZero.length - 1] : 0
      // Thresholds blend two readings so both ends stay readable: quartiles of
      // the observed values separate a skewed distribution, while a value/max
      // ratio guarantees the peak always reaches the top tier — with one or two
      // distinct values (the normal first days of use) the quartiles alone
      // collapse and would leave even the peak looking empty.
      const thresholds = [0, 0, 0, 0]
      if (max > 0) {
        for (let step = 0; step < 4; step += 1) {
          const ratio = (step + 1) / 4
          const at = Math.min(nonZero.length - 1, Math.floor(ratio * nonZero.length) - 1)
          const quartile = nonZero[Math.max(0, at)]
          thresholds[step] = Math.min(quartile, max * ratio * 0.6)
        }
      }

      return { weeks, values, thresholds, max }
    }

    /** Intensity level 0–4 for one value. */
    function levelOf(value, thresholds) {
      if (!(value > 0)) return 0
      let level = 1
      for (let index = 0; index < thresholds.length; index += 1) {
        if (value > thresholds[index]) level = index + 2
      }
      return Math.min(4, level)
    }

    function ActivityCard({ report, t, locale }) {
      const [mode, setMode] = React.useState('daily')
      const heat = React.useMemo(() => buildHeat(report, mode), [report, mode])
      const modes = [['daily', t('daily')], ['weekly', t('weekly')], ['cumulative', t('cumulative')]]

      // One caption per month, at the first week whose column contains the
      // 1st — keying off the Monday would label a mid-week month start one
      // column late.
      const captions = []
      let previousMonth = -1
      for (const [index, week] of heat.weeks.entries()) {
        for (const key of week.days) {
          if (key === null) continue
          const date = dayKeyDate(key)
          const month = date.getMonth()
          if (month !== previousMonth) {
            captions.push({
              key: `${String(index)}-${String(month)}-${String(date.getDate())}`,
              column: index + 1,
              label: isChinese(locale) ? `${String(month + 1)}月` : date.toLocaleDateString('en-US', { month: 'short' }),
            })
            previousMonth = month
            break
          }
        }
      }
      // Each caption spans the columns of its own month, so wide stretched
      // cells never make neighboring labels collide.
      for (const [position, caption] of captions.entries()) {
        const next = captions[position + 1]
        caption.span = next === undefined ? heat.weeks.length + 1 - caption.column : next.column - caption.column
      }

      return h('section', { className: `${P}-card` },
        h('div', { className: `${P}-cardHead` },
          h('h2', { className: `${P}-cardTitle` }, t('activity')),
          h('div', { className: `${P}-seg`, role: 'group', 'aria-label': t('activity') },
            modes.map(([id, label]) => h('button', {
              key: id,
              type: 'button',
              className: `${P}-segButton`,
              'aria-pressed': mode === id,
              onClick: () => { setMode(id) },
            }, label)),
          ),
        ),
        h('div', { className: `${P}-heat` },
          h('div', { className: `${P}-heatMonths` },
            captions.map(caption => h('span', {
              key: caption.key,
              className: `${P}-heatMonth`,
              style: {
                gridColumnStart: String(caption.column),
                gridColumnEnd: `span ${String(Math.max(1, caption.span))}`,
              },
            }, caption.label)),
          ),
          h('div', {
            className: `${P}-heatGrid`,
            role: 'img',
            'aria-label': t('activity'),
            'data-mode': mode,
          },
            // Weekly collapses each week's 7 day cells into one tall bar that
            // spans the whole column; the calendar width stays identical.
            // buildHeat already stores the WEEK total under every day key of
            // the week, so read one — summing the seven would multiply the
            // value by 7 and push every bar into the top color.
            mode === 'weekly'
              ? heat.weeks.map((week, index) => {
                const keys = week.days.filter(key => key !== null)
                const value = keys.length > 0 ? (heat.values.get(keys[0]) ?? 0) : 0
                // `keys[0]` is already a `YYYY-MM-DD` key; the fallback is the
                // Monday Date. Label from whichever we have.
                const anchor = keys[0] ?? dateKey(week.monday)
                const label = value > 0
                  ? t('cellWeek', { date: monthDayLabel(anchor, locale), value: formatExact(value, locale) })
                  : t('cellNone', { date: monthDayLabel(anchor, locale) })
                return h('span', {
                  key: `week-${String(index)}`,
                  className: `${P}-cell`,
                  style: { gridRow: '1 / span 7', gridColumnStart: String(index + 1) },
                  title: label,
                  'data-level': String(levelOf(value, heat.thresholds)),
                  'data-value': String(value),
                })
              })
              : heat.weeks.map(week => week.days.map((key, offset) => {
                if (key === null) {
                  return h('span', { key: `${String(offset)}-empty`, className: `${P}-cell`, 'data-empty': 'true' })
                }
                const value = heat.values.get(key) ?? 0
                const label = value > 0
                  ? t(mode === 'cumulative' ? 'cellCumulative' : 'cellDay', {
                    date: monthDayLabel(key, locale),
                    value: formatExact(value, locale),
                  })
                  : t('cellNone', { date: monthDayLabel(key, locale) })
                return h('span', {
                  key,
                  className: `${P}-cell`,
                  title: label,
                  'data-level': String(levelOf(value, heat.thresholds)),
                  'data-day': key,
                  'data-value': String(value),
                })
              })),
          ),
        ),
        h('div', { className: `${P}-heatFoot` },
          h('span', { className: `${P}-heatKey` }, t('scaleLess')),
          [0, 1, 2, 3, 4].map(level => h('span', { key: String(level), className: `${P}-cell`, 'data-level': String(level), 'aria-hidden': true })),
          h('span', { className: `${P}-heatKey` }, t('scaleMore')),
        ),
      )
    }

    // ---------------------------------------------------------------------
    // Trend chart
    // ---------------------------------------------------------------------

    // Series are distinguished by hue (--us-c1…c5, see the stylesheet); the
    // dash pattern remains a second cue for color-blind readers.
    const SERIES_COUNT = 5
    const MAX_SERIES = SERIES_COUNT - 1
    /** SVG strokes cannot read the CSS custom properties per element in every
     * browser build, so the paths take the variable name directly. */
    const SERIES_COLOR = ['var(--us-c1)', 'var(--us-c2)', 'var(--us-c3)', 'var(--us-c4)', 'var(--us-c5)']

    /** Rows of `{ key, model, totals by date }` for the trend, largest first. */
    function seriesOf(report, dates) {
      const totals = new Map()
      const byDate = new Map()
      for (const date of dates) byDate.set(date, new Map())

      const index = new Map((report.days ?? []).map(day => [day.date, day]))
      for (const date of dates) {
        const day = index.get(date)
        if (day === undefined) continue
        for (const [route, value] of Object.entries(day.models ?? {})) {
          if (typeof value !== 'number' || value <= 0) continue
          totals.set(route, (totals.get(route) ?? 0) + value)
          byDate.get(date).set(route, value)
        }
      }

      const ranked = [...totals.entries()].sort((left, right) => right[1] - left[1])
      const leaders = ranked.slice(0, MAX_SERIES - 1)
      const rest = ranked.slice(MAX_SERIES - 1)
      // Opacity alone cannot carry five same-hue series past the weakest one;
      // a dash pattern adds a shape dimension that survives both themes.
      const dashes = ['0', '1 3', '7 4', '2 3', '12 5']
      const series = leaders.map(([model, total], index) => ({
        key: model,
        name: model,
        points: dates.map(date => byDate.get(date).get(model) ?? 0),
        total,
        dash: dashes[index],
      }))
      if (rest.length > 0) {
        const restKeys = new Set(rest.map(([model]) => model))
        series.push({
          key: '__other__',
          name: null,
          points: dates.map((date) => {
            let sum = 0
            for (const [model, value] of byDate.get(date)) {
              if (restKeys.has(model)) sum += value
            }
            return sum
          }),
          total: rest.reduce((sum, [, value]) => sum + value, 0),
          dash: dashes[MAX_SERIES - 1],
        })
      }
      return series
    }

    /** A round upper bound for the value axis. */
    function niceMax(value) {
      if (!(value > 0)) return 1
      const magnitude = 10 ** Math.floor(Math.log10(value))
      const scaled = value / magnitude
      const step = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 2.5 ? 2.5 : scaled <= 5 ? 5 : 10
      return step * magnitude
    }

    /** Smooth cubic path through the points. */
    function smoothPath(points) {
      if (points.length === 0) return ''
      if (points.length === 1) return `M ${points[0][0]} ${points[0][1]}`
      let path = `M ${points[0][0]} ${points[0][1]}`
      for (let index = 0; index < points.length - 1; index += 1) {
        const previous = points[index - 1] ?? points[index]
        const current = points[index]
        const next = points[index + 1]
        const after = points[index + 2] ?? next
        const c1x = current[0] + (next[0] - previous[0]) / 6
        const c1y = current[1] + (next[1] - previous[1]) / 6
        const c2x = next[0] - (after[0] - current[0]) / 6
        const c2y = next[1] - (after[1] - current[1]) / 6
        path += ` C ${c1x} ${c1y} ${c2x} ${c2y} ${next[0]} ${next[1]}`
      }
      return path
    }

    function TrendCard({ report, t, locale, range, setRange }) {
      const hostRef = React.useRef(null)
      const tipRef = React.useRef(null)
      const [width, setWidth] = React.useState(720)
      const [hover, setHover] = React.useState(null)

      // Fit the card when the ResizeObserver is unavailable, and keep fitting
      // it across window resizes.
      React.useEffect(() => {
        const node = hostRef.current
        if (node === null) return undefined
        if (typeof ResizeObserver === 'undefined') {
          const measure = () => {
            const box = node.clientWidth
            if (box > 0) setWidth(Math.max(280, Math.round(box)))
          }
          measure()
          window.addEventListener('resize', measure)
          return () => { window.removeEventListener('resize', measure) }
        }
        const observer = new ResizeObserver((entries) => {
          const box = entries[0]?.contentRect
          if (box !== undefined && box.width > 0) setWidth(Math.max(280, Math.round(box.width)))
        })
        observer.observe(node)
        return () => { observer.disconnect() }
      }, [])

      const todayKey = report.today ?? dateKey(new Date())
      const dates = React.useMemo(() => {
        const end = dayKeyDate(todayKey)
        const list = []
        for (let offset = range - 1; offset >= 0; offset -= 1) list.push(dateKey(addDays(end, -offset)))
        return list
      }, [todayKey, range])

      // A resting pointer leaves `hover` outside the new range; drop it.
      React.useEffect(() => { setHover(null) }, [range])

      const series = React.useMemo(() => seriesOf(report, dates), [report, dates])

      const height = 240
      const padding = { top: 18, right: 10, bottom: 26, left: 10 }
      const plotWidth = Math.max(10, width - padding.left - padding.right)
      const plotHeight = height - padding.top - padding.bottom
      const count = dates.length
      const x = index => padding.left + (count <= 1 ? plotWidth / 2 : (index / (count - 1)) * plotWidth)

      const peak = series.reduce((max, entry) => Math.max(max, ...entry.points), 0)
      const yMax = niceMax(peak)
      const y = value => padding.top + plotHeight * (1 - value / yMax)

      const gridLines = [0, 0.25, 0.5, 0.75, 1].map(ratio => ({
        ratio,
        y: padding.top + plotHeight * (1 - ratio),
      }))

      const labelEvery = count <= 10 ? 1 : Math.ceil(count / 6)
      const labels = dates
        .map((key, index) => ({ key, index }))
        .filter(entry => entry.index % labelEvery === 0 || entry.index === count - 1)

      const total = series.reduce((sum, entry) => sum + entry.total, 0)
      const hovered = hover === null ? undefined : dates[hover]
      // Points sit `pitch` apart; the hit rects must span the same pitch so the
      // hover never falls into a dead gap between neighbors. The first and last
      // keep their outer half.
      const pitch = count > 1 ? plotWidth / (count - 1) : plotWidth

      // Clamp the tooltip by its measured half-width so a long model row cannot
      // push it past the card edge.
      const tipHalf = tipRef.current === null ? 80 : Math.min(160, Math.max(60, Math.round(tipRef.current.getBoundingClientRect().width / 2)))
      const tipLeft = Math.min(Math.max(x(hover ?? 0), tipHalf), width - tipHalf)

      return h('section', { className: `${P}-card` },
        h('div', { className: `${P}-cardHead` },
          h('h2', { className: `${P}-cardTitle` }, t('trend')),
        ),
        h('div', { className: `${P}-legend` },
          series.map((entry, index) => h('span', {
            key: entry.key,
            className: `${P}-legendItem`,
            'data-series': String(index),
          },
            h('span', {
              className: `${P}-dot`,
              style: entry.dash === undefined ? undefined : { background: 'transparent', border: `.5px solid ${SERIES_COLOR[Math.min(index, SERIES_COLOR.length - 1)]}` },
              'aria-hidden': true,
            }),
            entry.name === null ? t('other') : entry.name,
          )),
        ),
        h('div', { ref: hostRef, className: `${P}-chart` },
          total === 0
            ? h('p', { className: `${P}-notice`, style: { margin: '28px 0' } }, t('noSeries'))
            : h('svg', { width, height, viewBox: `0 0 ${String(width)} ${String(height)}`, role: 'img', 'aria-label': t('trend') },
              gridLines.map(line => h('line', {
                key: `grid-${String(line.ratio)}`,
                className: `${P}-grid`,
                x1: padding.left,
                x2: width - padding.right,
                y1: line.y,
                y2: line.y,
              })),
              series.map((entry, index) => h('path', {
                key: `line-${entry.key}`,
                d: smoothPath(entry.points.map((value, at) => [x(at), y(value)])),
                fill: 'none',
                stroke: SERIES_COLOR[Math.min(index, SERIES_COLOR.length - 1)],
                strokeWidth: 2,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
                strokeDasharray: entry.dash,
              })),
              hover !== null && h('line', {
                className: `${P}-guide`,
                x1: x(hover),
                x2: x(hover),
                y1: padding.top,
                y2: padding.top + plotHeight,
              }),
              series.map((entry, index) => hover !== null && entry.points[hover] > 0 && h('circle', {
                key: `point-${entry.key}`,
                cx: x(hover),
                cy: y(entry.points[hover]),
                r: 3.5,
                fill: SERIES_COLOR[Math.min(index, SERIES_COLOR.length - 1)],
                stroke: 'var(--dsw-alias-bg-layer-1,transparent)',
                strokeWidth: 1.5,
              })),
              dates.map((key, index) => {
                const left = index === 0
                  ? padding.left - pitch / 2
                  : x(index) - pitch / 2
                const right = index === count - 1
                  ? x(index) + pitch / 2
                  : x(index) + pitch / 2
                return h('rect', {
                  key: `hit-${key}`,
                  x: Math.max(padding.left, left),
                  y: padding.top,
                  width: Math.max(2, Math.min(right, width - padding.right) - Math.max(padding.left, left)),
                  height: plotHeight,
                  fill: 'transparent',
                  onMouseEnter: () => { setHover(index) },
                  onMouseLeave: () => { setHover(null) },
                })
              }),
              labels.map(entry => h('text', {
                key: `label-${entry.key}`,
                className: `${P}-axis`,
                x: x(entry.index),
                y: height - 6,
                textAnchor: entry.index === 0 ? 'start' : entry.index === count - 1 ? 'end' : 'middle',
              }, monthDayLabel(entry.key, locale))),
            ),
          hover !== null && hovered !== undefined && total > 0 && h('div', {
            ref: tipRef,
            className: `${P}-tip`,
            style: { left: `${String(tipLeft)}px`, top: `${String(padding.top + plotHeight / 2)}px` },
            role: 'status',
          },
            h('div', { className: `${P}-tipDate` }, monthDayLabel(hovered, locale)),
            series.map((entry, index) => entry.points[hover] > 0 && h('div', {
              key: `tip-${entry.key}`,
              className: `${P}-tipRow`,
              'data-series': String(index),
            },
              h('span', { className: `${P}-tipSwatch`, style: { background: SERIES_COLOR[Math.min(index, SERIES_COLOR.length - 1)] } }),
              h('span', null, entry.name === null ? t('other') : entry.name),
              h('span', null, t('tokensUnit', { value: formatExact(entry.points[hover], locale) })),
            )),
            h('div', { className: `${P}-tipRow`, style: { marginTop: '3px', color: 'var(--us-muted)' } },
              h('span', null, t('allModels')),
              h('span', null, t('tokensUnit', { value: formatExact(series.reduce((sum, entry) => sum + entry.points[hover], 0), locale) })),
            ),
          ),
        ),
        h('p', { className: `${P}-notice` }, t('hoverHint')),
        h('div', { className: `${P}-rangeRow`, style: { margin: '14px 0 0' } },
          h('p', { className: `${P}-rangeLabel` }, t('range')),
          h('div', { className: `${P}-seg`, style: { marginLeft: '0' }, role: 'group', 'aria-label': t('range') },
            [[7, t('last7')], [30, t('last30')]].map(([days, label]) => h('button', {
              key: String(days),
              type: 'button',
              className: `${P}-segButton`,
              'aria-pressed': range === days,
              onClick: () => { setRange(days) },
            }, label)),
          ),
        ),
      )
    }

    // ---------------------------------------------------------------------
    // Model usage donut
    // ---------------------------------------------------------------------

    function ModelsCard({ report, t, locale }) {
      const models = (report.models ?? []).slice(0, 6)
      const total = (report.models ?? []).reduce((sum, entry) => sum + entry.tokens, 0)

      if (models.length === 0) {
        return h('section', { className: `${P}-card` },
          h('div', { className: `${P}-cardHead` }, h('h2', { className: `${P}-cardTitle` }, t('models'))),
          h('p', { className: `${P}-notice`, style: { margin: '4px 0' } }, t('noSeries')),
        )
      }

      const radius = 46
      const circumference = 2 * Math.PI * radius
      let offset = 0
      const segments = models.map((entry, index) => {
        const share = total > 0 ? entry.tokens / total : 0
        const segment = {
          key: entry.key,
          share,
          start: offset,
          dash: `${String(Math.max(0, share * circumference - 1.5))} ${String(circumference)}`,
          offset: -offset * circumference,
          color: SERIES_COLOR[Math.min(index, SERIES_COLOR.length - 1)],
          entry,
        }
        offset += share
        return segment
      })
      const leader = models[0]
      const shareText = entry => `${((total > 0 ? entry.tokens / total : 0) * 100).toFixed(2)}%`

      // Hovering the ring highlights the segment under the pointer, grows it,
      // and floats a tooltip beside it; the center text swaps to that model.
      // Without a pointer the ring rests and the center shows the leader.
      const [activeIndex, setActiveIndex] = React.useState(null)
      const donutRef = React.useRef(null)
      const active = activeIndex === null ? undefined : segments[activeIndex]

      /** Segment index at one pointer position, or null outside the ring. */
      function segmentAt(event) {
        const node = donutRef.current
        if (node === null) return null
        const box = node.getBoundingClientRect()
        if (box.width === 0 || box.height === 0) return null
        const cx = box.left + box.width / 2
        const cy = box.top + box.height / 2
        const dx = event.clientX - cx
        const dy = event.clientY - cy
        const distance = Math.hypot(dx, dy)
        const outer = box.width / 2
        const inner = outer * (1 - 22 / 60) - 2
        if (distance < inner || distance > outer + 2) return null
        // The SVG is rotated -90°, so angle 0 is 12 o'clock; atan2 measures
        // from 3 o'clock. Normalize into [0,1) clockwise from the top.
        let ratio = Math.atan2(dx, -dy) / (2 * Math.PI)
        if (ratio < 0) ratio += 1
        let hit = null
        for (const [index, segment] of segments.entries()) {
          const start = segment.start > 0.999 ? 0 : segment.start
          const end = start + segment.share
          if (ratio >= start && (ratio < end || (segment.share > 0 && end > 0.999 && ratio >= start))) hit = index
        }
        return hit
      }

      const onDonutLeave = () => { setActiveIndex(null) }

      // Tooltip placement follows the pointer, clamped inside the row box.
      const [ringTipPos, setRingTipPos] = React.useState(null)
      const onDonutMovePlaced = (event) => {
        setActiveIndex(segmentAt(event))
        const node = donutRef.current
        if (node === null) return
        const host = node.closest(`.${P}-modelRow`)
        if (host === null) return
        const hostBox = host.getBoundingClientRect()
        setRingTipPos({
          x: Math.max(70, Math.min(event.clientX - hostBox.left, hostBox.width - 70)),
          y: Math.max(24, event.clientY - hostBox.top - 10),
        })
      }

      return h('section', { className: `${P}-card` },
        h('div', { className: `${P}-cardHead` }, h('h2', { className: `${P}-cardTitle` }, t('models'))),
        h('div', { className: `${P}-modelRow` },
          h('div', { className: `${P}-donutSeat` },
            h('svg', {
              ref: donutRef,
              className: `${P}-donut`,
              viewBox: '0 0 120 120',
              role: 'img',
              'aria-label': t('models'),
              onMouseMove: onDonutMovePlaced,
              onMouseLeave: onDonutLeave,
            },
              h('circle', {
                cx: 60, cy: 60, r: radius, fill: 'none',
                stroke: 'var(--us-border)', strokeWidth: 22, opacity: 0.5,
              }),
              h('g', { transform: 'rotate(-90 60 60)' },
                segments.map((segment, index) => h('circle', {
                  key: segment.key,
                  cx: 60, cy: 60, r: radius, fill: 'none',
                  stroke: segment.color,
                  strokeWidth: activeIndex === index ? 26 : 22,
                  strokeDasharray: segment.dash,
                  strokeDashoffset: String(segment.offset),
                  strokeLinecap: 'butt',
                  className: `${P}-donutSeg`,
                  'data-active': activeIndex === index ? 'true' : 'false',
                  style: { transition: 'stroke-width .15s ease, opacity .15s ease' },
                  opacity: activeIndex === null || activeIndex === index ? 1 : 0.35,
                })),
              ),
              h('text', { x: 60, y: 58, textAnchor: 'middle', className: `${P}-donutCenter` },
                formatTokens(active === undefined ? total : active.entry.tokens, locale)),
              h('text', { x: 60, y: 74, textAnchor: 'middle', className: `${P}-donutSub` },
                active === undefined ? t('allModels') : active.entry.model),
            ),
            active !== undefined && ringTipPos !== null && h('div', {
              className: `${P}-ringTip`,
              style: { left: `${String(ringTipPos.x)}px`, top: `${String(ringTipPos.y)}px` },
              role: 'status',
            },
              h('div', { className: `${P}-tipDate` }, active.entry.model),
              h('div', { className: `${P}-tipRow` },
                h('span', { className: `${P}-tipSwatch`, style: { background: active.color } }),
                h('span', null, t('tokensUnit', { value: formatExact(active.entry.tokens, locale) })),
              ),
              h('div', { className: `${P}-tipRow` },
                h('span', null, t('share', { percent: (active.share * 100).toFixed(2) })),
                h('span', null, t('requests', { count: formatExact(active.entry.requests ?? 0, locale) })),
              ),
            ),
          ),
          h('div', { className: `${P}-modelList` },
            models.map((entry, index) => h('div', {
              key: entry.key,
              className: `${P}-modelItem`,
              'data-series': String(index),
              'data-dim': activeIndex !== null && activeIndex !== index ? 'true' : undefined,
              onMouseEnter: () => { setActiveIndex(index) },
              onMouseLeave: () => { setActiveIndex(null) },
            },
              h('span', { className: `${P}-dot`, 'aria-hidden': true }),
              h('span', {
                className: `${P}-modelName`,
                title: entry.providers !== undefined && entry.providers.length > 1
                  ? `${entry.model} · ${entry.providers.join(', ')}`
                  : entry.model,
              }, entry.model),
              h('span', { className: `${P}-modelShare` }, shareText(entry)),
              h('span', { className: `${P}-modelTokens` }, formatTokens(entry.tokens, locale)),
            )),
            h('p', { className: `${P}-notice`, style: { margin: '10px 0 0' } },
              `${t('requests', { count: formatExact(report.totals?.requests ?? 0, locale) })} · `
              + `${t('activeDays', { count: String(report.totals?.activeDays ?? 0) })} · `
              + t('sessions', { count: String(report.totals?.sessions ?? 0) })),
          ),
        ),
      )
    }

    // ---------------------------------------------------------------------
    // Page
    // ---------------------------------------------------------------------

    function UsagePage({ ctx }) {
      const { t, locale } = useTranslator(ctx)
      const { state, load } = useReport()
      const [range, setRange] = React.useState(7)
      const busy = state.phase === 'loading' || state.phase === 'refreshing'
      const report = state.report

      const body = []
      if (state.phase === 'error') {
        body.push(h('section', { key: 'error', className: `${P}-card`, role: 'alert' },
          h('p', { className: `${P}-error` }, t('failed', { message: state.refused === true ? t('refused') : (state.error ?? '') })),
          h('div', { style: { marginTop: '10px' } },
            h('button', { type: 'button', className: `${P}-button`, onClick: () => { void load(true) } }, t('retry'))),
        ))
      } else if (report === undefined) {
        body.push(h('section', { key: 'loading', className: `${P}-card`, 'aria-busy': true, role: 'status' },
          h('p', { className: `${P}-notice`, style: { margin: 0 } }, t('loading'))))
      } else if ((report.totals?.tokens ?? 0) === 0) {
        body.push(h('section', { key: 'empty', className: `${P}-card` },
          h('div', { className: `${P}-empty` },
            h('p', { className: `${P}-emptyTitle` }, report.reason === 'no-persistence' ? t('noPersistence') : t('emptyTitle')),
            h('p', { className: `${P}-emptyBody` }, t('emptyBody')),
          )))
      } else {
        // A refresh that failed keeps the loaded page up and adds a notice.
        if (state.error !== undefined) {
          body.push(h('div', { key: 'refreshError', className: `${P}-refreshError`, role: 'alert' },
            t('failed', { message: state.refused === true ? t('refused') : (state.error ?? '') })))
        }
        body.push(h(StatCards, { key: 'stats', report, t, locale }))
        body.push(h(ActivityCard, { key: 'activity', report, t, locale }))
        body.push(h(TrendCard, { key: 'trend', report, t, locale, range, setRange }))
        body.push(h(ModelsCard, { key: 'models', report, t, locale }))
        const notices = [h('p', { key: 'note', className: `${P}-notice` }, t('note'))]
        if ((report.unreadable ?? 0) > 0) {
          notices.push(h('p', { key: 'skipped', className: `${P}-notice`, style: { marginTop: '4px' } },
            t('skipped', { count: String(report.unreadable) })))
        }
        body.push(h('div', { key: 'notices' }, notices))
      }

      return h('div', { className: `${P}-page`, 'data-usage-stats': true, 'aria-busy': state.phase === 'loading' },
        h('div', { className: `${P}-wrap` },
          h('header', { className: `${P}-head` },
            h('h1', { className: `${P}-h1` }, t('title')),
            h('span', { className: `${P}-badge` }, t('badge')),
            h('div', { className: `${P}-headActions` },
              h('button', {
                type: 'button',
                className: `${P}-button`,
                disabled: busy,
                onClick: () => { void load(true) },
              }, busy && report !== undefined ? t('refreshing') : t('refresh')),
            ),
          ),
          body,
        ),
      )
    }

    // ---------------------------------------------------------------------
    // Plugin
    // ---------------------------------------------------------------------

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        installStyles(ctx)
        ctx.effect(() => ctx.locale.register(NS, DICTS), 'usage-stats: dictionaries')

        const t = ctx.locale.bind(NS)

        // The page itself: a central panel selected by the sidebar entry id.
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          registrant: 'dsh-usage-statistics',
        }, () => h(UsagePage, { ctx })))

        // The left-navigation entry; clicking it dispatches the panel key above.
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 45,
          label: () => t('nav'),
          locale: NS,
          registrant: 'dsh-usage-statistics',
        }, NavIcon))
      },
    }
  },
})
