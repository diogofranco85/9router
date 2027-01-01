# SaaS admin console and customer workspace

## Intent

The current `/dashboard` is the operator console. Only Bifrost `admin` (also `owner` / `administrador`) may open it. Each SaaS customer gets `/workspace` inside their generated tenant.

## Goals

- `/dashboard` admin-only: CLI tools, proxy pools, translator, MITM, settings, operator usage.
- `/workspace` for the signed-in customer: providers, media providers, combos, API keys, usage, quota, consumption by key, live agent, logs.
- `/v1` identifies the user from the API key and uses only that tenant's providers.
- API keys stored hashed for lookup and encrypted for owner reveal. Lists return only a mask.
- Request logs retained 30 days and scoped to the tenant.

## Non-goals

- Sharing a workspace with friends (later).
- Rewriting Bifrost OIDC.
- `prisma db push` unless a write fails and the user asks.

## Design

- Persist `bifrostRoles` on the local user at login and role webhook.
- Session exposes `isAdmin`.
- Login destination: admin `/dashboard`, customer with dashboard access `/workspace`, else chat or account.
- Non-admin hitting `/dashboard` is sent to `/workspace`.
- New keys: `key` holds HMAC-SHA256, `keyEncrypted` holds AES-256-GCM, `keyPrefix` holds the mask. Lookup accepts hash or legacy plaintext.
- Usage rows store the key hash, never the plaintext.
- Observability deletes request details older than 30 days.
- Active requests include the detected client agent from User-Agent.
