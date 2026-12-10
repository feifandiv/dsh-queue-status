# Changelog

All notable changes to `@fanfan4589/dsh-queue-status` are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
this project follows [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-10

First public release.

- A status pill under the message composer (`conversation.composer.dock`):
  idle, generating n/3, queuing n (with a high-priority split), or proxy
  unreachable, refreshed once a second from the local queue proxy.
- Click-through panel: occupied slots, two-level queue depth, lifetime
  requests, automatic retries, upstream 429s, average queue seconds, and a
  link to the proxy's own status page.
- Read-only by design: the plugin only reads `/__proxy/stats` on
  `127.0.0.1:8788`; the queueing engine itself lives in the proxy.
