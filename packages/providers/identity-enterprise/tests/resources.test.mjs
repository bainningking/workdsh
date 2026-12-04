import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DesktopResourceSync, parseSubmission } from '../dist/desktop-resources.js';

const checksum = value => createHash('sha256').update(value).digest('hex');

function asset(overrides = {}) {
  const payload = JSON.stringify({ files: { 'SKILL.md': '# 周报助手\n汇总本周提交' } });
  return {
    assetId: 'asset-skill-1',
    kind: 'SKILL',
    name: '周报助手',
    version: '1.0.0',
    policy: 'REQUIRED',
    scope: 'ORGANIZATION',
    checksum: checksum(payload),
    manifest: JSON.stringify({ entry: 'SKILL.md' }),
    payload,
    ...overrides,
  };
}

function authority(directory, state) {
  const reports = [];
  const heartbeats = [];
  return {
    config: { authFile: join(directory, 'enterprise-auth.json'), principalId: 'member-1', organizationId: 'org-1', deviceId: 'device-1' },
    get namespace() { return JSON.stringify(['http://127.0.0.1:1', 'org-1', 'member-1', 'device-1']); },
    async verify() { return { principalId: 'member-1', organizationId: 'org-1', active: true, role: 'member' }; },
    async resourceBundle() { return { revision: state.revision, assets: state.assets }; },
    async reportInstallations(list) { reports.push(...list); },
    async resourceHeartbeat(platform, clientVersion) { heartbeats.push([platform, clientVersion]); },
    reports,
    heartbeats,
  };
}

test('assigned assets materialize once, block, and report what actually landed', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'workdsh-resources-'));
  try {
    const state = { revision: 5, assets: [asset()] };
    const owner = authority(directory, state);
    const sync = await DesktopResourceSync.create(owner);

    const first = await sync.sync();
    const installed = first.assets.find(entry => entry.assetId === 'asset-skill-1');
    assert.equal(installed.state, 'INSTALLED');
    assert.equal(installed.policy, 'REQUIRED');
    assert.equal(installed.kind, 'SKILL');
    assert.equal(installed.name, '周报助手');
    assert.ok(installed.path.endsWith(join('skill', 'asset-skill-1', '1.0.0')));
    assert.equal(await readFile(join(installed.path, 'SKILL.md'), 'utf8'), '# 周报助手\n汇总本周提交');
    assert.equal(await readFile(join(installed.path, 'manifest.json'), 'utf8'), asset().manifest);
    assert.equal((await stat(join(directory, 'enterprise-resources.json'))).mode & 0o777, 0o600);
    assert.deepEqual(owner.reports, [{ assetId: 'asset-skill-1', version: '1.0.0', state: 'INSTALLED' }]);
    assert.deepEqual(owner.heartbeats, [['linux', 'desktop']]);

    // An unchanged revision does not rewrite files or re-report the same install.
    const before = await stat(join(installed.path, 'SKILL.md'));
    const second = await sync.sync();
    assert.equal(second.revision, 5);
    assert.equal(owner.reports.length, 1);
    assert.equal((await stat(join(installed.path, 'SKILL.md'))).mtimeMs, before.mtimeMs);
    assert.deepEqual(second.assets.map(entry => entry.state), ['INSTALLED']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('a member-level block removes the files and reports REMOVED', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'workdsh-resources-'));
  try {
    const state = { revision: 5, assets: [asset()] };
    const owner = authority(directory, state);
    const sync = await DesktopResourceSync.create(owner);
    await sync.sync();
    const installed = join(directory, 'enterprise-resources', 'skill', 'asset-skill-1');
    assert.equal(existsSync(installed), true);

    state.revision = 6;
    state.assets = [asset({ policy: 'BLOCKED', scope: 'MEMBER' })];
    const blocked = await sync.sync();
    assert.equal(existsSync(installed), false);
    assert.equal(blocked.assets[0].state, 'BLOCKED');
    assert.equal(blocked.assets[0].policy, 'BLOCKED');
    assert.equal(blocked.revision, 6);
    assert.deepEqual(owner.reports.at(-1), { assetId: 'asset-skill-1', version: '1.0.0', state: 'REMOVED' });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('a withdrawn assignment is reported as removed and keeps no directory', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'workdsh-resources-'));
  try {
    const state = { revision: 7, assets: [asset(), asset({ assetId: 'asset-exp-2', kind: 'EXPERT', name: '分析师', version: '2.0.0' })] };
    const owner = authority(directory, state);
    const sync = await DesktopResourceSync.create(owner);
    await sync.sync();
    const second = join(directory, 'enterprise-resources', 'expert', 'asset-exp-2');
    assert.equal(existsSync(second), true);

    state.revision = 8;
    state.assets = [asset()];
    const after = await sync.sync();
    assert.equal(existsSync(second), false);
    assert.equal(after.assets.find(entry => entry.assetId === 'asset-exp-2').state, 'REMOVED');
    assert.deepEqual(owner.reports.filter(entry => entry.assetId === 'asset-exp-2').map(entry => entry.state), ['INSTALLED', 'REMOVED']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('an unsafe payload path fails closed without replacing a good copy', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'workdsh-resources-'));
  try {
    const state = { revision: 9, assets: [asset()] };
    const owner = authority(directory, state);
    const sync = await DesktopResourceSync.create(owner);
    await sync.sync();
    const good = join(directory, 'enterprise-resources', 'skill', 'asset-skill-1', '1.0.0', 'SKILL.md');
    assert.equal(existsSync(good), true);

    const payload = JSON.stringify({ files: { '../escape.txt': 'x' } });
    state.revision = 10;
    state.assets = [asset({ version: '1.1.0', payload, checksum: checksum(payload) })];
    const failed = await sync.sync();
    assert.equal(failed.assets[0].state, 'FAILED');
    assert.match(failed.assets[0].error, /不安全的文件路径/);
    // The previous good copy is kept: a rejected update never deletes what the member had.
    assert.equal(existsSync(good), true);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('submission files are validated and normalized before upload', () => {
  const valid = parseSubmission(JSON.stringify({
    kind: 'CONNECTOR', name: 'TAPD 连接器', version: '1.2.0', description: '同步需求',
    changelog: '支持分页', manifest: { entry: 'connector.json' },
    payload: { files: { 'connector.json': '{"url":"https://example"}' } },
  }));
  assert.equal(valid.kind, 'CONNECTOR');
  assert.equal(valid.manifest, '{"entry":"connector.json"}');
  assert.equal(JSON.parse(String(valid.payload)).files['connector.json'], '{"url":"https://example"}');
  assert.equal(valid.expectedRevision, 0);

  assert.throws(() => parseSubmission('not json'), /不是合法 JSON/);
  assert.throws(() => parseSubmission(JSON.stringify({ kind: 'PLUGIN', name: 'x', version: '1.0.0', manifest: {}, payload: {} })), /kind/);
  assert.throws(() => parseSubmission(JSON.stringify({ kind: 'SKILL', name: 'x', version: '../1', manifest: {}, payload: {} })), /version/);
  assert.throws(() => parseSubmission(JSON.stringify({ kind: 'SKILL', name: 'x', version: '1.0.0', payload: {} })), /manifest/);
  assert.throws(() => parseSubmission(JSON.stringify({ kind: 'SKILL', name: 'x', version: '1.0.0', manifest: {}, payload: { files: { ['a'.repeat(600 * 1024)]: '' } } })), /payload/);
});
