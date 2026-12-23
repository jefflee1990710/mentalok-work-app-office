/** @module tests/office-source — verify the complete monorepo without compiling it. */
import { expect, test } from 'bun:test';
import { revision } from '../shared/upstream.js';
import { verifySource } from '../shared/source.js';
import source from '../shared/collabora/sources.json';

test('the pinned Online source includes its matching engine and verifies offline', async () => {
  expect(source.commit).toBe(revision);
  expect(source.engineTree).toBe('edf14da7efce2193def5b757a4661bceb424b90d');
  await verifySource();
},30000);
