/* eslint-disable */
/**
 * 数字员工技能市场 —— DSH Web（浏览器）半边
 *
 * 数据全部来自 Host 半边开的同源接口 /digitstaff-market/api/*（见 index.js）：
 *   GET  list         市场目录（Host 侧拉 + 缓存 10 分钟）
 *   POST install      下载 zip → 校验 → 解压 → 写 $DSH_HOME/skills/<name>/
 *   POST uninstall    删除已装目录
 *   GET  installed    已装列表（读注册表 + 校验目录是否还在）
 *   GET  status       诊断信息
 *
 * 连不上 Host 时会退化到内置的 10 条示例数据，并在顶部明确写出失败原因。
 */
window.__ModuleLoader__.load({
  id: '@digitstaff/dsh-skill-market',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'digitstaff-market'
    const PANEL_ID = 'digitstaff-market'
    const API_ROOT = '/digitstaff-market/api/'
    const RPC_CHANNEL = '/digitstaff'

    /* ───────────────────────── 文案 ───────────────────────── */

    const zh = {
      panel: '技能市场',
      'page.title': '技能市场',
      'page.subtitle': '浏览并安装技能，装好后在对话里输入 /技能名 直接调用。',
      'search.placeholder': '搜索技能名称、描述或作者…',
      refresh: '刷新',
      'installed.count': '已安装 {n}',
      'hero.kicker': 'DIGITSTAFF',
      'hero.brand': '数字员工',
      'hero.tagline': '在对话里输入 /技能名 即可调用已安装的技能',
      'hero.website': '官网 ↗',
      'source.sample': '示例数据 · 共 {n} 条',
      'pager.info': '第 {page}/{pages} 页 · 共 {total} 条',
      'pager.prev': '上一页',
      'pager.next': '下一页',
      'pager.size': '{n} 条/页',
      'footer.company': '数字员工 · 广州市天河区',
      'detail.website': '在官网查看',
      'source.api': '市场数据 · 共 {n} 条 · 更新于 {time}',
      'theme.toDark': '切换深色',
      'theme.toLight': '切换浅色',
      'source.stale': '（缓存可能过期）',
      'source.fallback': '连不上市场接口：{message} —— 当前显示 {n} 条示例数据',
      'source.loading': '正在载入市场目录…',
      loading: '加载中…',
      install: '安装',
      installing: '安装中…',
      installed: '已安装',
      uninstall: '卸载',
      'uninstall.confirm': '确定卸载「{name}」？会删除 {path} 下的技能目录。',
      'install.confirm.title': '确认安装「{name}」',
      'install.confirm.source': '来源：{source}',
      'install.confirm.version': '版本：{version}',
      'install.confirm.sha256': 'SHA-256：{sha}',
      'install.confirm.target': '安装到：{target}',
      'install.confirm.fingerprint.verified': '完整性：已按市场登记的 SHA-256 校验通过',
      'install.confirm.fingerprint.unverified': '完整性：市场未提供指纹，本次不做 SHA-256 校验',
      'install.confirm.signature.ok': '身份验签：通过',
      'install.confirm.signature.fail': '身份验签：未通过（{reason}）',
      'card.downloads': '{n} 次下载',
      'cat.all': '全部',
      empty: '没有匹配的技能，换个关键词或分类试试。',
      'detail.close': '关闭',
      'detail.version': '版本',
      'detail.security': '权限',
      'detail.downloads': '下载量',
      'detail.author': '作者',
      'detail.hierarchy': '层级',
      'detail.scope': '作用域',
      'detail.category': '分类',
      'detail.platform': '来源',
      'detail.usage': '使用方式',
      'detail.usage.body': '装好后在输入框输入 /{slug} 加载该技能完整指令；模型在需要时也会自己选用。',
      'detail.preview': 'SKILL.md',
      'detail.preview.empty': 'SKILL.md 正文在安装时从技能包读取；先点「安装」即可看到真实内容。',
      'detail.installed': '本机路径',
      'detail.fingerprint': '完整性',
      'detail.verified': '签名',
      'detail.verified.yes': 'Ed25519 验证通过',
      'detail.verified.no': '未通过 / 未签发{reason}',
      'detail.verified.unknown': '未取到验签结果',
      'detail.fingerprint.verified': 'SHA-256 已比对',
      'detail.fingerprint.skipped': '外部托管，跳过校验（既定策略）',
      'toast.installed':
        '「{name}」已安装到 {path}。若 / 菜单还没列出它，新开一个会话即可（DSH 的菜单有缓存）',
      'detail.copy': '复制 /{slug}',
      'toast.copied': '已复制 {text}，粘贴到输入框回车即可',
      'toast.copyFailed': '复制失败，请手动输入 {text}',
      'toast.uninstalled': '「{name}」已卸载',
      'toast.uninstalledMissing': '「{name}」已经不在本机（无需再卸载）',
      'toast.failed': '操作失败：{message}',
      'footer': '数据来源：{source} · 显示 {shown}/{total} 条',
    }

    const en = {
      panel: 'Skill Market',
      'page.title': 'Skill Market',
      'page.subtitle': 'Browse and install skills, then call them with /skill-name in the chat.',
      'search.placeholder': 'Search by name, description or author…',
      refresh: 'Refresh',
      'installed.count': '{n} installed',
      'hero.kicker': 'DIGITSTAFF',
      'hero.brand': 'Digitstaff',
      'hero.tagline': 'Type /skill-name in the chat to use an installed skill',
      'hero.website': 'Website ↗',
      'source.sample': 'Sample data · {n} skills',
      'pager.info': 'Page {page} of {pages} · {total} skills',
      'pager.prev': 'Prev',
      'pager.next': 'Next',
      'pager.size': '{n} / page',
      'footer.company': 'Digitstaff · Tianhe, Guangzhou',
      'detail.website': 'View on website',
      'source.api': 'Market data · {n} skills · updated {time}',
      'theme.toDark': 'Switch to dark',
      'theme.toLight': 'Switch to light',
      'source.stale': ' (cache may be stale)',
      'source.fallback': 'Market API unreachable: {message} — showing {n} sample skills',
      'source.loading': 'Loading market catalog…',
      loading: 'Loading…',
      install: 'Install',
      installing: 'Installing…',
      installed: 'Installed',
      uninstall: 'Remove',
      'uninstall.confirm': 'Remove "{name}"? This deletes the skill folder under {path}.',
      'install.confirm.title': 'Install "{name}"?',
      'install.confirm.source': 'Source: {source}',
      'install.confirm.version': 'Version: {version}',
      'install.confirm.sha256': 'SHA-256: {sha}',
      'install.confirm.target': 'Install to: {target}',
      'install.confirm.fingerprint.verified': 'Integrity: matches the registered SHA-256',
      'install.confirm.fingerprint.unverified': 'Integrity: no fingerprint from the market — no SHA-256 check this time',
      'install.confirm.signature.ok': 'Identity signature: verified',
      'install.confirm.signature.fail': 'Identity signature: not verified ({reason})',
      'card.downloads': '{n} downloads',
      'cat.all': 'All',
      empty: 'No matching skills. Try another keyword or category.',
      'detail.close': 'Close',
      'detail.version': 'Version',
      'detail.security': 'Access',
      'detail.downloads': 'Downloads',
      'detail.author': 'Author',
      'detail.hierarchy': 'Level',
      'detail.scope': 'Scope',
      'detail.category': 'Category',
      'detail.platform': 'Source',
      'detail.usage': 'How to use',
      'detail.usage.body': 'After install, type /{slug} to load the full instructions; the model may also pick it automatically.',
      'detail.preview': 'SKILL.md',
      'detail.preview.empty': 'The SKILL.md body is read from the zip at install time. Hit Install first to see the real content.',
      'detail.installed': 'Local path',
      'detail.fingerprint': 'Integrity',
      'detail.verified': 'Signature',
      'detail.verified.yes': 'Ed25519 verified',
      'detail.verified.no': 'Failed / not issued{reason}',
      'detail.verified.unknown': 'No verification result',
      'detail.fingerprint.verified': 'SHA-256 matched',
      'detail.fingerprint.skipped': 'Externally hosted, check skipped (policy)',
      'toast.installed':
        '"{name}" installed to {path}. If the / menu does not list it yet, open a new session (the menu is cached).',
      'detail.copy': 'Copy /{slug}',
      'toast.copied': 'Copied {text} — paste it into the composer and press Enter',
      'toast.copyFailed': 'Copy failed, type {text} manually',
      'toast.uninstalled': '"{name}" removed',
      'toast.uninstalledMissing': '"{name}" is no longer installed',
      'toast.failed': 'Failed: {message}',
      'footer': 'Source: {source} · {shown}/{total} shown',
    }

    /* ───────────────────────── 离线示例数据（仅接口不可达时使用） ───────────────────────── */

    const SAMPLE_SKILLS = [
      { id: 'sample-1', name: 'Load Tester', cName: '接口压力测试工具', description: '示例数据：模拟大量并发访问，测出系统承载上限。', category: '开发与工程', version: '2.0.3', downloads: 3666, security: '读文件', author: 'xueyetianya', hierarchy: '指令', scope: '专用', iconUrl: null, isHot: true, sample: true },
      { id: 'sample-2', name: 'Legal Document Generator', cName: '法律文书生成', description: '示例数据：按模板起草合同与协议。', category: '办公与生产力', version: '6.0.1', downloads: 3447, security: '读写文件', author: 'cnyezi', hierarchy: '指令', scope: '专用', iconUrl: null, isHot: false, sample: true },
      { id: 'sample-3', name: 'Mixpanel', cName: '行为洞察工具', description: '示例数据：用户行为与转化分析。', category: '内容与信息处理', version: '1.0.1', downloads: 3499, security: '联网', author: 'ivangdavila', hierarchy: '认知', scope: '通用', iconUrl: null, isHot: false, sample: true },
      { id: 'sample-4', name: 'Password Manager', cName: '密码管理工具', description: '示例数据：安全存储账号密码。', category: '系统与数据', version: '1.0.4', downloads: 2543, security: '读写文件', author: 'xueyetianya', hierarchy: '指令', scope: '专用', iconUrl: null, isHot: false, sample: true },
      { id: 'sample-5', name: 'A Stock Analysis', cName: 'A 股分析', description: '示例数据：多指标测算 A 股估值与风险。', category: '系统与数据', version: '1.1.0', downloads: 1240, security: '联网', author: 'cnyezi', hierarchy: '校验', scope: '专用', iconUrl: null, isHot: true, sample: true },
      { id: 'sample-6', name: 'Hugging-Face', cName: '模型库助手', description: '示例数据：检索与部署预训练模型。', category: '开发与工程', version: '1.0.0', downloads: 2397, security: '联网', author: 'oikouk', hierarchy: '认知', scope: '通用', iconUrl: null, isHot: false, sample: true },
      { id: 'sample-7', name: 'Calorie Tracker', cName: '卡路里日记', description: '示例数据：记录饮食并统计热量。', category: '生活实用', version: '1.0.3', downloads: 529, security: '读文件', author: 'ivangdavila', hierarchy: '指令', scope: '通用', iconUrl: null, isHot: false, sample: true },
      { id: 'sample-8', name: 'Clawringhouse Shopping', cName: '智能购物管家', description: '示例数据：按预算比价选品。', category: '内容与信息处理', version: '1.0.0', downloads: 729, security: '联网', author: 'community', hierarchy: '指令', scope: '通用', iconUrl: null, isHot: false, sample: true },
      { id: 'sample-9', name: 'Financial Calculator', cName: '财务计算器', description: '示例数据：NPV / IRR / 折旧口径统一计算。', category: '办公与生产力', version: '1.0.0', downloads: 812, security: '读文件', author: 'digitstaff', hierarchy: '校验', scope: '通用', iconUrl: null, isHot: false, sample: true },
      { id: 'sample-10', name: 'Arxiv Translate', cName: '论文翻译', description: '示例数据：arXiv 论文分段落翻译。', category: '内容与信息处理', version: '1.0.0', downloads: 1560, security: '联网', author: 'community', hierarchy: '认知', scope: '通用', iconUrl: null, isHot: false, sample: true },
    ]

    /** 每页条数可选项（分页器右侧下拉）。 */
    const PAGE_SIZES = [24, 48, 96]

    /* ───────────────────────── 样式（品牌层 + DSH 语义 token） ───────────────────────── */

    const CSS = [
      /* 黑白基调：两套 token，切主题靠根节点的 data-dsm-theme */
      '.dsm-root{display:flex;flex-direction:column;height:100%;min-height:0;font-size:13px;background:var(--dsm-page);color:var(--dsm-ink);--dsm-ink:#111827;--dsm-mid:#5f6368;--dsm-dim:#9aa0a6;--dsm-line:#e8e8ea;--dsm-line2:#cfcfd4;--dsm-surface:#fff;--dsm-surface2:#f6f6f7;--dsm-page:#fff;--dsm-solid:#0b0b0f;--dsm-onSolid:#fff;--dsm-ring:rgba(17,24,39,.12);--dsm-hero:#000;--dsm-heroSub:rgba(255,255,255,.62)}',
      '.dsm-root[data-dsm-theme="dark"]{--dsm-ink:#f2f2f5;--dsm-mid:#a5a5ae;--dsm-dim:#75757f;--dsm-line:#26262d;--dsm-line2:#3b3b45;--dsm-surface:#151519;--dsm-surface2:#1d1d23;--dsm-page:#0b0b0e;--dsm-solid:#f2f2f5;--dsm-onSolid:#0b0b0e;--dsm-ring:rgba(255,255,255,.16);--dsm-hero:#050507;--dsm-heroSub:rgba(255,255,255,.55)}',

      /* ── 品牌深色头 ── */
      '.dsm-hero{position:relative;flex:none;overflow:hidden;color:#fff;background:var(--dsm-hero);box-shadow:inset 0 -1px 0 rgba(255,255,255,.08)}',
      '.dsm-hero::after{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(560px 180px at 92% -40%,rgba(255,255,255,.1),transparent 62%)}',
      '.dsm-heroIn{position:relative;z-index:1;padding:18px 20px 14px}',
      '.dsm-heroTop{display:flex;align-items:center;gap:11px}',
      '.dsm-markBox{flex:none;width:36px;height:36px;border-radius:11px;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16);color:#fff}',
      '.dsm-wm{min-width:0}',
      '.dsm-kicker{font-size:10px;line-height:13px;letter-spacing:1.6px;color:rgba(255,255,255,.5)}',
      '.dsm-htitle{font-size:16px;font-weight:600;line-height:23px;letter-spacing:.2px}',
      '.dsm-htitle i{font-style:normal;font-weight:400;color:rgba(255,255,255,.42);margin:0 5px}',
      '.dsm-heroRight{margin-left:auto;display:flex;align-items:center;gap:8px;flex:none}',
      '.dsm-hbtn{font:inherit;font-size:12px;line-height:18px;padding:5px 12px;border-radius:999px;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.06);color:#fff}',
      '.dsm-hbtn:hover{background:rgba(255,255,255,.14);border-color:rgba(255,255,255,.34)}',
      '.dsm-hbtn[disabled]{opacity:.5;cursor:default}',
      '.dsm-hbtn.solid{border-color:transparent;background:#fff;color:#0b0b0f;font-weight:500}',
      '.dsm-hbtn.solid:hover{background:#f0f0f2}',
      '.dsm-iconbtn{flex:none;width:28px;height:28px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:999px;cursor:pointer;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.06);color:#fff}',
      '.dsm-iconbtn:hover{background:rgba(255,255,255,.16);border-color:rgba(255,255,255,.36)}',
      '.dsm-hstat{margin-top:12px;display:flex;align-items:center;gap:14px;flex-wrap:wrap;font-size:11.5px;line-height:17px;color:rgba(255,255,255,.62)}',
      '.dsm-hstat b{color:#fff;font-weight:600}',
      '.dsm-pulse{width:6px;height:6px;border-radius:50%;background:#fff;box-shadow:0 0 0 3px rgba(255,255,255,.18);display:inline-block;margin-right:6px;vertical-align:1px}',
      '.dsm-hint{margin-top:8px;font-size:11.5px;line-height:17px;color:rgba(255,255,255,.5)}',
      '.dsm-hint code{font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:11px;padding:1px 5px;border-radius:4px;background:rgba(255,255,255,.1);color:#fff}',

      /* ── 离线告警（深色头之外，保证可见） ── */
      '.dsm-alert{flex:none;margin:10px 20px 0;padding:8px 11px;border-radius:8px;font-size:12px;line-height:18px;color:var(--dsm-onSolid);background:var(--dsm-solid)}',
      '.dsm-alert b{font-weight:600}',

      /* ── 内容区 ── */
      '.dsm-body{flex:1;min-height:0;display:flex;flex-direction:column;padding:0 20px}',
      '.dsm-toolbar{flex:none;display:flex;align-items:center;gap:10px;padding-top:14px}',
      '.dsm-search{flex:1;min-width:120px;display:flex;align-items:center;gap:8px;padding:7px 11px;border:1px solid var(--dsm-line);border-radius:10px;background:var(--dsm-surface)}',
      '.dsm-search:focus-within{border-color:var(--dsm-solid);box-shadow:0 0 0 3px var(--dsm-ring)}',
      '.dsm-search span{font-size:13px;color:var(--dsm-dim)}',
      '.dsm-search input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:inherit;font:inherit;font-size:13px}',
      '.dsm-search input::placeholder{color:var(--dsm-dim)}',
      '.dsm-chips{flex:none;display:flex;gap:7px;overflow-x:auto;padding:12px 0 2px;scrollbar-width:none}',
      '.dsm-chips::-webkit-scrollbar{display:none}',
      '.dsm-chip{white-space:nowrap;font:inherit;font-size:12px;line-height:20px;padding:4px 13px;border-radius:999px;border:1px solid var(--dsm-line);background:var(--dsm-surface);color:var(--dsm-mid);cursor:pointer}',
      '.dsm-chip:hover{border-color:var(--dsm-line2);color:var(--dsm-ink)}',
      '.dsm-chip.on{border-color:transparent;color:var(--dsm-onSolid);font-weight:500;background:var(--dsm-solid);box-shadow:0 1px 2px rgba(0,0,0,.18)}',
      '.dsm-grid{flex:1;min-height:0;overflow:auto;padding:14px 0 18px;display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:13px;align-content:start}',

      /* ── 卡片 ── */
      '.dsm-card{display:flex;flex-direction:column;gap:9px;padding:14px;border:1px solid var(--dsm-line);border-radius:14px;background:var(--dsm-surface);cursor:pointer;text-align:left;transition:transform .16s,box-shadow .16s,border-color .16s}',
      '.dsm-card:hover{transform:translateY(-2px);border-color:var(--dsm-line2);box-shadow:0 8px 22px var(--dsm-ring)}',
      '.dsm-cardTop{display:flex;align-items:center;gap:11px;min-width:0}',
      '.dsm-ph{flex:none;width:40px;height:40px;display:flex;align-items:center;justify-content:center;border-radius:11px;border:1px solid var(--dsm-line);background:var(--dsm-surface2);color:var(--dsm-mid);font-size:13px;font-weight:600;overflow:hidden}',
      '.dsm-ph img{width:100%;height:100%;object-fit:cover;display:block}',
      '.dsm-nameWrap{min-width:0}',
      '.dsm-name{font-size:13.5px;font-weight:600;line-height:20px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dsm-cat{font-size:11px;line-height:16px;color:var(--dsm-mid);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dsm-desc{font-size:12px;line-height:18.5px;color:var(--dsm-mid);min-height:37px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
      '.dsm-tags{display:flex;flex-wrap:wrap;gap:6px}',
      '.dsm-tag{font-size:11px;line-height:17px;padding:0 7px;border-radius:5px;border:1px solid var(--dsm-line);background:var(--dsm-surface2);color:var(--dsm-mid)}',
      '.dsm-tag.hot{border-color:transparent;color:var(--dsm-onSolid);background:var(--dsm-solid);font-weight:500}',
      '.dsm-tag.done{border:1px solid var(--dsm-line2);font-weight:500;color:var(--dsm-ink);background:transparent}',
      '.dsm-cardFoot{margin-top:auto;display:flex;align-items:center;gap:8px}',
      '.dsm-count{font-size:11px;line-height:16px;color:var(--dsm-dim)}',

      /* ── 按钮 ── */
      '.dsm-btn{font:inherit;font-size:12px;line-height:18px;padding:5px 13px;border-radius:9px;border:1px solid var(--dsm-line);background:transparent;color:var(--dsm-ink);cursor:pointer;transition:background .14s,border-color .14s}',
      '.dsm-btn:hover{background:var(--dsm-surface2)}',
      '.dsm-btn.primary{border-color:transparent;color:var(--dsm-onSolid);background:var(--dsm-solid);box-shadow:0 1px 2px rgba(0,0,0,.16)}',
      '.dsm-btn.primary:hover{opacity:.86;box-shadow:0 3px 10px rgba(0,0,0,.2)}',
      '.dsm-btn[disabled]{opacity:.55;cursor:default}',
      '.dsm-cardFoot .dsm-btn{margin-left:auto}',

      '.dsm-empty{grid-column:1/-1;padding:48px 0;text-align:center;color:var(--dsm-mid);font-size:12px}',

      /* ── 分页 ── */
      '.dsm-pager{flex:none;display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 20px 12px;border-top:1px solid var(--dsm-line)}',
      '.dsm-pagerInfo{font-size:11.5px;line-height:18px;color:var(--dsm-mid)}',
      '.dsm-pagerInfo b{color:var(--dsm-ink);font-weight:600}',
      '.dsm-pagerBtns{margin-left:auto;display:flex;align-items:center;gap:5px;flex-wrap:wrap}',
      '.dsm-pg{min-width:29px;height:27px;padding:0 8px;font:inherit;font-size:12px;line-height:25px;border-radius:8px;border:1px solid var(--dsm-line);background:transparent;color:var(--dsm-mid);cursor:pointer}',
      '.dsm-pg:hover:not(:disabled){border-color:var(--dsm-line2);color:var(--dsm-ink)}',
      '.dsm-pg.on{border-color:transparent;color:var(--dsm-onSolid);background:var(--dsm-solid);font-weight:600}',
      '.dsm-pg:disabled{opacity:.4;cursor:default}',
      '.dsm-pg.gap{border-color:transparent;background:transparent;cursor:default;color:var(--dsm-dim)}',
      '.dsm-size{font:inherit;font-size:11.5px;padding:3px 7px;border-radius:8px;border:1px solid var(--dsm-line);background:transparent;color:var(--dsm-mid)}',

      /* ── 页脚 ── */
      '.dsm-foot{flex:none;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:11px 20px;border-top:1px solid var(--dsm-line);font-size:11px;line-height:16px;color:var(--dsm-dim)}',
      '.dsm-foot a{color:var(--dsm-mid);text-decoration:none}',
      '.dsm-foot a:hover{color:var(--dsm-ink)}',
      '.dsm-foot .dsm-footRight{margin-left:auto;display:flex;gap:12px;align-items:center}',

      /* ── 详情弹层 ── */
      '.dsm-mask{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(8,8,12,.52)}',
      '.dsm-modal{width:min(640px,100%);max-height:84vh;overflow:auto;border-radius:16px;border:1px solid var(--dsm-line);background:var(--dsm-surface);box-shadow:0 18px 50px rgba(0,0,0,.34)}',
      '.dsm-modalTop{height:3px;background:var(--dsm-solid)}',
      '.dsm-modalIn{padding:18px}',
      '.dsm-modalHead{display:flex;align-items:flex-start;gap:12px}',
      '.dsm-mTitle{font-size:16.5px;font-weight:600;line-height:24px}',
      '.dsm-mSub{font-size:12px;line-height:18px;color:var(--dsm-mid);margin-top:1px}',
      '.dsm-modalHead .dsm-headRight{margin-left:auto;display:flex;gap:8px;flex:none}',
      '.dsm-row{display:flex;flex-wrap:wrap;gap:16px;margin-top:14px}',
      '.dsm-kv{font-size:12px;line-height:19px;color:var(--dsm-mid)}',
      '.dsm-kv b{color:var(--dsm-ink);font-weight:600}',
      '.dsm-sectTitle{margin-top:18px;font-size:12px;font-weight:600;line-height:18px}',
      '.dsm-pre{margin:7px 0 0;padding:11px;border-radius:9px;border:1px solid var(--dsm-line);background:var(--dsm-surface2);color:var(--dsm-mid);font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:11.5px;line-height:18px;white-space:pre-wrap;word-break:break-word;max-height:200px;overflow:auto}',
      '.dsm-link{color:var(--dsm-ink);text-decoration:underline;text-underline-offset:2px}',
      '.dsm-link:hover{text-decoration:underline}',

      '.dsm-toast{position:fixed;left:50%;bottom:32px;transform:translateX(-50%);z-index:80;max-width:70vw;padding:9px 16px;border-radius:999px;background:var(--dsm-solid);color:var(--dsm-onSolid);font-size:12px;line-height:18px;box-shadow:0 10px 30px rgba(0,0,0,.28)}',

      '@media (max-width:720px){.dsm-grid{grid-template-columns:1fr}.dsm-heroIn,.dsm-body,.dsm-pager,.dsm-foot{padding-left:14px;padding-right:14px}.dsm-htitle{font-size:15px}}',
    ].join('')

    /* ───────────────────────── Host 调用 ───────────────────────── */

    /**
     * 候选的 Host 地址，按代价从低到高：
     *   ① 页面自身的 origin —— 桌面版是自定义 scheme（如 dsh-app://app），
     *      该 scheme 的协议处理器会把请转发给 Host，等价同源，不触发 CORS；
     *   ② __DSH_TRANSPORT__.streamBaseUrl —— 直接打 Host 的 HTTP 端口，
     *      从自定义 scheme 页面出发属于跨域，浏览器可能直接拦（Failed to fetch）。
     */
    function candidateBases() {
      const bases = []
      if (typeof location !== 'undefined' && location.origin && location.origin !== 'null') {
        bases.push(`${location.origin}/`)
      }
      const transport = globalThis.__DSH_TRANSPORT__
      if (transport && typeof transport.streamBaseUrl === 'string' && transport.streamBaseUrl) {
        const base = transport.streamBaseUrl.endsWith('/')
          ? transport.streamBaseUrl
          : `${transport.streamBaseUrl}/`
        bases.push(base)
      }
      return bases.filter((value, index, all) => value && all.indexOf(value) === index)
    }

    let resolvedBase = ''
    /** 首选通道：DSH 的 Connection RPC（由 apply 注入；拿不到就退回 HTTP）。 */
    let rpcBridge = null
    let lastTransportError = ''
    let lastRpcPreview = ''

    function envInfo() {
      const transport = globalThis.__DSH_TRANSPORT__
      return {
        href: typeof location !== 'undefined' ? location.href : 'n/a',
        origin: typeof location !== 'undefined' ? location.origin : 'n/a',
        streamBaseUrl: (transport && transport.streamBaseUrl) || '',
        rpc: rpcBridge ? 'connection.rpc' : 'unavailable',
        rpcPreview: lastRpcPreview,
        resolvedBase,
      }
    }

    async function callOnce(base, endpoint, payload, method) {
      // GET 的参数走 query（RPC 那边不接受带 ? 的 endpoint，这里保持一致）
      const search = method === 'GET' && payload && payload.refresh ? '?refresh=1' : ''
      const url = new URL(`/${API_ROOT.replace(/^\//, '')}${endpoint}${search}`, base).toString()
      const init = { method, headers: { accept: 'application/json' } }
      if (method === 'POST') {
        init.headers['content-type'] = 'application/json'
        init.headers['x-dsh-skill-market'] = '1'
        init.body = JSON.stringify(payload ?? {})
      }
      const response = await fetch(url, init)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      let body
      try {
        body = await response.json()
      } catch {
        throw new Error('返回的不是 JSON（被 SPA 兜底页接走了，说明 Host 半边没注册上路由）')
      }
      if (!body || body.ok !== true) {
        const message = body && body.error && body.error.message ? body.error.message : '未知错误'
        throw new Error(message)
      }
      return body.data
    }

    /** 把 RPC 返回包裁成一句话，方便排错时看清它到底回了什么。 */
    function previewOf(value) {
      try {
        const text = typeof value === 'string' ? value : JSON.stringify(value)
        return String(text ?? 'undefined').slice(0, 240)
      } catch {
        return String(value)
      }
    }

    async function hostCall(endpoint, payload, method = 'POST') {
      const tried = []

      // ① 先走 DSH 自己的 RPC 通道：和内置插件同一条链路，不涉及跨域
      if (rpcBridge) {
        try {
          const body = await rpcBridge(endpoint, payload ?? {})
          lastRpcPreview = previewOf(body)
          // Connection RPC 的成功包是 { ok:true, value }（HTTP 那条是 { ok:true, data }），两种都认
          const value = body && body.value !== undefined ? body.value : body && body.data
          if (body && body.ok === true && value !== undefined && value !== null) return value
          throw new Error(`返回不含 value：${lastRpcPreview}`)
        } catch (error) {
          tried.push(`connection.rpc → ${String(error && error.message ? error.message : error)}`)
        }
      }

      // ② 退回 HTTP（Host 半边也注册了同名接口）
      for (const base of resolvedBase ? [resolvedBase] : candidateBases()) {
        try {
          const data = await callOnce(base, endpoint, payload, method)
          resolvedBase = base
          return data
        } catch (error) {
          tried.push(`${base} → ${String(error && error.message ? error.message : error)}`)
        }
      }

      lastTransportError = tried.join('；') || '没有可用的 Host 通道'
      throw new Error(lastTransportError)
    }

    /* ───────────────────────── 小组件 ───────────────────────── */

    /** 品牌标：四块圆角方块左右交错（digitstaff 官网标志的几何复刻，currentColor 适配主题）。 */
    function MarketIcon(props) {
      const size = (props && props.size) || 18
      const w = Math.max(7, Math.round(size * 0.52))
      return h(
        'svg',
        { width: w, height: size, viewBox: '0 0 13 26', fill: 'currentColor', 'aria-hidden': 'true' },
        h('rect', { x: 6.8, y: 0.6, width: 5.6, height: 5.6, rx: 1.4 }),
        h('rect', { x: 0.6, y: 7.0, width: 5.6, height: 5.6, rx: 1.4 }),
        h('rect', { x: 6.8, y: 13.4, width: 5.6, height: 5.6, rx: 1.4 }),
        h('rect', { x: 0.6, y: 19.8, width: 5.6, height: 5.6, rx: 1.4 }),
      )
    }

    /** 分页号窗口：1 … 4 5 [6] 7 8 … 29 */
    function pageWindow(current, pages) {
      if (pages <= 7) {
        const all = []
        for (let i = 1; i <= pages; i += 1) all.push(i)
        return all
      }
      const picked = new Set([1, pages])
      for (let i = current - 2; i <= current + 2; i += 1) {
        if (i >= 1 && i <= pages) picked.add(i)
      }
      const sorted = [...picked].sort((a, b) => a - b)
      const out = []
      for (let i = 0; i < sorted.length; i += 1) {
        if (i > 0 && sorted[i] - sorted[i - 1] > 1) out.push('...')
        out.push(sorted[i])
      }
      return out
    }

    /** 深浅色切换图标：当前浅色 → 显示月亮；当前深色 → 显示太阳。 */
    function ThemeIcon({ dark }) {
      if (dark) {
        return h(
          'svg',
          {
            width: 14,
            height: 14,
            viewBox: '0 0 16 16',
            fill: 'none',
            stroke: 'currentColor',
            strokeWidth: 1.3,
            strokeLinecap: 'round',
            'aria-hidden': 'true',
          },
          h('circle', { cx: 8, cy: 8, r: 3 }),
          h('path', {
            d: 'M8 1.3v1.5M8 13.2v1.5M1.3 8h1.5M13.2 8h1.5M3.3 3.3l1.1 1.1M11.6 11.6l1.1 1.1M12.7 3.3l-1.1 1.1M4.4 11.6l-1.1 1.1',
          }),
        )
      }
      return h(
        'svg',
        { width: 14, height: 14, viewBox: '0 0 16 16', 'aria-hidden': 'true' },
        h('path', { d: 'M13.4 9.9A5.6 5.6 0 0 1 6.1 2.6a5.9 5.9 0 1 0 7.3 7.3Z', fill: 'currentColor' }),
      )
    }

    /** 主题偏好存在 localStorage，刷新后保持。 */
    const THEME_KEY = 'digitstaff-market-theme'
    function readStoredTheme() {
      try {
        return window.localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'
      } catch {
        return 'light'
      }
    }

    function SkillIcon({ skill }) {
      const [broken, setBroken] = React.useState(false)
      const src = skill.iconUrl
      if (src && !broken) {
        return h(
          'span',
          { className: 'dsm-ph', style: { border: 'none' } },
          h('img', { src, alt: skill.cName || skill.name, loading: 'lazy', onError: () => setBroken(true) }),
        )
      }
      const letter = (skill.cName || skill.name || '?').slice(0, 1)
      return h('span', { className: 'dsm-ph', title: '图标占位' }, letter)
    }

    function Tag({ children, variant }) {
      return h('span', { className: variant ? `dsm-tag ${variant}` : 'dsm-tag' }, children)
    }

    function SkillCard({ skill, t, record, busy, onOpen, onInstall }) {
      const installed = Boolean(record)
      const primary = skill.name || skill.cName
      const secondary = [skill.cName, skill.version ? `v${skill.version}` : ''].filter(Boolean).join(' · ')
      return h(
        'div',
        {
          className: 'dsm-card',
          role: 'button',
          tabIndex: 0,
          onClick: () => onOpen(skill),
          onKeyDown: (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              onOpen(skill)
            }
          },
        },
        h(
          'div',
          { className: 'dsm-cardTop' },
          h(SkillIcon, { skill }),
          h(
            'div',
            { className: 'dsm-nameWrap' },
            // 主标题用英文名，副标题用中文名 + 版本（大号字是英文，中文在其下方）
            h('div', { className: 'dsm-name' }, primary),
            h('div', { className: 'dsm-cat' }, secondary),
          ),
        ),
        h('div', { className: 'dsm-desc' }, skill.description),
        h(
          'div',
          { className: 'dsm-tags' },
          skill.category ? h(Tag, null, skill.category) : null,
          skill.security ? h(Tag, null, skill.security) : null,
          skill.isHot ? h(Tag, { variant: 'hot' }, '热门') : null,
          installed ? h(Tag, { variant: 'done' }, '已装') : null,
        ),
        h(
          'div',
          { className: 'dsm-cardFoot' },
          h('span', { className: 'dsm-count' }, t('card.downloads', { n: skill.downloads || 0 })),
          h(
            'button',
            {
              type: 'button',
              className: installed ? 'dsm-btn' : 'dsm-btn primary',
              disabled: busy || Boolean(skill.sample),
              onClick: (event) => {
                event.stopPropagation()
                onInstall(skill)
              },
            },
            busy ? t('installing') : installed ? t('installed') : t('install'),
          ),
        ),
      )
    }

    function DetailModal({ skill, t, record, busy, preview, onClose, onInstall, onCopy }) {
      React.useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape') onClose()
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [onClose])

      const rows = [
        [t('detail.version'), skill.version ? `v${skill.version}` : '—'],
        [t('detail.security'), skill.security || '—'],
        [t('detail.downloads'), String(skill.downloads || 0)],
        [t('detail.author'), skill.author || '—'],
        [t('detail.hierarchy'), skill.hierarchy || '—'],
        [t('detail.scope'), skill.scope || '—'],
        [t('detail.category'), skill.category || '—'],
        [t('detail.platform'), skill.platform || '—'],
      ]

      const fingerprintText =
        record && record.fingerprint === 'verified'
          ? t('detail.fingerprint.verified')
          : t('detail.fingerprint.skipped')
      const verifyText =
        !record
          ? ''
          : record.verified === true
            ? t('detail.verified.yes')
            : record.verified === false
              ? t('detail.verified.no', { reason: record.verifyReason ? `（${record.verifyReason}）` : '' })
              : t('detail.verified.unknown')

      const slugForUse = record
        ? record.name
        : String(skill.name || '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
      const realId = !skill.sample && /^[0-9a-f]{8}-/i.test(String(skill.id ?? ''))
      const siteUrl = realId
        ? `https://digitstaff.cn/skill-detail/${skill.id}`
        : 'https://digitstaff.cn'

      return h(
        'div',
        {
          className: 'dsm-mask',
          onClick: (event) => {
            if (event.target === event.currentTarget) onClose()
          },
        },
        h(
          'div',
          { className: 'dsm-modal', role: 'dialog', 'aria-modal': 'true' },
          h('div', { className: 'dsm-modalTop' }),
          h(
            'div',
            { className: 'dsm-modalIn' },
            h(
              'div',
              { className: 'dsm-modalHead' },
              h(SkillIcon, { skill }),
              h(
                'div',
                { style: { minWidth: 0 } },
                // 英文名为主标题，中文名与分类在下方（与卡片层级一致）
                h('div', { className: 'dsm-mTitle' }, skill.name || skill.cName),
                h('div', { className: 'dsm-mSub' }, [skill.cName, skill.category].filter(Boolean).join(' · ')),
              ),
              h(
                'div',
                { className: 'dsm-headRight' },
                record
                  ? h(
                      'button',
                      { type: 'button', className: 'dsm-btn', onClick: () => onCopy(record.name) },
                      t('detail.copy', { slug: record.name }),
                    )
                  : null,
                h(
                  'button',
                  {
                    type: 'button',
                    className: record ? 'dsm-btn' : 'dsm-btn primary',
                    disabled: busy || Boolean(skill.sample),
                    onClick: () => onInstall(skill),
                  },
                  busy ? t('installing') : record ? t('uninstall') : t('install'),
                ),
                h('button', { type: 'button', className: 'dsm-btn', onClick: onClose }, t('detail.close')),
              ),
            ),
            h('div', { className: 'dsm-desc', style: { minHeight: 0, marginTop: 12 } }, skill.description),
            h(
              'div',
              { className: 'dsm-row' },
              rows.map(([key, value]) =>
                h('div', { key, className: 'dsm-kv' }, `${key}: `, h('b', null, value)),
              ),
            ),
            h('div', { className: 'dsm-sectTitle' }, t('detail.usage')),
            h(
              'div',
              { className: 'dsm-kv', style: { marginTop: 5 } },
              t('detail.usage.body', { slug: slugForUse }),
            ),
            record
              ? h(
                  'div',
                  { style: { marginTop: 12 } },
                  h('div', { className: 'dsm-kv' }, t('detail.installed') + ': ', h('b', null, record.path || '')),
                  h('div', { className: 'dsm-kv' }, t('detail.fingerprint') + ': ', h('b', null, fingerprintText)),
                  h('div', { className: 'dsm-kv' }, t('detail.verified') + ': ', h('b', null, verifyText)),
                )
              : null,
            h('div', { className: 'dsm-sectTitle' }, t('detail.preview')),
            preview
              ? h('pre', { className: 'dsm-pre' }, preview)
              : h('div', { className: 'dsm-kv', style: { marginTop: 5 } }, t('detail.preview.empty')),
            h(
              'div',
              { className: 'dsm-kv', style: { marginTop: 14 } },
              t('detail.website') + ': ',
              h(
                'a',
                { className: 'dsm-link', href: siteUrl, target: '_blank', rel: 'noreferrer' },
                siteUrl.replace(/^https:\/\//, ''),
              ),
            ),
          ),
        ),
      )
    }

    /* ───────────────────────── 市场页 ───────────────────────── */

    function createPage(t, locale) {
      return function MarketPage() {
        const revision = React.useSyncExternalStore(
          React.useCallback((cb) => (locale && locale.subscribe ? locale.subscribe(cb) : () => {}), [locale]),
          React.useCallback(() => (locale && locale.getSnapshot ? locale.getSnapshot().revision : 0), [locale]),
          React.useCallback(() => 0, []),
        )

        const [items, setItems] = React.useState([])
        const [source, setSource] = React.useState('loading') // loading | api | fallback
        const [sourceError, setSourceError] = React.useState('')
        const [diag, setDiag] = React.useState('')
        const [fetchedAt, setFetchedAt] = React.useState(0)
        const [stale, setStale] = React.useState(false)
        const [registry, setRegistry] = React.useState({})
        const [skillsRoot, setSkillsRoot] = React.useState('')
        const [busyId, setBusyId] = React.useState('')
        const [previews, setPreviews] = React.useState({})
        const [query, setQuery] = React.useState('')
        const [category, setCategory] = React.useState('')
        const [page, setPage] = React.useState(1)
        const [pageSize, setPageSize] = React.useState(24)
        const [theme, setTheme] = React.useState(() => readStoredTheme())
        const [detail, setDetail] = React.useState(null)
        const [toast, setToast] = React.useState('')
        const timers = React.useRef([])
        const alive = React.useRef(true)

        React.useEffect(
          () => () => {
            alive.current = false
            timers.current.forEach((id) => window.clearTimeout(id))
            timers.current = []
          },
          [],
        )

        const showToast = React.useCallback((text) => {
          setToast(text)
          timers.current.push(window.setTimeout(() => setToast(''), 4200))
        }, [])

        /** 把 /技能名 复制到剪贴板：菜单有缓存时，手打/粘贴这个 token 一样能加载。 */
        const copyUse = React.useCallback(
          async (name) => {
            const text = `/${name}`
            try {
              if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text)
                showToast(t('toast.copied', { text }))
              } else {
                showToast(t('toast.copyFailed', { text }))
              }
            } catch {
              showToast(t('toast.copyFailed', { text }))
            }
          },
          [showToast, t],
        )

        const loadRegistry = React.useCallback(async () => {
          try {
            const data = await hostCall('installed', undefined, 'GET')
            const map = {}
            for (const entry of data?.entries ?? []) {
              if (entry.present === false) continue // 目录被手工删了，不当作已装
              map[entry.skillId] = entry
            }
            setRegistry(map)
            setSkillsRoot(data?.skillsRoot ?? '')
          } catch {
            /* 已装信息拿不到不影响浏览 */
          }
        }, [])

        const loadList = React.useCallback(
          async (refresh) => {
            setSource('loading')
            try {
              const data = await hostCall('list', refresh ? { refresh: true } : {}, 'GET')
              if (!alive.current) return
              const list = Array.isArray(data?.items) ? data.items : null
              if (!list) throw new Error(`返回里没有 items：${previewOf(data)}`)
              setItems(list)
              setFetchedAt(data?.fetchedAt ?? 0)
              setStale(Boolean(data?.stale))
              setSource('api')
              setSourceError('')
            } catch (error) {
              if (!alive.current) return
              setItems(SAMPLE_SKILLS)
              setSource('fallback')
              setSourceError(String(error && error.message ? error.message : error))
              setDiag(
                JSON.stringify(
                  { ...envInfo(), lastTransportError, error: String(error && error.message ? error.message : error) },
                  null,
                  2,
                ),
              )
            }
          },
          [],
        )

        React.useEffect(() => {
          loadList(false)
          loadRegistry()
        }, [loadList, loadRegistry])

        const categories = React.useMemo(() => {
          const seen = []
          for (const skill of items) {
            if (skill.category && seen.indexOf(skill.category) === -1) seen.push(skill.category)
          }
          return seen
        }, [items])

        const visible = React.useMemo(() => {
          const q = query.trim().toLowerCase()
          return items.filter((skill) => {
            if (category && skill.category !== category) return false
            if (!q) return true
            return [skill.name, skill.cName, skill.slug, skill.description, skill.author, skill.category]
              .join(' ')
              .toLowerCase()
              .includes(q)
          })
        }, [items, query, category])

        React.useEffect(() => {
          setPage(1)
        }, [query, category, pageSize])

        const installedCount = Object.keys(registry).length
        const pages = Math.max(1, Math.ceil(visible.length / pageSize))
        const current = Math.min(page, pages)
        const offset = (current - 1) * pageSize
        const shown = visible.slice(offset, offset + pageSize)
        const gridRef = React.useRef(null)
        const slots = React.useMemo(() => pageWindow(current, pages), [current, pages])

        React.useEffect(() => {
          if (page > pages) setPage(pages)
        }, [page, pages])

        const goPage = React.useCallback(
          (next) => {
            setPage(next)
            const node = gridRef.current
            if (node && typeof node.scrollTo === 'function') node.scrollTo({ top: 0 })
          },
          [],
        )

        const toggleTheme = React.useCallback(() => {
          setTheme((prev) => {
            const next = prev === 'dark' ? 'light' : 'dark'
            try {
              window.localStorage.setItem(THEME_KEY, next)
            } catch {
              /* 存不了也不影响本次切换 */
            }
            return next
          })
        }, [])

        const doAction = async (skill) => {
          if (busyId || skill.sample) return
          const record = registry[skill.id]
          if (record) {
            const ok = window.confirm(t('uninstall.confirm', { name: record.name, path: skillsRoot || 'skills' }))
            if (!ok) return
            setBusyId(skill.id)
            try {
              const result = await hostCall('uninstall', { name: record.name })
              await loadRegistry()
              showToast(
                t(result && result.already ? 'toast.uninstalledMissing' : 'toast.uninstalled', {
                  name: record.name,
                }),
              )
            } catch (error) {
              showToast(t('toast.failed', { message: String(error.message || error) }))
            } finally {
              setBusyId('')
            }
            return
          }
          setBusyId(skill.id)
          try {
            // 第一段：只下载 + 校验，拿到「将要装什么」的回显与确认令牌，不落盘
            const preview = await hostCall('install', {
              id: skill.id,
              version: skill.versionRaw,
              dryRun: true,
            })
            const lines = [
              t('install.confirm.title', { name: preview.name || skill.name || skill.cName }),
              t('install.confirm.source', { source: preview.source }),
              t('install.confirm.version', { version: preview.version }),
              t('install.confirm.sha256', { sha: preview.sha256 }),
              t('install.confirm.target', { target: preview.target }),
              preview.fingerprint === 'verified'
                ? t('install.confirm.fingerprint.verified')
                : t('install.confirm.fingerprint.unverified'),
              preview.verified === true
                ? t('install.confirm.signature.ok')
                : t('install.confirm.signature.fail', { reason: preview.verifyReason || '—' }),
            ]
            if (!window.confirm(lines.join('\n'))) return
            // 第二段：凭令牌落盘（令牌一次性、5 分钟过期）
            const result = await hostCall('install', {
              id: skill.id,
              version: skill.versionRaw,
              confirmToken: preview.confirmToken,
            })
            setPreviews((prev) => ({ ...prev, [skill.id]: result.skillMdHead }))
            await loadRegistry()
            showToast(t('toast.installed', { name: result.name, path: result.path }))
            if (detail && detail.id === skill.id) setDetail({ ...detail })
          } catch (error) {
            showToast(t('toast.failed', { message: String(error.message || error) }))
          } finally {
            setBusyId('')
          }
        }

        const timeText = fetchedAt
          ? new Date(fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : '—'

        let heroStat
        let alertText = ''
        if (source === 'loading') {
          heroStat = t('source.loading')
        } else if (source === 'fallback') {
          heroStat = t('source.sample', { n: items.length })
          alertText = t('source.fallback', { message: sourceError, n: items.length })
        } else {
          heroStat = t('source.api', { n: items.length, time: timeText }) + (stale ? t('source.stale') : '')
        }
        const sourceName = source === 'fallback' ? 'sample' : source === 'api' ? 'digitstaff.cn' : '…'

        return h(
          'div',
          { className: 'dsm-root', 'data-dsm-theme': theme, 'data-locale-revision': String(revision) },
          h('style', { key: 'dsm-css', dangerouslySetInnerHTML: { __html: CSS } }),

          /* ── 品牌深色头 ── */
          h(
            'header',
            { className: 'dsm-hero' },
            h(
              'div',
              { className: 'dsm-heroIn' },
              h(
                'div',
                { className: 'dsm-heroTop' },
                h('div', { className: 'dsm-markBox' }, h(MarketIcon, { size: 22 })),
                h(
                  'div',
                  { className: 'dsm-wm' },
                  h('div', { className: 'dsm-kicker' }, t('hero.kicker')),
                  h(
                    'div',
                    { className: 'dsm-htitle' },
                    t('hero.brand'),
                    h('i', null, '·'),
                    t('page.title'),
                  ),
                ),
                h(
                  'div',
                  { className: 'dsm-heroRight' },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'dsm-iconbtn',
                      title: theme === 'dark' ? t('theme.toLight') : t('theme.toDark'),
                      'aria-label': theme === 'dark' ? t('theme.toLight') : t('theme.toDark'),
                      onClick: toggleTheme,
                    },
                    h(ThemeIcon, { dark: theme === 'dark' }),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'dsm-hbtn',
                      disabled: source === 'loading',
                      onClick: () => loadList(true),
                    },
                    t('refresh'),
                  ),
                  h(
                    'a',
                    { className: 'dsm-hbtn solid', href: 'https://digitstaff.cn', target: '_blank', rel: 'noreferrer' },
                    t('hero.website'),
                  ),
                ),
              ),
              h(
                'div',
                { className: 'dsm-hstat' },
                h('span', null, h('span', { className: 'dsm-pulse' }), heroStat),
                h('span', null, t('installed.count', { n: installedCount })),
              ),
              h('div', { className: 'dsm-hint' }, t('hero.tagline')),
            ),
          ),

          source === 'fallback' && alertText
            ? h('div', { className: 'dsm-alert' }, h('b', null, alertText))
            : null,

          source === 'fallback' && diag
            ? h(
                'div',
                { style: { margin: '8px 20px 0', flex: 'none' } },
                h('div', { className: 'dsm-kv' }, '诊断信息（截图发我即可定位）：'),
                h('pre', { className: 'dsm-pre', style: { maxHeight: 160 } }, diag),
              )
            : null,

          /* ── 内容区 ── */
          h(
            'div',
            { className: 'dsm-body' },
            h(
              'div',
              { className: 'dsm-toolbar' },
              h(
                'label',
                { className: 'dsm-search' },
                h('span', { 'aria-hidden': 'true' }, '⌕'),
                h('input', {
                  value: query,
                  placeholder: t('search.placeholder'),
                  onChange: (event) => setQuery(event.target.value),
                }),
              ),
            ),

            h(
              'div',
              { className: 'dsm-chips' },
              h(
                'button',
                { type: 'button', className: category ? 'dsm-chip' : 'dsm-chip on', onClick: () => setCategory('') },
                t('cat.all'),
              ),
              categories.map((item) =>
                h(
                  'button',
                  {
                    key: item,
                    type: 'button',
                    className: category === item ? 'dsm-chip on' : 'dsm-chip',
                    onClick: () => setCategory(category === item ? '' : item),
                  },
                  item,
                ),
              ),
            ),

            h(
              'div',
              { className: 'dsm-grid', ref: gridRef },
              source === 'loading' && items.length === 0
                ? h('div', { className: 'dsm-empty' }, t('loading'))
                : shown.length === 0
                  ? h('div', { className: 'dsm-empty' }, t('empty'))
                  : shown.map((skill) =>
                      h(SkillCard, {
                        key: skill.id,
                        skill,
                        t,
                        record: registry[skill.id],
                        busy: busyId === skill.id,
                        onOpen: (item) => setDetail(item),
                        onInstall: doAction,
                      }),
                    ),
            ),
          ),

          /* ── 分页（页码版，不是"加载更多"） ── */
          h(
            'div',
            { className: 'dsm-pager' },
            h(
              'div',
              { className: 'dsm-pagerInfo' },
              t('pager.info', { page: current, pages, total: visible.length }),
            ),
            h(
              'select',
              {
                className: 'dsm-size',
                value: String(pageSize),
                onChange: (event) => setPageSize(Number(event.target.value)),
                'aria-label': t('pager.size', { n: pageSize }),
              },
              PAGE_SIZES.map((size) => h('option', { key: size, value: String(size) }, t('pager.size', { n: size }))),
            ),
            h(
              'div',
              { className: 'dsm-pagerBtns' },
              h(
                'button',
                { type: 'button', className: 'dsm-pg', disabled: current <= 1, onClick: () => goPage(current - 1) },
                t('pager.prev'),
              ),
              slots.map((slot, index) =>
                slot === '...'
                  ? h('span', { key: `gap-${index}`, className: 'dsm-pg gap' }, '…')
                  : h(
                      'button',
                      {
                        key: `p-${slot}`,
                        type: 'button',
                        className: slot === current ? 'dsm-pg on' : 'dsm-pg',
                        onClick: () => goPage(slot),
                      },
                      String(slot),
                    ),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dsm-pg',
                  disabled: current >= pages,
                  onClick: () => goPage(current + 1),
                },
                t('pager.next'),
              ),
            ),
          ),

          h(
            'div',
            { className: 'dsm-foot' },
            h(
              'span',
              null,
              t('footer', { source: sourceName, shown: shown.length, total: visible.length }),
            ),
            h(
              'span',
              { className: 'dsm-footRight' },
              h('span', null, t('footer.company')),
              h('span', null, 'zjd@digitstaff.ai'),
            ),
          ),

          detail
            ? h(DetailModal, {
                skill: detail,
                t,
                record: registry[detail.id],
                busy: busyId === detail.id,
                preview: previews[detail.id],
                onClose: () => setDetail(null),
                onInstall: doAction,
                onCopy: copyUse,
              })
            : null,

          toast ? h('div', { className: 'dsm-toast' }, toast) : null,
        )
      }
    }

    /* ───────────────────────── 注册 ───────────────────────── */

    return {
      // locale 必须声明成依赖：不声明的话 apply 可能早于 locale 服务就绪，
      // ctx.get('locale') 会拿到 undefined，整套文案就退化成原始 key（page.title 这种）。
      inject: ['slots', 'locale'],
      apply(ctx) {
        const locale = ctx.locale

        ctx.effect(() => locale.register(NS, { zh, en }), 'digitstaff-market: dictionaries')
        const t = locale.bind(NS)

        // 首选通道：DSH 自带的 Connection RPC（与内置插件同一条链路，不涉及跨域）。
        // 用软依赖接入：拿不到就退回 HTTP，不会让整个插件起不来。
        if (typeof ctx.inject === 'function') {
          ctx.inject(['connection'], (connectionCtx) => {
            const rpc = connectionCtx.connection?.rpc
            if (rpc && typeof rpc.call === 'function') {
              rpcBridge = (endpoint, payload) => rpc.call(RPC_CHANNEL, endpoint, payload)
            }
          })
        }

        const Page = createPage(t, locale)

        ctx.slots.inject('main', () =>
          ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS }, Page),
        )

        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 5,
              label: () => t('panel'),
              locale: NS,
            },
            MarketIcon,
          ),
        )
      },
    }
  },
})
