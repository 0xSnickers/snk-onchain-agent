import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// The historical live script can submit against an older, execution-capable service.
// Keep it outside every default verification entry point even after isolation.
it("excludes the real swap script from default verification entry points", () => {
  const root = resolve(__dirname, "../..");
  for (const file of [
    "package.json",
    "server/package.json",
    "scripts/check-all.sh",
    "scripts/smoke.mjs",
    "server/scripts/smoke.mjs",
  ]) {
    const source = readFileSync(resolve(root, file), "utf8");
    expect(source).not.toContain("market-live-swap-execution");
  }
});
