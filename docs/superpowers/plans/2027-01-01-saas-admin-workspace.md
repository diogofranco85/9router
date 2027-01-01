# SaaS admin console and customer workspace Implementation Plan

> **For agentic workers:** implement task-by-task with TDD. Do not commit unless asked.

**Goal:** Keep `/dashboard` for Bifrost admins and give each SaaS user a tenant-scoped `/workspace`.

**Architecture:** Persist Bifrost roles, split UI routes, encrypt API keys, retain logs 30 days, show live agents.

**Tech Stack:** Next.js App Router, Prisma Mongo/Postgres, Node crypto, Vitest.

**Spec:** `docs/superpowers/specs/2027-01-01-saas-admin-workspace-design.md`

## Global Constraints

- Respond in Portuguese to the user; code identifiers stay English.
- Do not echo secrets. Do not commit. Do not `prisma db push` unless asked.
- Tests: `cd tests && NODE_ENV=development npx vitest run <file>`

## Review Focus

- Non-admin with `dashboard:read` opening `/dashboard` must land on `/workspace`.
- Listing keys must never return plaintext or ciphertext.
- `/v1` with a customer key must not see another tenant's providers.
- Logs older than 30 days must disappear for that tenant.
- Legacy plaintext keys must still authenticate until rotated.

### Task 1: Admin vs workspace routing helpers

Tests: `tests/unit/saas-admin-workspace.test.js`

### Task 2: Encrypted API keys

Tests: `tests/unit/api-key-crypto.test.js`

### Task 3: 30-day logs and agent detection

Tests: `tests/unit/request-log-retention.test.js`, `tests/unit/detect-agent.test.js`

### Task 4: Wire login, guard, repos, workspace UI
