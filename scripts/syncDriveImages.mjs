import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import Papa from 'papaparse';

try {
  process.loadEnvFile('.env.local');
} catch {}

const OUT_DIR = new URL('../public/images/projects/', import.meta.url);
const MANIFEST = new URL('manifest.json', OUT_DIR);
const PUBLIC_PREFIX = '/images/projects/';
const MAX_BYTES = 10 * 1024 * 1024;
const SAFE_SLUG = /^[a-z0-9][a-z0-9_-]*$/i;
const EXTENSIONS = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
};

// Keep in sync with toDriveImageUrl in src/lib/ui/driveDownloadUrl.ts
function toDirectUrl(url) {
  const match = url.match(/drive\.google\.com\/file\/d\/([^/]+)/);
  return match ? `https://drive.google.com/uc?export=view&id=${match[1]}` : url;
}

async function readManifest() {
  try {
    return JSON.parse(await readFile(MANIFEST, 'utf8'));
  } catch {
    return {};
  }
}

async function download(url) {
  const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
  const extension = EXTENSIONS[type];
  if (!extension) throw new Error(`not an image (content-type "${type}")`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error(`larger than ${MAX_BYTES} bytes`);
  return { bytes, extension };
}

async function downloadWithRetry(url, attempts = 3) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await download(url);
    } catch (error) {
      if (attempt >= attempts) throw error;
    }
  }
}

async function removeStale(slug, keep) {
  for (const name of await readdir(OUT_DIR)) {
    if (name !== keep && name.startsWith(`${slug}.`) && SAFE_SLUG.test(name.slice(0, name.lastIndexOf('.')))) {
      await rm(new URL(name, OUT_DIR));
    }
  }
}

async function main() {
  const csvUrl = process.env.PROJECT_CSV_URL?.trim();
  if (!csvUrl) {
    console.warn('[sync-images] PROJECT_CSV_URL is not set; keeping existing images.');
    return;
  }

  const response = await fetch(`${csvUrl}${csvUrl.includes('?') ? '&' : '?'}_cb=${Date.now()}`);
  if (!response.ok) throw new Error(`project CSV returned HTTP ${response.status}`);
  const { data: rows } = Papa.parse(await response.text(), { header: true, skipEmptyLines: true });

  await mkdir(OUT_DIR, { recursive: true });
  const previous = await readManifest();
  const next = {};

  for (const row of rows) {
    const slug = row.slug?.trim();
    const source = row.imageSrc?.trim();
    if (!slug || !source || !/^https?:\/\//i.test(source)) continue;
    if (!SAFE_SLUG.test(slug)) {
      console.warn(`[sync-images] skipping unsafe slug "${slug}".`);
      continue;
    }
    try {
      const { bytes, extension } = await downloadWithRetry(toDirectUrl(source));
      const file = `${slug}.${extension}`;
      await writeFile(new URL(file, OUT_DIR), bytes);
      await removeStale(slug, file);
      next[slug] = `${PUBLIC_PREFIX}${file}`;
      console.log(`[sync-images] ${slug}: saved ${file}`);
    } catch (error) {
      if (previous[slug]) next[slug] = previous[slug];
      console.warn(
        `[sync-images] ${slug}: ${error.message}; ${previous[slug] ? 'kept previous copy' : 'no fallback'}.`,
      );
    }
  }

  await writeFile(MANIFEST, `${JSON.stringify(next, null, 2)}\n`);
}

main().catch((error) => {
  console.warn(`[sync-images] skipped: ${error.message}. Existing images are unchanged.`);
});
