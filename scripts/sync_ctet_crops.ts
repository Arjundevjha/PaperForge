#!/usr/bin/env node

/**
 * PaperForge India — Upload Authentic CTET Question Crops to Supabase Storage
 *
 * Streams all PNG screenshots under papers/ctet/crops/<paper_id>/*.png
 * to the Supabase Storage bucket ('paperforge') under competitive/ctet/<paper_id>/*.png.
 *
 * Usage:
 *   npx tsx scripts/sync_ctet_crops.ts [--paper <paper_id>]
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { getStorageProvider, SupabaseStorageProvider } from '../packages/storage/src/index';

const CROPS_ROOT = path.resolve(process.cwd(), 'papers/ctet/crops');

interface UploadTask {
  localPath: string;
  remotePath: string;
  size: number;
}

function collectTasks(paperFilter?: string): UploadTask[] {
  if (!fs.existsSync(CROPS_ROOT)) {
    return [];
  }
  const paperDirs = fs
    .readdirSync(CROPS_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && (!paperFilter || d.name === paperFilter));

  const tasks: UploadTask[] = [];
  for (const dir of paperDirs) {
    const fullDir = path.join(CROPS_ROOT, dir.name);
    for (const file of fs.readdirSync(fullDir)) {
      if (!file.toLowerCase().endsWith('.png')) continue;
      const localPath = path.join(fullDir, file);
      tasks.push({
        localPath,
        remotePath: `competitive/ctet/${dir.name}/${file}`,
        size: fs.statSync(localPath).size,
      });
    }
  }
  return tasks;
}

async function main(): Promise<void> {
  const paperIdx = process.argv.indexOf('--paper');
  const paperFilter = paperIdx >= 0 ? process.argv[paperIdx + 1] : undefined;

  const tasks = collectTasks(paperFilter);
  if (tasks.length === 0) {
    console.error(`No PNG crops found under ${CROPS_ROOT}${paperFilter ? `/${paperFilter}` : ''}`);
    process.exit(1);
  }

  const totalMb = (tasks.reduce((s, t) => s + t.size, 0) / (1024 * 1024)).toFixed(2);
  console.log(`[CTET Crops] Uploading ${tasks.length} PNGs (${totalMb} MB) to Supabase Storage...`);

  const storage = getStorageProvider('supabase') as SupabaseStorageProvider;
  const startTime = Date.now();
  let completed = 0;
  let failed = 0;
  let cursor = 0;
  const CONCURRENCY = 12;

  async function worker() {
    while (cursor < tasks.length) {
      const task = tasks[cursor++];
      try {
        const buffer = fs.readFileSync(task.localPath);
        await storage.upload(task.remotePath, buffer, 'image/png');
        completed += 1;
      } catch (err: unknown) {
        failed += 1;
        console.error(
          `  [!] Failed ${task.remotePath}:`,
          err instanceof Error ? err.message : String(err),
        );
      }
      if (completed % 50 === 0 || completed + failed === tasks.length) {
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
        console.log(`  [Progress] ${completed}/${tasks.length} uploaded (${failed} failed) in ${elapsed}s`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  console.log(`[CTET Crops] Done: ${completed} uploaded, ${failed} failed.`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
