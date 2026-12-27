import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveBorder } from '../../../src/tui/LogsPanel.js';
import { tagColors } from '../../../src/utils.js';
import { theme } from '../../../src/tui/theme.js';

describe('resolveBorder (LogsPanel)', () => {
  it('focus always wins, regardless of filter', () => {
    assert.equal(resolveBorder(true, null, null), theme.accent);
    assert.equal(resolveBorder(true, 'api', 0), theme.accent);
  });

  it('returns the dim border when no filter and not focused', () => {
    assert.equal(resolveBorder(false, null, null), theme.border);
  });

  it('returns the dim border when filter is set but colorIdx is unknown', () => {
    assert.equal(resolveBorder(false, 'api', null), theme.border);
  });

  it('returns the tagColor for the filtered service when known and not focused', () => {
    for (let i = 0; i < tagColors.length; i++) {
      assert.equal(resolveBorder(false, 'svc', i), tagColors[i]);
    }
  });

  it('wraps colorIdx modulo tagColors.length', () => {
    assert.equal(resolveBorder(false, 'svc', tagColors.length), tagColors[0]);
    assert.equal(resolveBorder(false, 'svc', tagColors.length + 3), tagColors[3]);
  });
});
