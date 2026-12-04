import * as React from 'react';
import { useEffect, useState } from 'react';
import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-client-ui-layout/client';
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client';
import type {} from '@deepseek-ai/dsh-client-ui-slots';
import type {} from '@deepseek-ai/dsh-client-ui-settings/client';
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';

type AccountStatus = { displayName: string; email: string; organizationName: string; role: 'OWNER' | 'ADMIN' | 'MEMBER'; desktop?: boolean };
type SyncRow = { sessionId: string; recordCount: number; acknowledged: number; pending: boolean; deletePending: boolean; deleted: boolean; error: string | null };
type SyncStatus = { desktop: true; sessions: SyncRow[] };
type ResourceRow = { assetId: string; name: string; kind: 'SKILL' | 'EXPERT' | 'CONNECTOR'; version: string;
  policy: 'REQUIRED' | 'OPTIONAL' | 'BLOCKED'; state: 'INSTALLED' | 'BLOCKED' | 'REMOVED' | 'FAILED'; error: string | null };
type ResourceStatus = { revision: number; syncedAt: number | null; error: string | null; assets: ResourceRow[] };
const kindLabel = { SKILL: '技能', EXPERT: '专家', CONNECTOR: '连接器' } as const;
const policyLabel = { REQUIRED: '必装', OPTIONAL: '可选', BLOCKED: '禁用' } as const;
const stateLabel = { INSTALLED: '已安装', BLOCKED: '已禁用', REMOVED: '已移除', FAILED: '失败' } as const;
const style = { maxWidth: 480, color: 'var(--dsw-alias-label-primary)', fontFamily: 'inherit' };
const button = { padding: '9px 16px', borderRadius: 10, border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-layer-2)', color: 'inherit', font: 'inherit', cursor: 'pointer' };

function Account(_props: PropsRuntime<'settings.section'>) {
  const [desktop, setDesktop] = useState(false);
  const [sync, setSync] = useState<SyncStatus>();
  const [syncError, setSyncError] = useState('');
  const [resources, setResources] = useState<ResourceStatus>();
  const [resourceError, setResourceError] = useState('');
  const [submission, setSubmission] = useState<{ state: 'idle' | 'busy' | 'done'; message: string; error: string }>({ state: 'idle', message: '', error: '' });
  const [account, setAccount] = useState<AccountStatus>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const lifetime = new AbortController();
    const load = () => fetch('/api/auth/me', { credentials: 'same-origin', signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(8000)]) })
      .then(async response => {
        if (response.status === 404 || response.status === 401) { setDesktop(true); setAccount(undefined); setError(''); return; }
        const value = await response.json() as AccountStatus & { local?: boolean };
        if (value.local || value.desktop) setDesktop(true);
        if (!response.ok) throw new Error('企业登录已失效，请重新登录。');
        if (!value.displayName || !value.email || !value.organizationName || !['OWNER', 'ADMIN', 'MEMBER'].includes(value.role)) throw new Error('企业账号信息不完整，请重试。');
        if (!lifetime.signal.aborted) { setAccount(value); setError(''); }
      }).catch(cause => { if (!lifetime.signal.aborted) { setAccount(undefined); setError(cause instanceof Error ? cause.message : '企业账号读取失败。'); } })
      .finally(() => { if (!lifetime.signal.aborted) setLoading(false); });
    void load();
    const timer = setInterval(() => { void load(); }, 30000);
    return () => { clearInterval(timer); lifetime.abort(); };
  }, []);
  const refreshSync = async (signal?: AbortSignal) => {
    const response = await fetch('/api/workdsh-enterprise-sync', { credentials: 'same-origin', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('正文同步状态未确认。');
    const value = await response.json() as SyncStatus;
    if (value.desktop !== true || !Array.isArray(value.sessions)) throw new Error('正文同步状态无效。');
    setSync(value); setSyncError('');
  };
  useEffect(() => {
    if (!desktop) return;
    const lifetime = new AbortController();
    const load = () => refreshSync(lifetime.signal).catch(() => { if (!lifetime.signal.aborted) setSyncError('正文同步状态未确认，请检查企业登录和网络。'); });
    void load(); const timer = setInterval(() => { void load(); }, 10000);
    return () => { clearInterval(timer); lifetime.abort(); };
  }, [desktop]);
  const refreshResources = async (signal?: AbortSignal) => {
    const response = await fetch('/api/workdsh-enterprise-resources', { credentials: 'same-origin', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('资源状态未确认。');
    const value = await response.json() as ResourceStatus;
    if (!Number.isSafeInteger(value.revision) || !Array.isArray(value.assets)) throw new Error('资源状态无效。');
    setResources(value); setResourceError('');
  };
  useEffect(() => {
    if (!desktop || !account) return;
    const lifetime = new AbortController();
    const load = () => refreshResources(lifetime.signal).catch(() => { if (!lifetime.signal.aborted) setResourceError('资源状态未确认，请检查企业登录和网络。'); });
    void load(); const timer = setInterval(() => { void load(); }, 20000);
    return () => { clearInterval(timer); lifetime.abort(); };
  }, [desktop, account]);
  const syncResources = async () => {
    setBusy(true); setResourceError('');
    try {
      const response = await fetch('/api/workdsh-enterprise-resources', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw new Error('资源同步未确认。');
      await refreshResources();
    } catch { setResourceError('资源同步未确认，请检查登录和网络后重试。'); }
    finally { setBusy(false); }
  };
  const uploadSubmission = async (file: File) => {
    setSubmission({ state: 'busy', message: '', error: '' });
    try {
      const text = await file.text();
      const response = await fetch('/api/workdsh-enterprise-resources/submission', {
        method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
        body: text, signal: AbortSignal.timeout(60000),
      });
      const value = await response.json().catch(() => ({})) as { id?: string; status?: string; error?: string };
      if (!response.ok) throw new Error(value.error || '提交未确认。');
      setSubmission({ state: 'done', message: `已提交「${file.name}」，当前状态 ${value.status === 'DRAFT' ? '草稿' : value.status || '草稿'}。请到企业控制台由管理员审核。`, error: '' });
    } catch (error) {
      setSubmission({ state: 'idle', message: '', error: error instanceof Error ? error.message : '提交失败。' });
    }
  };
  const syncAction = async (action: 'retry' | 'delete', sessionId?: string) => {
    setBusy(true); setSyncError('');
    try {
      const response = await fetch('/api/workdsh-enterprise-sync', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...(sessionId ? { sessionId } : {}) }), signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw new Error('正文同步操作未确认。');
      await refreshSync();
    } catch { setSyncError('正文同步操作未确认，请检查登录和网络后重试。'); }
    finally { setBusy(false); }
  };
  const logout = async () => {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error('退出失败，请重试。');
      const value = await response.json().catch(() => ({})) as { local?: boolean };
      if (value.local === true) { setDesktop(true); setAccount(undefined); setError('已退出企业账号。'); return; }
      window.location.assign('/login');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '退出失败，请重试。'); }
    finally { setBusy(false); }
  };
  return <section style={style} data-testid="enterprise-account">
    <h1 style={{ fontSize: 24, marginTop: 0 }}>企业账号</h1>
    <p style={{ color: 'var(--dsw-alias-label-secondary)', lineHeight: 1.7 }}>查看当前登录的企业成员信息。</p>
    {loading ? <p role="status">正在读取账号…</p> : account ? <>
      <div style={{ padding: 24, borderRadius: 16, border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-layer-1)' }}>
        <strong style={{ fontSize: 18 }}>{account.displayName}</strong>
        <p style={{ color: 'var(--dsw-alias-label-secondary)' }}>{account.email}</p>
        <dl style={{ display: 'grid', gridTemplateColumns: '80px 1fr', gap: 14, marginTop: 24, marginBottom: 0 }}>
          <dt>所在组织</dt><dd style={{ margin: 0 }}>{account.organizationName}</dd>
          <dt>组织角色</dt><dd style={{ margin: 0 }}>{{ OWNER: '负责人', ADMIN: '管理员', MEMBER: '成员' }[account.role]}</dd>
        </dl>
      </div>
      <button style={{ ...button, marginTop: 16 }} disabled={busy} onClick={() => void logout()}>{busy ? '正在退出…' : '退出企业账号'}</button>
    </> : <div><p>企业插件已安装。连接公司后台并登录后，才会启用企业账号和权限。个人数据不会自动复制到企业空间。</p><button style={button} onClick={() => window.location.assign('workdsh://entry')}>连接企业</button></div>}
    {desktop && account && <section aria-label="企业分配资源" style={{ marginTop: 24 }}>
      <h2 style={{ fontSize: 18 }}>企业分配资源</h2>
      <p style={{ lineHeight: 1.7, color: 'var(--dsw-alias-label-secondary)' }}>管理员分配的技能、专家与连接器会落到本机受管目录；必装项不可在本地卸载，禁用项不落地。这里只展示状态，不改变个人的技能与连接器设置。</p>
      <button style={button} disabled={busy} onClick={() => void syncResources()}>{busy ? '正在同步…' : '立即同步'}</button>
      {resources && <p role="status">清单版本 {resources.revision}{resources.syncedAt ? ` · 上次同步 ${new Date(resources.syncedAt).toLocaleString()}` : ''}</p>}
      {resources?.assets.map(row => <div key={row.assetId} style={{ marginTop: 12, borderTop: '1px solid var(--dsw-alias-border-l2)', paddingTop: 12 }}>
        <strong>{row.name}</strong>
        <p style={{ color: 'var(--dsw-alias-label-secondary)' }}>{kindLabel[row.kind]} · {row.version} · {policyLabel[row.policy]} · {stateLabel[row.state]}</p>
        {row.error && <p role="alert">{row.error}</p>}
      </div>)}
      {resources && resources.assets.length === 0 && <p>当前没有分配给你的资源。</p>}
      {resources?.error && <p role="alert">{resources.error}</p>}
      {resourceError && <p role="alert">{resourceError}</p>}
    </section>}
    {desktop && account && <section aria-label="提交到企业市场" style={{ marginTop: 24 }}>
      <h2 style={{ fontSize: 18 }}>提交到企业市场</h2>
      <p style={{ lineHeight: 1.7, color: 'var(--dsw-alias-label-secondary)' }}>选择描述资产的 JSON 文件提交审核。提交后不会自动生效：管理员批准并分配后，才会出现在成员的企业资源里。同名同版本只能存在一份。</p>
      <label style={{ ...button, display: 'inline-block' }}>
        选择提交文件
        <input type="file" accept="application/json,.json" style={{ display: 'none' }} disabled={submission.state === 'busy'}
          onChange={event => { const file = event.target.files?.[0]; if (file) void uploadSubmission(file); event.target.value = ''; }} />
      </label>
      <details style={{ marginTop: 12, color: 'var(--dsw-alias-label-secondary)' }}>
        <summary>查看提交文件格式</summary>
        <pre style={{ overflowX: 'auto', fontSize: 12, padding: 12, borderRadius: 8, background: 'var(--dsw-alias-bg-layer-2)' }}>{`{
  "kind": "SKILL | EXPERT | CONNECTOR",
  "name": "团队周报模板",
  "version": "1.0.0",
  "description": "一句话说明",
  "changelog": "本版改动",
  "manifest": { "entry": "SKILL.md" },
  "payload": { "files": { "SKILL.md": "# 内容" } }
}`}</pre>
      </details>
      {submission.message && <p role="status">{submission.message}</p>}
      {submission.error && <p role="alert">{submission.error}</p>}
    </section>}
    {desktop && account && <section aria-label="企业正文同步" style={{ marginTop: 24 }}>
      <h2 style={{ fontSize: 18 }}>企业正文同步</h2>
      <p style={{ lineHeight: 1.7, color: 'var(--dsw-alias-label-secondary)' }}>同步用户与助手已显示的文字；不上传思考、工具轨迹或附件。失败时本地记录保留，可重试。已同步正文由本组织有权限的管理员只读查看。</p>
      <button style={button} disabled={busy} onClick={() => void syncAction('retry')}>重试同步</button>
      {sync && <p role="status">{sync.sessions.filter(row => !row.deleted && (row.pending || row.error)).length} 个会话待确认</p>}
      {sync?.sessions.map(row => <div key={row.sessionId} style={{ marginTop: 12, borderTop: '1px solid var(--dsw-alias-border-l2)', paddingTop: 12 }}>
        <code>{row.sessionId}</code><p>{row.deleted ? '后台正文已删除；此会话不再上传。' : `后台已确认 ${row.acknowledged} / 本地 ${row.recordCount} 条正文`}</p>
        {row.deletePending && <p>后台删除待确认；此会话已暂停上传，可重试。</p>}
        {row.error && <p role="alert">{row.error}</p>}
        {!row.deleted && row.acknowledged > 0 && <button style={button} disabled={busy} onClick={() => { if (window.confirm('删除该会话的后台正文？本地记录保留，此会话将停止同步。')) void syncAction('delete', row.sessionId); }}>删除后台正文</button>}
      </div>)}
      {syncError && <p role="alert">{syncError}</p>}
    </section>}
    {error && <p role="alert" style={{ color: 'var(--dsw-alias-state-error-primary)' }}>{error}</p>}
  </section>;
}
export const name = 'workdsh-enterprise-identity-client';
export const inject = ['slots'];
export function apply(ctx: Context): void {
  ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'workdsh-enterprise-account', label: '企业账号', order: 18 }, Account));
}
