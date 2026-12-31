import { describe, expect, it } from "vitest";
import { oidcCallbackErrorCode } from "../../src/lib/auth/oidcCallbackError.js";

describe("OIDC callback error mapping", () => {
  it("keeps a real local block as oidc_user_not_allowed", () => {
    const error = new Error("User is blocked");
    error.code = "oidc_user_not_allowed";
    expect(oidcCallbackErrorCode(error)).toBe("oidc_user_not_allowed");
  });

  it("does not treat database or unexpected failures as a blocked account", () => {
    expect(oidcCallbackErrorCode(new Error("Unknown argument `bifrostUserId`"))).toBe("oidc_callback_failed");
    expect(oidcCallbackErrorCode({ code: "P2022", message: "column missing" })).toBe("oidc_callback_failed");
  });
});
