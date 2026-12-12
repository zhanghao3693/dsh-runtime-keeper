# dsh-runtime-keeper

DSH runtime version keeper: CLI + Node runtime + Desktop status, check and switch, surfaced in Settings.

## What it does

Aggregates the three runtime versions that surround a DeepSeek Harness installation:

- **CLI** — installed version, channel, latest available (npm registry `@deepseek-ai/dsh` dist-tags)
- **Node runtime** — version + engines constraint + resolved path
- **Desktop app** — installed bundle version (`Info.plist`), stable/nightly feed version, downloaded update zip

Actions: check for updates, switch (same-major only, staging install + smoke test + atomic symlink swap), rollback (history-based, never deletes).

## Install

```bash
dsh plugin install github:zhanghao3693/dsh-runtime-keeper
# or from npm:
npm install @dpharness/dsh-runtime-keeper
```

## Where it appears

Settings → General → **Runtime versions** group (after the updates group): CLI / Node / Desktop rows with check / switch / rollback controls.

See [docs/DETAIL.md](docs/DETAIL.md) for the conservative switching policy, data sources and troubleshooting.
