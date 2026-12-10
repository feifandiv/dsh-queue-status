# Queue Status — is my message waiting?

[![npm](https://img.shields.io/npm/v/@fanfan4589/dsh-queue-status)](https://www.npmjs.com/package/@fanfan4589/dsh-queue-status) [![license](https://img.shields.io/npm/l/@fanfan4589/dsh-queue-status)](./LICENSE)

English · [中文](./README.zh.md)

A pill under the DeepSeek Harness message composer that answers one question: **is the message I just sent queued, or did it go straight through?** It reads the stats endpoint of a local model-gateway queue proxy and shows its state.

> **Scope — a restrained patch.** It takes one official seat (`conversation.composer.dock`), renders one pill and one panel, and never touches the composer, the conversation or the kernel. Disable it and the stock UI is back.

## What it shows

| State | Meaning |
| --- | --- |
| 🟢 Idle | All three proxy slots are free; a message goes out immediately |
| 🔵 Generating n/3 | Requests are streaming, nothing is queued yet |
| 🟡 Queuing n | Requests are waiting for a slot; a high-priority split appears as `queuing n (high h)` |
| 🔴 Proxy unreachable | Nothing answers on `127.0.0.1:8788`; the queue protection is not running |

Click the pill for the panel: occupied slots, both queue depths, lifetime requests, automatic retries, upstream 429s, average queue seconds, and a link to the proxy's own status page.

## Requirements and honest limits

- **It only reads.** The plugin fetches `http://127.0.0.1:8788/__proxy/stats` once a second and renders the numbers. The queueing engine — three-slot concurrency, 429 back-off, priority for interactive work — lives in the proxy itself; this plugin neither forwards nor controls requests.
- **The proxy must be running.** Without it the pill stays red. That is by design: a missing queue proxy means no queue protection, and the pill is there to say so.
- **Loopback only.** No data leaves the machine; there is no telemetry, no account, no configuration file.
- **Proxy-specific stats shape.** The panel assumes the `/__proxy/stats` fields of one particular local proxy. A different proxy would need its field names mapped.
- **No history.** The pill shows the current state; it does not chart load over time.

## Install

From npm (recommended):

```bash
dsh plugin --profile web add @fanfan4589/dsh-queue-status
```

From this directory (development, changes apply on reload):

```bash
dsh plugin --profile web add link:/absolute/path/to/dsh-queue-status
```

Reload the page after installing; the plugin has no build step and no Host code beyond an empty `apply()`.

## Files

| File | Purpose |
| --- | --- |
| `index.js` | Host half: an empty `apply()` — the plugin needs no route, timer or storage |
| `client.js` | The pill, the panel, the one-second poll, and the failure state |
| `cordis.patch.yml` | Inserts the `queue-status` row |
| `locale/*.json` | Plugin-list title and description (en + zh) |
| `icon.svg` | Gauge icon |

## License

MIT © 2026 feifandiv
