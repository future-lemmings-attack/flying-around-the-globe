import { spawnSync } from "node:child_process";
import { error, log } from "node:console";
import { readFileSync } from "node:fs";
import process from "node:process";

const filename = "coverage-thresholds.json";
const metrics = ["lines", "branches"];

function parseThresholds(contents, label) {
  let thresholds;
  try {
    thresholds = JSON.parse(contents);
  } catch (cause) {
    throw new Error(`Invalid ${label} thresholds JSON: ${cause.message}`, {
      cause,
    });
  }
  for (const metric of metrics) {
    const value = thresholds?.[metric];
    if (!Number.isInteger(value) || value < 0 || value > 100) {
      throw new Error(`Invalid ${label} threshold for ${metric}: ${value}`);
    }
  }
  return thresholds;
}

function git(args, baseline) {
  const result = spawnSync("git", args, { encoding: "utf8" });
  if (result.error || result.status !== 0) {
    throw new Error(
      `Cannot read coverage baseline ${baseline}: ${result.error?.message ?? result.stderr.trim()}`,
    );
  }
  return result.stdout;
}

try {
  const baseline = process.argv[2];
  if (!baseline || !/^[0-9a-f]{40,64}$/i.test(baseline)) {
    throw new Error("A full Git baseline commit SHA is required");
  }
  const current = parseThresholds(readFileSync(filename, "utf8"), "current");
  git(["cat-file", "-e", `${baseline}^{commit}`], baseline);
  const entry = git(
    ["ls-tree", "--name-only", baseline, "--", filename],
    baseline,
  );
  if (!entry.trim()) {
    log(
      "No threshold file in the baseline commit; establishing initial coverage thresholds.",
    );
  } else {
    const previous = parseThresholds(
      git(["show", `${baseline}:${filename}`], baseline),
      "baseline",
    );
    for (const metric of metrics) {
      if (current[metric] < previous[metric]) {
        throw new Error(
          `Coverage ${metric} threshold cannot decrease: ${previous[metric]} -> ${current[metric]}`,
        );
      }
    }
    log("Coverage thresholds did not decrease.");
  }
} catch (cause) {
  error(`Coverage ratchet failed: ${cause.message}`);
  process.exitCode = 1;
}
