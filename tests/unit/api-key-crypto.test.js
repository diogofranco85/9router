import { describe, expect, it } from "vitest";
import {
  decryptApiKey,
  encryptApiKey,
  hashApiKey,
  maskApiKey,
  publicApiKeyView,
} from "../../src/lib/auth/apiKeyCrypto.js";

const SECRET = "test-api-key-secret";

describe("API key encryption", () => {
  it("hashes the same key to a stable lookup value that is not the plaintext", () => {
    const plain = "sk-machine-abc123-deadbeef";
    expect(hashApiKey(plain, SECRET)).toBe(hashApiKey(plain, SECRET));
    expect(hashApiKey(plain, SECRET)).not.toBe(plain);
    expect(hashApiKey(plain, SECRET)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("encrypts and decrypts a key without storing plaintext", () => {
    const plain = "sk-machine-abc123-deadbeef";
    const encrypted = encryptApiKey(plain, SECRET);
    expect(encrypted).not.toContain(plain);
    expect(decryptApiKey(encrypted, SECRET)).toBe(plain);
  });

  it("exposes only a mask in the public key view", () => {
    const view = publicApiKeyView({
      id: "k1",
      key: hashApiKey("sk-machine-abc123-deadbeef", SECRET),
      keyEncrypted: encryptApiKey("sk-machine-abc123-deadbeef", SECRET),
      keyPrefix: maskApiKey("sk-machine-abc123-deadbeef"),
      name: "prod",
    });
    expect(view.key).toBeUndefined();
    expect(view.keyEncrypted).toBeUndefined();
    expect(view.masked).toBe(maskApiKey("sk-machine-abc123-deadbeef"));
    expect(JSON.stringify(view)).not.toContain("sk-machine-abc123-deadbeef");
  });
});
