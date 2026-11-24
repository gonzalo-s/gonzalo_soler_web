import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const layout = readFileSync(new URL('../../src/app/layout.tsx', import.meta.url), 'utf8');
const script = JSON.parse(layout.match(/__html:\s*("(?:[^"\\]|\\.)*")/)[1]);

test('the initial theme defaults to dark and honors saved choices before hydration', () => {
  assert.match(layout, /<html[^>]*data-theme="dark"/);
  for (const [cookie, expected] of [
    ['', 'dark'],
    ['theme=dark', 'dark'],
    ['theme=light', 'light'],
    ['other=value; theme=light; another=value', 'light'],
    ['theme=invalid', 'dark'],
    ['other_theme=light', 'dark'],
  ]) {
    const document = { cookie, documentElement: { dataset: {} } };
    runInNewContext(script, { document });
    assert.equal(document.documentElement.dataset.theme, expected, cookie);
  }
});
