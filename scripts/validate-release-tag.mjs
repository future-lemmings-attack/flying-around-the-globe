import console from "node:console";
import { readFileSync } from "node:fs";
import process from "node:process";

const tag = process.argv[2];
const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const releaseTag = /^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;

if (!tag || !releaseTag.test(tag)) {
  console.error(`Invalid release tag "${tag}": expected vX.Y.Z.`);
  process.exitCode = 1;
} else if (tag !== `v${version}`) {
  console.error(
    `Release tag "${tag}" does not match package version "${version}".`,
  );
  process.exitCode = 1;
}
