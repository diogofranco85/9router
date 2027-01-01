import { describe, expect, it } from "vitest";
import { REQUEST_LOG_RETENTION_DAYS, requestLogCutoff } from "../../src/lib/auth/requestLogRetention.js";

describe("Request log retention", () => {
  it("keeps logs for 30 days", () => {
    expect(REQUEST_LOG_RETENTION_DAYS).toBe(30);
    const now = new Date("2027-01-31T12:00:00.000Z");
    expect(requestLogCutoff(now).toISOString()).toBe("2027-01-01T12:00:00.000Z");
  });
});
