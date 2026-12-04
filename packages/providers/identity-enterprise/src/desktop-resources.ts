import { randomUUID } from 'node:crypto';
import { mkdir, open, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import type {
  EnterpriseResourceAsset,
  EnterpriseResourceBundle,
  EnterpriseResourceState,
  EnterpriseResourceStatus,
} from 'workdsh-contracts';
import { DesktopAuthority, DesktopAuthorityError } from './desktop-authority.js';
import { readProtectedFile } from './protected-file.js';

interface StoredAsset {
  name: string;
  kind: EnterpriseResourceAsset['kind'];
  version: string;
  checksum: string;
  policy: EnterpriseResourceAsset['policy'];
  state: EnterpriseResourceState['state'];
  path: string | null;
  error: string | null;
}
interface ResourceState {
  version: 1;
  namespace: string;
  revision: number;
  syncedAt: number | null;
  assets: Record<string, StoredAsset>;
}

const segment = (value: string): boolean =>
  /^[A-Za-z0-9._-]{1,80}$/.test(value) && value !== '.' && value !== '..';
const KINDS = new Set(['SKILL', 'EXPERT', 'CONNECTOR']);
const POLICIES = new Set(['REQUIRED', 'OPTIONAL', 'BLOCKED']);
const SCOPES = new Set(['ORGANIZATION', 'DEPARTMENT', 'MEMBER']);

/**
 * Materializes the organization's assigned skills, experts and connectors into a
 * per-account managed directory and reports what actually landed.
 *
 * This deliberately does not register the assets with the personal skill, expert
 * or connector managers: those remain local-first, and a distribution layer that
 * silently merged into them could not distinguish an administrator's REQUIRED
 * asset from the member's own copy of the same name.
 */
export class DesktopResourceSync {
  private state!: ResourceState;
  private chain: Promise<unknown> = Promise.resolve();
  private readonly lifetime = new AbortController();
  private lastError: string | null = null;
  readonly root: string;
  readonly file: string;

  private constructor(private readonly authority: DesktopAuthority) {
    const account = dirname(authority.config.authFile);
    this.root = join(account, 'enterprise-resources');
    this.file = join(account, 'enterprise-resources.json');
  }

  static async create(authority: DesktopAuthority): Promise<DesktopResourceSync> {
    await authority.verify();
    const sync = new DesktopResourceSync(authority);
    sync.state = { version: 1, namespace: authority.namespace, revision: 0, syncedAt: null, assets: {} };
    try {
      const state = JSON.parse(await readProtectedFile(sync.file, 4 * 1024 * 1024)) as ResourceState;
      if (state.version !== 1 || state.namespace !== authority.namespace || !state.assets ||
          typeof state.assets !== 'object' || Array.isArray(state.assets) ||
          !Number.isSafeInteger(state.revision) || state.revision < 0) throw new Error('Enterprise resource state invalid');
      sync.state = state;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    return sync;
  }

  close(): void { this.lifetime.abort(); }
  drain(): Promise<unknown> { return this.chain; }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const work = this.chain.then(() => { this.lifetime.signal.throwIfAborted(); return operation(); });
    this.chain = work.catch(() => {});
    return work;
  }

  private async save(): Promise<void> {
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    try {
      const handle = await open(temporary, 'wx', 0o600);
      try { await handle.writeFile(JSON.stringify(this.state)); await handle.sync(); } finally { await handle.close(); }
      await rename(temporary, this.file);
    } finally { await rm(temporary, { force: true }); }
  }

  private parseBundle(value: unknown): EnterpriseResourceBundle {
    const bundle = value as EnterpriseResourceBundle;
    if (!bundle || typeof bundle !== 'object' || !Number.isSafeInteger(bundle.revision) || bundle.revision < 0 ||
        !Array.isArray(bundle.assets)) throw new Error('企业资源清单无效。');
    for (const asset of bundle.assets) {
      if (!asset || typeof asset !== 'object' || !segment(String(asset.assetId)) || !KINDS.has(asset.kind) ||
          !POLICIES.has(asset.policy) || !SCOPES.has(asset.scope) || !segment(String(asset.version)) ||
          typeof asset.name !== 'string' || !asset.name.trim() || typeof asset.manifest !== 'string' ||
          typeof asset.payload !== 'string' || !/^[a-f0-9]{64}$/.test(asset.checksum))
        throw new Error('企业资源清单包含无效条目。');
    }
    return bundle;
  }

  /** Resolve a payload file path inside the asset directory; reject traversal and absolutes. */
  private target(directory: string, relative: string): string | null {
    if (relative.includes('\0') || relative.startsWith('/') || relative.includes('\\')) return null;
    const parts = relative.split('/');
    if (!parts.length || parts.some(part => !part || part === '.' || part === '..')) return null;
    const full = resolve(directory, ...parts);
    return full.startsWith(directory + sep) ? full : null;
  }

  private async materialize(asset: EnterpriseResourceAsset): Promise<string> {
    const assetRoot = join(this.root, asset.kind.toLowerCase(), asset.assetId);
    const directory = join(assetRoot, asset.version);
    // Parse before touching the filesystem so a rejected asset never half-replaces a good copy.
    let files: Record<string, unknown> | undefined;
    try {
      const payload = JSON.parse(asset.payload) as { files?: unknown };
      if (payload && typeof payload.files === 'object' && payload.files !== null && !Array.isArray(payload.files)) {
        files = payload.files as Record<string, unknown>;
      }
    } catch {
      // A non-JSON payload is legal at the transport layer; only manifest.json and payload.json are written.
    }
    const planned: Array<[string, string]> = [];
    for (const [relative, content] of Object.entries(files ?? {})) {
      if (typeof content !== 'string') continue;
      const target = this.target(directory, relative);
      if (!target) throw new Error('资源包含不安全的文件路径。');
      planned.push([target, content]);
    }
    await rm(assetRoot, { recursive: true, force: true });
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await writeFile(join(directory, 'manifest.json'), asset.manifest, { mode: 0o600 });
    await writeFile(join(directory, 'payload.json'), asset.payload, { mode: 0o600 });
    for (const [target, content] of planned) {
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      await writeFile(target, content, { mode: 0o600 });
    }
    return directory;
  }

  sync(): Promise<EnterpriseResourceStatus> {
    return this.enqueue(async () => {
      try {
        await this.authority.verify(this.lifetime.signal);
        const bundle = this.parseBundle(await this.authority.resourceBundle(this.lifetime.signal));
        const delivered: Array<{ assetId: string; version: string; state: 'INSTALLED' | 'REMOVED' }> = [];
        const seen = new Set<string>();

        for (const asset of bundle.assets) {
          seen.add(asset.assetId);
          const previous = this.state.assets[asset.assetId];
          if (asset.policy === 'BLOCKED') {
            if (previous && previous.state !== 'REMOVED') {
              await rm(join(this.root, asset.kind.toLowerCase(), asset.assetId), { recursive: true, force: true });
              delivered.push({ assetId: asset.assetId, version: asset.version, state: 'REMOVED' });
            }
            this.state.assets[asset.assetId] = { name: asset.name, kind: asset.kind, version: asset.version, checksum: asset.checksum, policy: asset.policy, state: 'BLOCKED', path: null, error: null };
            continue;
          }
          const unchanged = previous && previous.state === 'INSTALLED' && previous.checksum === asset.checksum &&
            previous.version === asset.version && previous.path && previous.path.startsWith(this.root + sep);
          if (unchanged) {
            this.state.assets[asset.assetId] = { ...previous, name: asset.name, kind: asset.kind, policy: asset.policy, error: null };
            continue;
          }
          try {
            const directory = await this.materialize(asset);
            this.state.assets[asset.assetId] = { name: asset.name, kind: asset.kind, version: asset.version, checksum: asset.checksum, policy: asset.policy, state: 'INSTALLED', path: directory, error: null };
            delivered.push({ assetId: asset.assetId, version: asset.version, state: 'INSTALLED' });
          } catch (error) {
            this.state.assets[asset.assetId] = { name: asset.name, kind: asset.kind, version: asset.version, checksum: asset.checksum, policy: asset.policy, state: 'FAILED', path: null,
              error: error instanceof Error ? error.message : '资源写入失败。' };
          }
        }

        for (const [assetId, stored] of Object.entries(this.state.assets)) {
          if (seen.has(assetId) || stored.state === 'REMOVED') continue;
          const assetRoot = join(this.root, stored.kind.toLowerCase(), assetId);
          if (assetRoot.startsWith(this.root + sep)) await rm(assetRoot, { recursive: true, force: true });
          this.state.assets[assetId] = { ...stored, state: 'REMOVED', path: null, error: null };
          delivered.push({ assetId, version: stored.version, state: 'REMOVED' });
        }

        this.state.revision = bundle.revision;
        this.state.syncedAt = Date.now();
        this.lastError = null;
        await this.save();

        if (delivered.length) await this.authority.reportInstallations(delivered, this.lifetime.signal);
        await this.authority.resourceHeartbeat(process.platform, 'desktop', this.lifetime.signal);
        await this.authority.verify(this.lifetime.signal);
        return this.snapshot();
      } catch (error) {
        this.lastError = this.describe(error);
        // Do not materialize an account directory just to record that a first sync failed.
        if (this.state.syncedAt !== null || Object.keys(this.state.assets).length) await this.save().catch(() => {});
        throw new Error(this.lastError);
      }
    });
  }

  private describe(error: unknown): string {
    if (error instanceof DesktopAuthorityError) {
      return `资源同步未确认${error.status ? `（${error.status}）` : ''}，请检查企业登录和网络后重试。`;
    }
    if (error instanceof Error && /^[\u4e00-\u9fff]/.test(error.message)) return error.message;
    return '资源同步未确认，请检查企业登录和网络后重试。';
  }

  private snapshot(): EnterpriseResourceStatus {
    const assets: EnterpriseResourceState[] = Object.entries(this.state.assets).map(([assetId, stored]) => ({
      assetId,
      name: stored.name,
      kind: stored.kind,
      version: stored.version,
      policy: stored.policy,
      state: stored.state,
      path: stored.path,
      error: stored.error,
    }));
    return { revision: this.state.revision, syncedAt: this.state.syncedAt, error: this.lastError, assets };
  }

  status(signal?: AbortSignal): Promise<EnterpriseResourceStatus> {
    return this.enqueue(async () => {
      await this.authority.verify(signal ?? this.lifetime.signal);
      return this.snapshot();
    });
  }
}
