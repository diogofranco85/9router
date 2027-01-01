import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("docker private package install", () => {
  it("installs @frani-ai from GitHub Packages with a build secret", () => {
    const dockerfile = readFileSync(resolve("../Dockerfile"), "utf8");
    const dockerignore = readFileSync(resolve("../.dockerignore"), "utf8");

    expect(dockerfile).toMatch(/npm\.pkg\.github\.com/);
    expect(dockerfile).toMatch(/type=secret,id=npm_token/);
    expect(dockerfile).toMatch(/npm install/);
    expect(dockerfile).toMatch(/rm -f \.npmrc/);
    expect(dockerignore).toMatch(/^\.npmrc$/m);
  });
});
