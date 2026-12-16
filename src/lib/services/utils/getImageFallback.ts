import { readFileSync } from 'node:fs';
import { join } from 'node:path';

let manifest: Record<string, string> | undefined;

function loadManifest(): Record<string, string> {
  if (manifest) return manifest;
  try {
    manifest = JSON.parse(readFileSync(join(process.cwd(), 'public/images/projects/manifest.json'), 'utf8'));
  } catch {
    manifest = {};
  }
  return manifest!;
}

export function getImageFallback(slug: string): string | undefined {
  return loadManifest()[slug];
}
