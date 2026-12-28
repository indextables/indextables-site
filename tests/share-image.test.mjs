// @spec SITE-UI-SHARE-001
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import test from 'node:test';
import sharp from 'sharp';

test('the committed share card is a 1200 × 630 PNG below 300 kB', async () => {
  const file = new URL('../public/share.png', import.meta.url);
  const { format, width, height } = await sharp(file.pathname).metadata();
  assert.deepEqual({ format, width, height }, { format: 'png', width: 1200, height: 630 });
  assert.ok(statSync(file).size < 300_000);
});
