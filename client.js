/**
 * 网关队列状态 · client half（1.0.0）
 *
 * 在会话输入框下方（conversation.composer.dock 席位）常驻一枚状态胶囊，
 * 每秒拉取本地队列代理的统计接口，显示四种状态之一：
 *
 *   🟢 空闲              —— 3 个槽位全可用，消息即发即走
 *   🔵 生成中 n/3        —— 有请求正在流式生成，暂无排队
 *   🟡 排队中 n          —— 有请求在等槽位（显示高优先/普通分级）
 *   🔴 代理未运行        —— 连不上 127.0.0.1:8788
 *
 * 点击胶囊展开详情面板：占槽、两级排队深度、累计请求、自动重试、
 * 上游 429 次数、平均排队秒数，并可一键打开代理的完整状态页。
 *
 * 架构边界：排队与"Codex 优先"发生在队列代理（网络层），本插件只做展示，
 * 不参与任何请求转发；数据每秒从本地代理读取，不发往任何外部地址。
 */

// 模块级状态：最近一次拉到的代理统计（调试口用）
let lastStats = null;

window.__ModuleLoader__.load({
  id: '@fanfan4589/dsh-queue-status',
  factory(require) {
    'use strict';

    const React = require('react');
    // createPortal 住在 react-dom 而不是 react（对照宿主 dsh-client-ui-approval 编译产物：
    // `let react_dom=require("react-dom"); open&&(0,react_dom.createPortal)(...)` 确认模块表自带）
    const { createPortal } = require('react-dom');
    const h = React.createElement;

    const NS = 'queueStatus';
    const STATS_URL = 'http://127.0.0.1:8788/__proxy/stats';
    const STATUS_URL = 'http://127.0.0.1:8788/__proxy/status';
    const POLL_MS = 1000;
    const ZH = {
      idle: '空闲',
      busy: '生成中 {active}/{max}',
      queued: '排队中 {n}',
      queuedHigh: '排队中 {n}（高优先 {h}）',
      offline: '代理未运行',
      openAria: '网关队列状态，点击查看详情',
      panelTitle: '网关队列代理',
      rowActive: '占槽',
      rowQueued: '排队中',
      rowHigh: '高优先',
      rowNormal: '普通',
      rowTotal: '累计请求',
      rowRetries: '自动重试',
      rowRejected: '上游 429',
      rowAvgQueue: '平均排队',
      seconds: '{n} 秒',
      openStatus: '打开状态页 ↗',
      hintLive: '数据来自本地代理，每秒刷新',
      hintOffline: '连不上 127.0.0.1:8788，代理可能没在运行',
    };

    const EN = {
      idle: 'Idle',
      busy: 'Generating {active}/{max}',
      queued: 'Queuing {n}',
      queuedHigh: 'Queuing {n} ({h} high priority)',
      offline: 'Proxy offline',
      openAria: 'Gateway queue status, click for details',
      panelTitle: 'Gateway queue proxy',
      rowActive: 'Slots in use',
      rowQueued: 'Queuing',
      rowHigh: 'High priority',
      rowNormal: 'Normal',
      rowTotal: 'Total requests',
      rowRetries: 'Auto retries',
      rowRejected: 'Upstream 429',
      rowAvgQueue: 'Avg wait',
      seconds: '{n} s',
      openStatus: 'Open status page ↗',
      hintLive: 'From the local proxy, refreshed every second',
      hintOffline: 'Cannot reach 127.0.0.1:8788 — the proxy may be down',
    };

    // 调试口：DevTools 里 __dshQueueStatus.stats() 看最近一次拉到的数据
    // （变量声明在工厂闭包内，句柄注册在文件末尾的模块作用域，见下）

    const COLORS = {
      idle: '#45c46a',
      busy: '#4da3ff',
      queued: '#f5b942',
      offline: '#e5534b',
    };

    function QueuePill(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => key;
      const [stats, setStats] = React.useState(null);
      const [offline, setOffline] = React.useState(false);
      const [open, setOpen] = React.useState(false);
      const rootRef = React.useRef(null);
      const panelRef = React.useRef(null);
      const [anchor, setAnchor] = React.useState(undefined);

      // 每秒拉一次代理统计；代理不可达时进入"代理未运行"态
      React.useEffect(() => {
        let alive = true;
        async function tick() {
          try {
            const res = await fetch(STATS_URL, { cache: 'no-store' });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();
            if (!alive) return;
            lastStats = data;
            setStats(data);
            setOffline(false);
          } catch (error) {
            if (!alive) return;
            setOffline(true);
          }
        }
        void tick();
        const timer = setInterval(() => void tick(), POLL_MS);
        return () => {
          alive = false;
          clearInterval(timer);
        };
      }, []);

      // 点击面板外部自动收起；Escape 关闭（面板 portal 到 body，需单独判断）
      React.useEffect(() => {
        if (!open) return undefined;
        function onDocMouseDown(event) {
          const target = event.target;
          if (!(target instanceof Node)) { setOpen(false); return; }
          if (rootRef.current && rootRef.current.contains(target)) return;
          if (panelRef.current && panelRef.current.contains(target)) return;
          setOpen(false);
        }
        function onKeyDown(event) {
          if (event.key === 'Escape') setOpen(false);
        }
        document.addEventListener('mousedown', onDocMouseDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
          document.removeEventListener('mousedown', onDocMouseDown);
          document.removeEventListener('keydown', onKeyDown);
        };
      }, [open]);

      // 面板用 position:fixed 挂到 body——composer 带 overflow:hidden 会裁 absolute 后代，
      // 坐标贴着胶囊量一次（照抄 unread-badge 的成熟做法），resize/scroll 时重算并做视口夹取
      React.useLayoutEffect(() => {
        if (!open) return undefined;
        const place = () => {
          const element = rootRef.current;
          if (element === null) return;
          const rect = element.getBoundingClientRect();
          const width = Math.min(320, Math.max(240, window.innerWidth - 16));
          setAnchor({
            left: Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8)),
            bottom: Math.max(8, window.innerHeight - rect.top + 8),
            width: width,
          });
        };
        place();
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        return () => {
          window.removeEventListener('resize', place);
          window.removeEventListener('scroll', place, true);
        };
      }, [open]);

      const queued = stats ? Number(stats.queued) || 0 : 0;
      const active = stats ? Number(stats.active) || 0 : 0;
      const max = stats ? Number(stats.concurrency) || 3 : 3;
      const high = stats ? Number(stats.queuedHigh) || 0 : 0;
      const normal = stats ? Number(stats.queuedNormal) || 0 : 0;

      let stateKey = 'idle';
      let label = t('idle');
      if (offline || !stats) {
        stateKey = 'offline';
        label = t('offline');
      } else if (queued > 0) {
        stateKey = 'queued';
        label = high > 0 ? t('queuedHigh', { n: queued, h: high }) : t('queued', { n: queued });
      } else if (active > 0) {
        stateKey = 'busy';
        label = t('busy', { active: active, max: max });
      }
      const dotColor = COLORS[stateKey];

      // 全部使用 body 层已定义的主题 token（修正：interactive-bg-secondary 在此上下文不解析，
      // 落进深色兜底造成"深底深字"）。label-primary/secondary/tertiary、bg-overlay 均已在
      // dsh-client-ui-theme 的 body{} 块中确认定义，随明暗主题自动切换。
      const labelMuted = 'var(--dsw-alias-label-tertiary, #6b7280)';
      const labelPrimary = 'var(--dsw-alias-label-primary, #111)';
      const labelSecondary = 'var(--dsw-alias-label-secondary, #4b5563)';
      const border = 'var(--dsw-alias-border-secondary, rgba(127,127,127,.22))';
      const surface = 'var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1, #fff))';

      const rows = stats
        ? [
            [t('rowActive'), active + ' / ' + max],
            [t('rowQueued'), String(queued)],
            [t('rowHigh'), String(high)],
            [t('rowNormal'), String(normal)],
            [t('rowTotal'), String(Number(stats.total) || 0)],
            [t('rowRetries'), String(Number(stats.retries) || 0)],
            [t('rowRejected'), String(Number(stats.upstreamRejected) || 0)],
            [
              t('rowAvgQueue'),
              t('seconds', { n: ((Number(stats.queueMsSum) || 0) / Math.max(1, Number(stats.total) || 1) / 1000).toFixed(1) }),
            ],
          ]
        : [];

      return h(
        'div',
        { ref: rootRef, style: { position: 'relative', display: 'inline-block', margin: '4px 0' } },
        // 组件级样式：随组件卸载一并移除；胶囊的 hover/focus 反馈（评审增强项 4）
        h(
          'style',
          null,
          '.dqs-pill:hover{filter:brightness(1.18)}' +
            '.dqs-pill:focus-visible{outline:2px solid var(--dsw-alias-brand-fill,#4da3ff);outline-offset:1px}',
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'dqs-pill',
            'aria-label': t('openAria'),
            'aria-expanded': open,
            onClick: () => setOpen(!open),
            style: {
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '3px 10px',
              borderRadius: '999px',
              border: '1px solid ' + border,
              background: 'transparent', // 参考插件同款：透明底 + 主题文字色，明暗主题都不会撞底色
              // 代理未运行时文字直接变红，告警不只靠 8px 圆点（评审增强项 3）
              color: stateKey === 'offline' ? COLORS.offline : labelSecondary,
              font: 'inherit',
              fontSize: '12px',
              lineHeight: '18px',
              cursor: 'pointer',
            },
          },
          h('span', {
            style: {
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              background: dotColor,
              flex: '0 0 auto',
            },
          }),
          h('span', { style: { whiteSpace: 'nowrap' } }, label),
        ),
        // 面板：portal 到 body + position:fixed，彻底避开 composer 带的 overflow:hidden 裁剪
        open && anchor !== undefined
          ? createPortal(
              h(
                'div',
                {
                  ref: panelRef,
                  role: 'dialog',
                  'aria-label': t('panelTitle'),
                  style: {
                    position: 'fixed',
                    left: anchor.left + 'px',
                    bottom: anchor.bottom + 'px',
                    width: anchor.width + 'px',
                    zIndex: 60,
                    maxHeight: 'min(60vh, 520px)',
                    overflow: 'auto',
                    boxSizing: 'border-box',
                    padding: '10px 12px',
                    borderRadius: '12px',
                    border: '1px solid ' + border,
                    background: surface,
                    color: labelPrimary,
                    boxShadow: '0 12px 32px rgba(0,0,0,.18)',
                  },
                },
              h(
                'div',
                {
                  style: {
                    fontSize: '12px',
                    fontWeight: '600',
                    color: labelPrimary,
                    marginBottom: '6px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  },
                },
                h('span', { style: { width: '8px', height: '8px', borderRadius: '50%', background: dotColor } }),
                t('panelTitle'),
              ),
              // 离线时不渲染过期数字，直接给断线提示（评审必须修复项 2）
              stats && !offline
                ? h(
                    'div',
                    { style: { display: 'grid', gridTemplateColumns: '1fr auto', rowGap: '3px', columnGap: '14px', fontSize: '12px' } },
                    rows.reduce((acc, row) => {
                      acc.push(
                        h('span', { key: row[0] + '-k', style: { color: labelMuted } }, row[0]),
                        h('span', { key: row[0] + '-v', style: { color: labelPrimary, textAlign: 'right', fontVariantNumeric: 'tabular-nums' } }, row[1]),
                      );
                      return acc;
                    }, []),
                  )
                : h('div', { style: { fontSize: '12px', color: labelMuted } }, t('hintOffline')),
              h(
                'div',
                { style: { marginTop: '8px', display: 'flex', justifyContent: 'space-between', gap: '10px' } },
                h('span', { style: { fontSize: '11px', color: labelMuted } }, stats && !offline ? t('hintLive') : ''),
                h(
                  'a',
                  {
                    href: STATUS_URL,
                    target: '_blank',
                    rel: 'noreferrer',
                    style: { fontSize: '11px', color: 'var(--dsw-alias-brand-fill, #4da3ff)', textDecoration: 'none' },
                  },
                  t('openStatus'),
                ),
              ),
            ),
              document.body,
            )
          : null,
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        // locale 注册返回清理函数，包进 effect 保证卸载时注销（评审必须修复项 1）
        ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'dsh-queue-status: dictionaries');
        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register(
            {
              name: 'conversation.composer.dock',
              id: 'queueStatus',
              order: 200,
              locale: NS,
              inject: () => ({ t: ctx.locale.bind(NS) }),
            },
            QueuePill,
          ),
        );
      },
    };
  },
});

// 调试口（和 unread-badge 同一路数）
try {
  window.__dshQueueStatus = {
    version: '1.0.0',
    stats: () => lastStats,
  };
} catch (error) {
  /* DevTools 不可用时忽略 */
}