import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { format } from "prettier";
import { expect, test } from "vitest";

const root = new URL("../", import.meta.url);

function read(path: string) {
  return readFileSync(fileURLToPath(new URL(path, root)), "utf8").replace(
    /\r\n/g,
    "\n",
  );
}

function configuration() {
  return read(".github/dependabot.yml");
}

function ecosystem(name: "npm" | "github-actions") {
  const block = configuration()
    .split(/(?=^ {2}- package-ecosystem: )/m)
    .find((item) => item.startsWith(`  - package-ecosystem: ${name}\n`));
  if (!block) throw new Error(`Missing ${name} configuration`);
  return block;
}

function group(name: "three" | "vite") {
  const pattern = new RegExp(
    `^      ${name}:\\n([\\s\\S]*?)(?=^      [\\w-]+:|(?![\\s\\S]))`,
    "m",
  );
  const match = ecosystem("npm").match(pattern);
  if (!match) throw new Error(`Missing ${name} group`);
  return match[1];
}

function prefix(name: "npm" | "github-actions") {
  return ecosystem(name).match(/^\s+prefix: (\S+)$/m)?.[1];
}

test("AC1: valid Dependabot configuration", async () => {
  const input = configuration();
  expect(await format(input, { parser: "yaml" })).toContain("version: 2");
});

test("AC2: both ecosystems target develop", () => {
  for (const name of ["npm", "github-actions"] as const) {
    expect(ecosystem(name)).toMatch(/directory: \//);
    expect(ecosystem(name)).toMatch(/target-branch: develop/);
  }
});

test("AC3: weekly direct npm updates", () => {
  expect(ecosystem("npm")).toMatch(/interval: weekly/);
  expect(ecosystem("npm")).toMatch(/dependency-type: direct/);
});

test("AC4: three and vite have separate groups", () => {
  expect(group("three")).toMatch(/- three/);
  expect(group("vite")).toMatch(/- vite/);
  expect(group("three")).not.toMatch(/- vite/);
  expect(group("vite")).not.toMatch(/- three/);
});

test("AC5: conventional prefixes", () => {
  expect(prefix("npm")).toBe("chore");
  expect(prefix("github-actions")).toBe("chore");
});

test("AC6: no Dependabot bypass", () => {
  for (const name of ["npm", "github-actions"] as const) {
    expect(ecosystem(name)).not.toMatch(/auto-merge|bypass/);
  }
  expect(read(".github/workflows/ci.yml")).not.toMatch(
    /github\.actor.*dependabot/i,
  );
});

test("AC7: security updates are not disabled", () => {
  expect(configuration()).not.toMatch(/ignore:/);
});

test("AC8: developer documentation", () => {
  const docs = read("docs/ci.md");
  expect(docs).toContain("Dependabot");
  expect(docs).toContain("security updates");
  expect(docs).toContain("develop");
});
