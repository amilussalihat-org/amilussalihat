/**
 * Creates or updates an Admin user directly in Cloudflare D1 using PBKDF2-SHA256.
 *
 * Usage:
 *   node scripts/create-admin.mjs --local --email=admin@amilussalihat.org --name="Admin" --password="YourStrongPassword"
 *   node scripts/create-admin.mjs --remote --email=admin@amilussalihat.org --name="Admin" --password="YourStrongPassword"
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function getArg(prefix) {
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length) : "";
}

function hashPassword(password) {
  const iterations = 100000;
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto
    .pbkdf2Sync(password, Buffer.from(salt, "hex"), iterations, 32, "sha256")
    .toString("hex");
  return `pbkdf2_sha256$${iterations}$${salt}$${derived}`;
}

function sqlStr(val) {
  return `'${String(val ?? "").replace(/'/g, "''")}'`;
}

async function main() {
  const isRemote = process.argv.includes("--remote");
  const email = getArg("--email=").trim().toLowerCase();
  const fullName = getArg("--name=").trim() || "Amilus Salihat Admin";
  const password = getArg("--password=");

  if (!email || !password || password.length < 8) {
    console.error(
      "Usage: node scripts/create-admin.mjs [--local|--remote] --email=admin@example.com --password=StrongPassword8+"
    );
    process.exit(1);
  }

  const hash = hashPassword(password);
  const tmpFile = path.join(rootDir, ".wrangler", "create-admin.sql");
  fs.mkdirSync(path.dirname(tmpFile), { recursive: true });
  fs.writeFileSync(
    tmpFile,
    `INSERT INTO members (email, full_name, password_hash, role, membership_tier, membership_status)
VALUES (${sqlStr(email)}, ${sqlStr(fullName)}, ${sqlStr(hash)}, 'admin', 'patron', 'active')
ON CONFLICT(email) DO UPDATE SET
  full_name = excluded.full_name,
  password_hash = excluded.password_hash,
  role = 'admin',
  membership_status = 'active',
  updated_at = datetime('now');`,
    "utf8"
  );

  const wranglerBin = path.join(
    rootDir,
    "node_modules",
    ".bin",
    process.platform === "win32" ? "wrangler.cmd" : "wrangler"
  );

  execFileSync(
    wranglerBin,
    ["d1", "execute", "DB", isRemote ? "--remote" : "--local", "--file", tmpFile],
    {
      cwd: rootDir,
      stdio: "inherit",
      shell: process.platform === "win32",
    }
  );
  fs.unlinkSync(tmpFile);
  console.log(`Admin account ready for ${email} (${isRemote ? "remote" : "local"} D1).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
