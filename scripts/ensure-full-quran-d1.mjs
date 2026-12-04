/**
 * Idempotently ensures all 114 Surahs (6,236 Ayahs) and all 8 translations
 * (49,888 translation rows) are loaded in Cloudflare D1.
 *
 * Usage:
 *   node scripts/ensure-full-quran-d1.mjs --local
 *   node scripts/ensure-full-quran-d1.mjs --remote
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const wranglerEntry = path.join(rootDir, "node_modules", "wrangler", "bin", "wrangler.js");

const args = process.argv.slice(2);
const isRemote = args.includes("--remote");
const force = args.includes("--force");
const targetFlag = isRemote ? "--remote" : "--local";

function queryCounts() {
  const out = execFileSync(
    process.execPath,
    [
      wranglerEntry,
      "d1",
      "execute",
      "DB",
      targetFlag,
      "--json",
      "--command",
      "SELECT (SELECT COUNT(*) FROM ayahs) AS ayahs_count, (SELECT COUNT(*) FROM ayah_translations) AS trans_count, (SELECT COUNT(DISTINCT ayah_id) FROM ayah_words) AS wbw_ayahs_count;",
    ],
    { cwd: rootDir, encoding: "utf8" }
  );
  const parsed = JSON.parse(out);
  const row = parsed?.[0]?.results?.[0] ?? {};
  return {
    ayahsCount: Number(row.ayahs_count ?? 0),
    transCount: Number(row.trans_count ?? 0),
    wbwAyahsCount: Number(row.wbw_ayahs_count ?? 0),
  };
}

function executeGzFile(gzName, tmpDir) {
  const gzPath = path.join(rootDir, "data", gzName);
  const sqlPath = path.join(tmpDir, gzName.replace(/\.gz$/, ""));
  const decompressed = zlib.gunzipSync(fs.readFileSync(gzPath));
  fs.writeFileSync(sqlPath, decompressed);
  console.log(`Executing ${gzName} (${(decompressed.length / 1048576).toFixed(2)} MB SQL) on D1 (${targetFlag})...`);
  try {
    execFileSync(
      process.execPath,
      [wranglerEntry, "d1", "execute", "DB", targetFlag, "--yes", "--file", sqlPath],
      { cwd: rootDir, stdio: "inherit" }
    );
  } finally {
    fs.rmSync(sqlPath, { force: true });
  }
}

function main() {
  const before = queryCounts();
  console.log(`Current D1 (${targetFlag}) counts:`, before);

  if (!force && before.ayahsCount >= 6236 && before.transCount >= 49888 && before.wbwAyahsCount >= 6236) {
    console.log(
      `All 6,236 ayahs, 49,888 translations, and 6,236 WBW ayahs are already seeded in D1 (${targetFlag}). Skipping.`
    );
    return;
  }

  const tmpDir = path.join(rootDir, ".wrangler", "tmp-seed");
  fs.mkdirSync(tmpDir, { recursive: true });

  try {
    if (force || before.ayahsCount < 6236) {
      executeGzFile("quran-full-ayahs.sql.gz", tmpDir);
    }
    if (force || before.transCount < 49888) {
      executeGzFile("quran-full-bn.sql.gz", tmpDir);
      executeGzFile("quran-full-en.sql.gz", tmpDir);
    }
    if (force || before.wbwAyahsCount < 6236) {
      executeGzFile("quran-full-wbw.sql.gz", tmpDir);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const after = queryCounts();
  console.log(`Verified D1 (${targetFlag}) counts:`, after);
  if (after.ayahsCount < 6236 || after.transCount < 49888 || after.wbwAyahsCount < 6236) {
    throw new Error(
      `D1 seed verification failed: expected >= 6236 ayahs, >= 49888 translations, and >= 6236 WBW ayahs, got ${JSON.stringify(after)}`
    );
  }

  // Keep precomputed overview stats and FTS5 search index synced when seeding a fresh DB
  const rebuildFile = path.join(rootDir, "migrations", "0010_d1_search_fts_and_stats.sql");
  if (fs.existsSync(rebuildFile)) {
    const tmpRebuild = path.join(rootDir, ".wrangler", "tmp-seed-rebuild.sql");
    fs.writeFileSync(
      tmpRebuild,
      `DELETE FROM ayah_search_fts;\n` +
        fs
          .readFileSync(rebuildFile, "utf8")
          .replace(/CREATE TABLE IF NOT EXISTS[\s\S]*?\);/gi, "")
          .replace(/CREATE VIRTUAL TABLE IF NOT EXISTS[\s\S]*?\);/gi, ""),
      "utf8"
    );
    try {
      execFileSync(
        process.execPath,
        [wranglerEntry, "d1", "execute", "DB", targetFlag, "--yes", "--file", tmpRebuild],
        { cwd: rootDir, stdio: "inherit" }
      );
    } finally {
      fs.rmSync(tmpRebuild, { force: true });
    }
  }
}

main();
