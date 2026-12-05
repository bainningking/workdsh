import test from 'node:test';
import assert from 'node:assert/strict';
import { agentPresetProjectionDefinition as projection } from '@deepseek-ai/dsh-agent-preset-registry';

test('preset projection restores the selected composition rather than the creation preset', () => {
  // Controlled event fixtures; this does not create or resume a native Session.
  const header = Object.freeze({ agentPreset: 'sfwork-a' });
  const events = [
    { type: 'agent-preset/selected', seq: 1, time: 1, data: { agentPreset: 'sfwork-b' } },
    { type: 'sfwork/probe', seq: 2, time: 2, data: {}, ignorable: true },
  ];
  const replay = () => events.reduce((state, event) => projection.apply(state, event), projection.init(header));
  assert.equal(projection.init(header), 'sfwork-a');
  assert.equal(replay(), 'sfwork-b');
  assert.equal(replay(), 'sfwork-b');
  assert.equal(header.agentPreset, 'sfwork-a');
  assert.equal(projection.init({}), null);
  assert.equal(projection.wire.view(replay()), 'sfwork-b');
});
