/* Client half of dsh-runtime-keeper: Settings → 运行时版本 group.
 * Reads the Host keeper API over same-origin fetch (owner-admitted by the
 * connection plugin) and renders status + check / switch / rollback controls.
 */
window.__ModuleLoader__.load({
  id: 'dsh-runtime-keeper',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useCallback } = React;

    const NS = {
      zh: {
        'group.title': '运行时版本',
        'cli.title': 'CLI（dsh 命令）',
        'cli.installed': '已安装',
        'cli.available': '通道最新',
        'cli.channel': '通道',
        'cli.check': '检查更新',
        'cli.switch': '切换到最新',
        'cli.rollback': '回滚上一版',
        'cli.none': '无更新',
        'cli.checking': '检查中…',
        'cli.switched': '已切换到 {v}（旧版保留可回滚）',
        'cli.rollbackDone': '已回滚到 {v}',
        'cli.error': '操作失败：{e}',
        'node.title': 'Node 运行时',
        'node.version': '版本',
        'node.engines': 'engines.node',
        'node.path': '软链',
        'desktop.title': '桌面端（DeepSeek Harness）',
        'desktop.installed': '已安装',
        'desktop.latest': '通道最新',
        'desktop.stable': '稳定版',
        'desktop.nightly': '内测版',
        'desktop.zip': '已下载安装包：{p}（退出 App 后拖入 Applications 替换即可）',
        'desktop.notFound': '未找到桌面端',
        'desktop.sameChannel': '两通道当前发布同一版本（上游 feed 现状，非显示错误）',
        'common.loading': '加载中…',
        'common.error': '加载失败：{e}',
      },
      en: {
        'group.title': 'Runtime Versions',
        'cli.title': 'CLI (dsh command)',
        'cli.installed': 'Installed',
        'cli.available': 'Latest on channel',
        'cli.channel': 'Channel',
        'cli.check': 'Check for updates',
        'cli.switch': 'Switch to latest',
        'cli.rollback': 'Rollback',
        'cli.none': 'Up to date',
        'cli.checking': 'Checking…',
        'cli.switched': 'Switched to {v} (previous kept for rollback)',
        'cli.rollbackDone': 'Rolled back to {v}',
        'cli.error': 'Action failed: {e}',
        'node.title': 'Node runtime',
        'node.version': 'Version',
        'node.engines': 'engines.node',
        'node.path': 'Symlink',
        'desktop.title': 'Desktop (DeepSeek Harness)',
        'desktop.installed': 'Installed',
        'desktop.latest': 'Latest on channel',
        'desktop.stable': 'Stable',
        'desktop.nightly': 'Nightly',
        'desktop.zip': 'Downloaded installer: {p} (quit the app, drag into Applications to replace)',
        'desktop.notFound': 'Desktop app not found',
        'desktop.sameChannel': 'Both channels currently publish the same version (upstream feed state, not a display error)',
        'common.loading': 'Loading…',
        'common.error': 'Failed to load: {e}',
      },
    };

    const LOCALE = (navigator.language || '').toLowerCase().startsWith('en') ? 'en' : 'zh';
    function t(key, vars) {
      let s = (NS[LOCALE] && NS[LOCALE][key]) || NS.zh[key] || key;
      if (vars) for (const k of Object.keys(vars)) s = s.split(`{${k}}`).join(String(vars[k]));
      return s;
    }

    async function api(path, options) {
      const res = await fetch(path, Object.assign({
        headers: { 'content-type': 'application/json' },
      }, options));
      let body = {};
      try { body = await res.json(); } catch {}
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      return body;
    }

    const rowStyle = {
      display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0',
      borderBottom: '1px solid var(--ds-surface-border, rgba(127,127,127,0.25))',
      flexWrap: 'wrap',
    };
    const labelStyle = { fontWeight: 600, minWidth: 96 };
    const valueStyle = { opacity: 0.85, flexGrow: 1 };
    const btnStyle = {
      fontSize: 12, padding: '3px 10px', borderRadius: 6, cursor: 'pointer',
      border: '1px solid var(--ds-surface-border, rgba(127,127,127,0.4))',
      background: 'transparent', color: 'inherit',
    };
    const btnDisabled = { opacity: 0.45, cursor: 'not-allowed' };

    function StatusLine({ text }) {
      return h('div', { style: { fontSize: 12, opacity: 0.7 } }, text);
    }

    function CliRow() {
      const [st, setSt] = useState(null);
      const [busy, setBusy] = useState(null);
      const [error, setError] = useState(null);
      const load = useCallback(async () => {
        try { setSt(await api('/dsh-runtime-keeper/status')); } catch (e) { setError(String(e.message || e)); }
      }, []);
      useEffect(() => { load(); }, [load]);

      const act = async (kind, target) => {
        setBusy(kind); setError(null);
        try {
          const path = kind === 'check' ? '/dsh-runtime-keeper/check'
            : kind === 'rollback' ? '/dsh-runtime-keeper/rollback'
            : '/dsh-runtime-keeper/switch';
          const res = await api(path, {
            method: 'POST',
            body: kind === 'switch' ? JSON.stringify({ target }) : '{}',
          });
          if (kind === 'switch') setError(t('cli.switched', { v: res.to }));
          if (kind === 'rollback') setError(t('cli.rollbackDone', { v: res.to }));
          await load();
        } catch (e) { setError(t('cli.error', { e: String(e.message || e) })); }
        finally { setBusy(null); }
      };

      const cli = st && st.cli;
      const canSwitch = cli && cli.updateAvailable;
      const canRollback = st && (st.state && st.state.history || []).length > 0;
      return h('div', null,
        h('div', { style: rowStyle },
          h('span', { style: labelStyle }, t('cli.title')),
          h('span', { style: valueStyle },
            cli
              ? `${t('cli.installed')}: ${cli.installed} · ${t('cli.channel')}: ${cli.channel} · ${t('cli.available')}: ${cli.available ?? '—'}`
              : t('desktop.notFound')),
        ),
        h('div', { style: rowStyle },
          h('button', {
            style: busy === 'check' ? btnDisabled : btnStyle,
            disabled: busy === 'check',
            onClick: () => act('check'),
          }, busy === 'check' ? t('cli.checking') : t('cli.check')),
          canSwitch ? h('button', {
            style: busy === 'switch' ? btnDisabled : btnStyle,
            disabled: busy === 'switch',
            onClick: () => act('switch', cli.available),
          }, t('cli.switch')) : null,
          canRollback ? h('button', {
            style: busy === 'rollback' ? btnDisabled : btnStyle,
            disabled: busy === 'rollback',
            onClick: () => act('rollback'),
          }, t('cli.rollback')) : null,
          cli && !cli.updateAvailable ? h('span', { style: { fontSize: 12, opacity: 0.7 } }, t('cli.none')) : null,
        ),
        error ? h(StatusLine, { text: error }) : null,
      );
    }

    function NodeRow() {
      const [st, setSt] = useState(null);
      useEffect(() => { api('/dsh-runtime-keeper/status').then(setSt).catch(() => {}); }, []);
      const node = st && st.node;
      return h('div', { style: rowStyle },
        h('span', { style: labelStyle }, t('node.title')),
        h('span', { style: valueStyle },
          node
            ? `${t('node.version')}: ${node.version} · ${t('node.engines')}: ${node.engines ?? '—'} · ${t('node.path')}: ${node.path ?? '—'}`
            : t('common.loading')),
      );
    }

    function DesktopRow() {
      const [st, setSt] = useState(null);
      useEffect(() => { api('/dsh-runtime-keeper/status').then(setSt).catch(() => {}); }, []);
      const d = st && st.desktop;
      return h('div', null,
        h('div', { style: rowStyle },
          h('span', { style: labelStyle }, t('desktop.title')),
          h('span', { style: valueStyle },
            d && d.installed
              ? `${t('desktop.installed')}: ${d.installed.version} · ${t('desktop.stable')}: ${d.latest.stable?.version ?? '—'} · ${t('desktop.nightly')}: ${d.latest.nightly?.version ?? '—'}`
              : t('desktop.notFound')),
        ),
        d && d.downloadedZip
          ? h(StatusLine, { text: t('desktop.zip', { p: d.downloadedZip.split('/').pop() }) })
          : null,
        d && d.latest && d.latest.stable?.version && d.latest.stable.version === d.latest.nightly?.version
          ? h(StatusLine, { text: t('desktop.sameChannel') })
          : null,
      );
    }

    function RuntimeVersionsGroup(props) {
      const renderSlot = props && props.renderSlot;
      return h('div', { style: { display: 'flex', flexDirection: 'column' } },
        renderSlot ? renderSlot('settings.general.group.runtime-versions.item', {}) : null);
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('settings.general.group', () => ctx.slots.register({
          name: 'settings.general.group',
          id: 'runtime-versions',
          order: 70,
          label: () => t('group.title'),
          children: { 'settings.general.group.runtime-versions.item': { kind: 'list', scope: 'root' } },
        }, RuntimeVersionsGroup));

        ctx.slots.inject('settings.general.group.runtime-versions.item', () => ctx.slots.register({
          name: 'settings.general.group.runtime-versions.item',
          id: 'cli-version',
          order: 10,
          locale: NS,
        }, CliRow));

        ctx.slots.inject('settings.general.group.runtime-versions.item', () => ctx.slots.register({
          name: 'settings.general.group.runtime-versions.item',
          id: 'node-version',
          order: 20,
          locale: NS,
        }, NodeRow));

        ctx.slots.inject('settings.general.group.runtime-versions.item', () => ctx.slots.register({
          name: 'settings.general.group.runtime-versions.item',
          id: 'desktop-version',
          order: 30,
          locale: NS,
        }, DesktopRow));
      },
    };
  },
});
