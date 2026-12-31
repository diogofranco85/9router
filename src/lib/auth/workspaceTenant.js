import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes, randomUUID } from "node:crypto";

const workspaceStore = new AsyncLocalStorage();
const GENERATED_SLUG = /^u[0-9a-f]{10}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function generateWorkspaceTenant() {
  return {
    tenantId: randomUUID(),
    tenantSlug: `u${randomBytes(5).toString("hex")}`,
  };
}

export function isGeneratedWorkspaceTenant(value) {
  return UUID.test(String(value?.tenantId || "")) && GENERATED_SLUG.test(String(value?.tenantSlug || ""));
}

export function resourceBelongsToWorkspace(resource, workspace) {
  if (!workspace?.tenantId) return true;
  return String(resource?.tenantId || "") === String(workspace.tenantId);
}

export function getCurrentWorkspace() {
  const store = workspaceStore.getStore();
  if (!store || store.unscoped) return null;
  return store;
}

export function runWithWorkspace(workspace, fn) {
  return workspaceStore.run(workspace || { unscoped: true }, fn);
}

export async function resolveRequestWorkspace(request = null) {
  try {
    const { extractClientApiKey } = await import("@/sse/services/keyAccess.js");
    const { getApiKeyByKey } = await import("@/lib/db/repos/apiKeysRepo.js");
    const { getUserById } = await import("@/lib/db/repos/usersRepo.js");
    const apiKey = extractClientApiKey(request);
    if (apiKey) {
      const record = await getApiKeyByKey(apiKey);
      if (record?.userId) {
        const user = await getUserById(record.userId);
        if (user?.tenantId) {
          return { tenantId: user.tenantId, userId: user.id, tenantSlug: user.tenantSlug || null };
        }
      }
    }
  } catch {
    // Inference can still fall through to the dashboard session.
  }

  try {
    const { getAccessSession } = await import("./accessControl.js");
    const session = await getAccessSession(request);
    if (session?.tenantId) {
      return {
        tenantId: session.tenantId,
        userId: session.userId || null,
        tenantSlug: session.tenantSlug || null,
      };
    }
  } catch {
    // Background jobs and CLI calls without cookies stay unscoped.
  }

  return null;
}

export async function withRequestWorkspace(request, fn) {
  if (workspaceStore.getStore()) return fn();
  const workspace = await resolveRequestWorkspace(request);
  return runWithWorkspace(workspace, fn);
}

export async function getWorkspaceScope() {
  const stored = workspaceStore.getStore();
  if (stored?.unscoped) return null;
  const current = getCurrentWorkspace();
  if (current?.tenantId) return current;
  try {
    const { getAccessSession } = await import("./accessControl.js");
    const session = await getAccessSession();
    if (session?.tenantId) {
      return {
        tenantId: session.tenantId,
        userId: session.userId || null,
        tenantSlug: session.tenantSlug || null,
      };
    }
  } catch {
    // Repo calls outside a request stay unscoped.
  }
  return current;
}

export async function workspaceTenantWhere() {
  const scope = await getWorkspaceScope();
  return scope?.tenantId ? { tenantId: scope.tenantId } : {};
}
