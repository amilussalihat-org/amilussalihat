/**
 * One-command verification, remote D1 migration, build, Worker deploy & GitHub push helper.
 *
 * Prerequisites:
 *   1. Wrangler authenticated to the Cloudflare account owning D1 DB 80816053-c7ce-41cb-9ac4-918b6f25a5c9
 *   2. Git authenticated with push access to https://github.com/amilussalihat-org/amilussalihat.git
 *
 * Usage:
 *   npm run ship
 */

import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const wranglerEntry = path.join(rootDir, "node_modules", "wrangler", "bin", "wrangler.js");
const viteEntry = path.join(rootDir, "node_modules", "vite", "bin", "vite.js");
const vitestEntry = path.join(rootDir, "node_modules", "vitest", "vitest.mjs");
const tscEntry = path.join(rootDir, "node_modules", "typescript", "bin", "tsc");

function runNode(scriptPath, args = []) {
  execFileSync(process.execPath, [scriptPath, ...args], {
    cwd: rootDir,
    stdio: "inherit",
  });
}

function main() {
  console.log("1/6 Checking Cloudflare D1 target database...");
  runNode(wranglerEntry, ["d1", "info", "DB"]);

  console.log("2/6 Typechecking & running Vitest Workers suite...");
  runNode(tscEntry, ["-b"]);
  runNode(vitestEntry, ["run"]);

  console.log("3/6 Applying remote Cloudflare D1 migrations...");
  runNode(wranglerEntry, ["d1", "migrations", "apply", "DB", "--remote"]);

  console.log("4/6 Building production SPA + Worker bundle...");
  runNode(viteEntry, ["build"]);

  console.log("5/6 Deploying Worker to Cloudflare...");
  runNode(wranglerEntry, ["deploy"]);

  console.log("6/6 Pushing main branch to GitHub origin...");
  execFileSync("git", ["push", "-u", "origin", "main"], {
    cwd: rootDir,
    stdio: "inherit",
  });

  console.log("Done! Amilus Salihat is live at https://amilussalihat.amilussalihat-org.workers.dev");
}

main();
