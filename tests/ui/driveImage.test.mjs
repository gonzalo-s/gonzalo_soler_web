import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toDriveImageUrl } from '../../src/lib/ui/driveDownloadUrl.ts';

test('Drive share links become direct image URLs and other URLs are untouched', () => {
  assert.equal(
    toDriveImageUrl('https://drive.google.com/file/d/ABC_123/view?usp=drive_link'),
    'https://drive.google.com/uc?export=view&id=ABC_123',
  );
  assert.equal(toDriveImageUrl('https://i.postimg.cc/x/a.png'), 'https://i.postimg.cc/x/a.png');
  assert.equal(toDriveImageUrl('/images/local.png'), '/images/local.png');
});
