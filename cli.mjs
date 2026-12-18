import { readFileSync } from "node:fs";
import { monitorBridge } from "./index.mjs";

try {
  const [path, ...extra] = process.argv.slice(2);
  if (!path || extra.length) throw new Error("Usage: node cli.mjs <file.json | ->");
  const input = JSON.parse(readFileSync(path === "-" ? 0 : path, "utf8"));
  const result = monitorBridge(input);
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
