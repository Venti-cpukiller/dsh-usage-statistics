# Usage statistics

A daily token-consumption page for this machine, opened from the **Usage** entry
in the left panel list.

[English](README.md) | [中文](README.zh.md)

## Install

Requires DeepSeek Harness `^0.3.0-rc.2`.

Install the bundle from its source directory (or from GitHub) with the Plugin
Manager, or add it to a profile as a local bundle. It registers a single
`usage-stats` row and needs no other plugin.

```powershell
# From a checkout directory, inside a DSH profile:
# Plugins → Add plugin → select this directory
```

The package is also publishable to npm as `dsh-usage-statistics`.

## What it shows

| Card | What it shows |
|---|---|
| Total tokens | Every token the provider reported across all saved sessions |
| Peak tokens | The heaviest single day, with its date |
| Longest chat | The widest span between the first and last event of one session |
| Current streak | Consecutive days that consumed tokens, counting back from today |
| Longest streak | The longest such run anywhere in the saved history |

Below them:

- **Token activity** — one year of days, as a heatmap. Switch between *Daily*,
  *Weekly* and *Cumulative*; each cell's tooltip carries its date and amount.
- **Daily token trend** — the last 7 or 30 days as smooth curves, one per model
  (the top four models plus an aggregated *Other*). Hover a day to read every
  model's figure and the day's total.
- **Models** — a share ring plus a list of per-model tokens and requests. Hover
  a ring segment to highlight it and show its exact figures in a tooltip; the
  model list shows percentages to two decimal places.

## Repository

<https://github.com/Venti-cpukiller/dsh-usage-statistics>

## Where the numbers come from

The page folds the complete durable session logs stored on this machine. Each
`assistant/message` (and each settlement-only `assistant/attempt`) carries the
`usage` the provider reported, so the figures are billed counts rather than an
estimate derived from text length. Days are civil days in the Host's local time
zone, not UTC.

A session still open counts at its current log. A reply that has not settled yet
contributes nothing until it does.

## Limits

- **This machine only.** Session logs held elsewhere are not included.
- **Log scope, not surface scope.** A message that later left the model-facing
  surface through compaction still counted what it cost.
- **One step bills once.** When a step settles an attempt and then reports again
  on its message, only the later report counts; a step that was retried bills
  the replacement attempt separately. This mirrors the Host's own per-session
  token total, so the two never disagree.
- **An unreadable log is skipped, not fatal.** The page says how many were
  skipped.

## Configuration

`cacheTtlMs` (default `30000`) bounds how long a finished report is reused
before the logs are folded again. Per-session folds are cached by storage
revision independently, so a repeat read over an unchanged library re-reads no
log whatever this value is.

## Turning it off

Removing or disabling the bundle removes the left-panel entry and the
`/usage-stats` route. It writes no session events and sends no data anywhere;
turning it off changes nothing else.
