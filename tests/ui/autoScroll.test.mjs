import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advanceAutoScroll } from '../../src/lib/ui/autoScroll.ts';

test('automatic scrolling advances at 100px per second and loops without reversing', () => {
  assert.equal(advanceAutoScroll(20, 100, 100), 30);
  assert.equal(advanceAutoScroll(99, 100, 100), 9);
  assert.equal(advanceAutoScroll(100, 100, 100), 10);
  assert.equal(advanceAutoScroll(50, 30000, 100), 60, 'returning from a background tab must not leap');
  assert.equal(advanceAutoScroll(50, 100, 0), 0);
});
