import * as React from 'react';
import { Button, Input, Modal } from 'sfwork-ui';
import { useCallback, useEffect, useState } from 'react';

export interface ManagedPlugin {
  name: string;
  version?: string;
  enabled: boolean;
  removable: boolean;
  official?: boolean;
}

export interface PluginManagerApi {
  list: () => Promise<ManagedPlugin[]>;
  toggle: (name: string, enabled: boolean) => Promise<void>;
  remove: (name: string) => Promise<void>;
  install: (spec: string) => Promise<void>;
}

const css = `
.wd-plugins{display:flex;flex-direction:column;gap:12px;min-height:240px}
.wd-plugins .row{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:10px;background:var(--dsw-alias-bg-layer-3,#fff)}
.wd-plugins .row .meta{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.wd-plugins .row .meta strong{font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wd-plugins .row .meta small{color:var(--dsw-alias-label-tertiary,#8a919c);font-size:12px}
.wd-plugins .install{display:flex;gap:8px;align-items:center}
.wd-plugins .install .grow{flex:1}
.wd-plugins .err{color:var(--dsw-alias-state-error-primary,#d92d20);font-size:13px;margin:0}
.wd-plugins .empty{color:var(--dsw-alias-label-tertiary,#8a919c);padding:24px 0;text-align:center}
`;

function PluginManager({ api, close }: { api: PluginManagerApi; close: () => void }) {
  const [rows, setRows] = useState<ManagedPlugin[]>([]);
  const [spec, setSpec] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    try { setRows(await api.list()); setError(''); }
    catch (cause) { setError(cause instanceof Error ? cause.message : '读取插件失败'); }
  }, [api]);

  useEffect(() => { void refresh(); }, [refresh]);

  const run = async (done: string, action: () => Promise<void>) => {
    setBusy(true); setError(''); setNotice('');
    try { await action(); setNotice(done); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : done + '失败'); }
    finally { setBusy(false); }
  };

  return <div className="wd-plugins">
    <style>{css}</style>
    <div className="install">
      <Input className="grow" value={spec} placeholder="输入插件包名或本地 .tgz 路径" onChange={event => setSpec(event.currentTarget.value)} />
      <Button disabled={busy || !spec.trim()} onClick={() => void run('已提交安装', async () => { await api.install(spec.trim()); setSpec(''); })}>安装</Button>
      <Button disabled={busy} onClick={() => void refresh()}>刷新</Button>
      <Button onClick={close}>关闭</Button>
    </div>
    {error && <p className="err" role="alert">{error}</p>}
    {notice && <p className="muted" role="status">{notice}</p>}
    {rows.length === 0 && !busy ? <div className="empty">还没有已安装的插件</div> : null}
    {rows.map(row => <div className="row" key={row.name}>
      <span className="meta"><strong>{row.name}</strong><small>{[row.version ? 'v' + row.version : '', row.official ? '内置' : '', row.removable ? '' : '不可卸载'].filter(Boolean).join(' · ') || '已安装'}</small></span>
      <Button disabled={busy} onClick={() => void run(row.enabled ? '已停用' : '已启用', () => api.toggle(row.name, !row.enabled))}>{row.enabled ? '停用' : '启用'}</Button>
      <Button disabled={busy || !row.removable} onClick={() => { if (window.confirm(`卸载插件 ${row.name}？`)) void run('已卸载', () => api.remove(row.name)); }}>卸载</Button>
    </div>)}
  </div>;
}

export function PluginManagerDialog({ open, api, close }: { open: boolean; api: PluginManagerApi; close: () => void }) {
  return <Modal open={open} label="插件管理" className="skill-detail-dialog" onClose={close}>
    <PluginManager api={api} close={close} />
  </Modal>;
}
