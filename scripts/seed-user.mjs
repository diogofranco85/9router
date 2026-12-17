#!/usr/bin/env node
/**
 * Seed one dashboard user (access control).
 *
 * Required env:
 *   DATABASE_PROVIDER=postgres|mongodb
 *   DATABASE_URL=...
 *
 * Optional env:
 *   SEED_USER_EMAIL=admin@example.com
 *   SEED_USER_PASSWORD=change-me
 *   SEED_USER_NAME=Admin
 *   SEED_USER_MUST_CHANGE=true|false   (default: false for seeded accounts)
 *   SEED_ENABLE_ACCESS_CONTROL=true|false  (default: true)
 *   SEED_BLOCK_ENV_PASSWORD=true|false     (default: true — disable shared password-only login)
 *
 * Usage:
 *   DATABASE_PROVIDER=mongodb DATABASE_URL=... node scripts/seed-user.mjs
 *   npm run seed:user
 *
 * Note: always clears passkeys for the seeded user — login is email+password
 * (and optional TOTP if the user enables it later). Passkey is not part of seed.
 */
import { disconnectPrisma, getDatabaseProvider, describeDatabaseTarget } from "../src/lib/db/client.js";
// Import repos directly — the db barrel pulls modules that use the Next `@/` alias,
// which Node cannot resolve when running this script outside Next.
import {
  createUser,
  getUserByEmail,
  setUserPassword,
} from "../src/lib/db/repos/usersRepo.js";
import { deletePasskeysByUserId } from "../src/lib/db/repos/passkeysRepo.js";
import { getSettings, updateSettings } from "../src/lib/db/repos/settingsRepo.js";

function envFlag(name, defaultValue) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return defaultValue;
  return !["0", "false", "no", "off"].includes(String(raw).trim().toLowerCase());
}

const email = String(process.env.SEED_USER_EMAIL || "admin@example.com").trim().toLowerCase();
const password = String(process.env.SEED_USER_PASSWORD || process.env.INITIAL_PASSWORD || "change-me");
const name = String(process.env.SEED_USER_NAME || "Admin").trim() || "Admin";
const mustChangePassword = envFlag("SEED_USER_MUST_CHANGE", false);
const enableAccessControl = envFlag("SEED_ENABLE_ACCESS_CONTROL", true);
const blockEnvPassword = envFlag("SEED_BLOCK_ENV_PASSWORD", true);

if (!email.includes("@")) {
  console.error("[seed-user] SEED_USER_EMAIL must be a valid email");
  process.exit(1);
}
if (!password || password.length < 6) {
  console.error("[seed-user] SEED_USER_PASSWORD must be at least 6 characters");
  process.exit(1);
}

const provider = getDatabaseProvider();
console.log(`[seed-user] provider=${provider} target=${describeDatabaseTarget()}`);

let userId;
const existing = await getUserByEmail(email);
if (existing) {
  await setUserPassword(existing.id, password, { mustChangePassword });
  userId = existing.id;
  console.log(`[seed-user] updated password for existing user ${email} (${existing.id})`);
} else {
  const { user } = await createUser({
    email,
    name,
    password,
    mustChangePassword,
    permDashboard: true,
    permChat: true,
    permApi: true,
  });
  userId = user.id;
  console.log(`[seed-user] created user ${user.email} (${user.id})`);
}

// Seeded accounts authenticate with email+password only — strip any passkeys.
const removed = await deletePasskeysByUserId(userId);
if (removed > 0) {
  console.log(`[seed-user] removed ${removed} passkey(s) for ${email}`);
} else {
  console.log(`[seed-user] no passkeys for ${email} (password-only login)`);
}

const settingsPatch = {};
if (enableAccessControl) settingsPatch.accessControlEnabled = true;
// Requires at least one user (just ensured above) + access control on.
if (blockEnvPassword) {
  settingsPatch.accessControlEnabled = true;
  settingsPatch.blockEnvPassword = true;
}

if (Object.keys(settingsPatch).length) {
  const before = await getSettings();
  await updateSettings(settingsPatch);
  if (settingsPatch.accessControlEnabled && !before.accessControlEnabled) {
    console.log("[seed-user] enabled accessControlEnabled");
  }
  if (settingsPatch.blockEnvPassword && !before.blockEnvPassword) {
    console.log("[seed-user] blocked shared .env password-only login");
  } else if (settingsPatch.blockEnvPassword) {
    console.log("[seed-user] shared .env password-only login already blocked");
  }
}

await disconnectPrisma();
console.log(`[seed-user] done — login with email ${email} + password (not INITIAL_PASSWORD alone)`);
