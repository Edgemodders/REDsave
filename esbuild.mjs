// Bundles the extension (CommonJS, VS Code's module loader) and the Saves page's script (a browser
// script with src/search.ts in it). `node esbuild.mjs --watch` rebuilds on
// change; `--tests` bundles test/*.test.ts for `node --test "dist-test/*.test.cjs"`; `--production`
// (vsce's prepublish) minifies, with no source maps.
import * as esbuild from "esbuild";
import * as fs from "node:fs";

const watch = process.argv.includes("--watch");
const tests = process.argv.includes("--tests");
const production = process.argv.includes("--production");

const common = { bundle: true, sourcemap: !production, minify: production, logLevel: "info" };

const extension = {
  ...common,
  platform: "node",
  format: "cjs",
  target: "node20",
  entryPoints: ["src/extension.ts"],
  outfile: "dist/extension.js",
  external: ["vscode"],
};

// The MCP server (S5) ships in the .vsix with the SDK bundled in, so it runs from any Node. Its
// version is written in, since the extension copies it to %LOCALAPPDATA%\REDsave\server, away
// from package.json (the Connect pattern, 2026-12-21).
const version = JSON.parse(fs.readFileSync("package.json", "utf8")).version;
const mcp = { ...extension, entryPoints: ["src/mcp.ts"], outfile: "dist/mcp.js", external: [], define: { REDSAVE_VERSION: JSON.stringify(version) } };

const page = {
  ...common,
  platform: "browser",
  format: "iife",
  target: "es2022",
  entryPoints: ["webview/page.ts"],
  outfile: "dist/page.js",
};

const testBuild = {
  ...common,
  platform: "node",
  format: "cjs",
  target: "node20",
  entryPoints: fs.readdirSync("test").filter((f) => f.endsWith(".test.ts")).map((f) => `test/${f}`),
  outdir: "dist-test",
  outExtension: { ".js": ".cjs" },
  logLevel: "warning",
};

if (tests) await esbuild.build(testBuild);
else if (watch) await Promise.all([extension, mcp, page].map(async (o) => (await esbuild.context(o)).watch()));
else {
  const [ext, server] = await Promise.all([esbuild.build({ ...extension, metafile: true }), esbuild.build({ ...mcp, metafile: true }), esbuild.build(page)]);
  writeNotices([ext.metafile, server.metafile]);
}

/**
 * ThirdPartyNotices.txt: the license of every npm package bundled into what the .vsix ships (the
 * MCP server carries the MCP SDK and zod). Rewritten on every build.
 */
function writeNotices(metafiles) {
  const pkgs = new Map();
  for (const m of metafiles) {
    for (const input of Object.keys(m.inputs)) {
      const hit = /^(.*node_modules\/((?:@[^/]+\/)?[^/]+))\//.exec(input.replaceAll("\\", "/"));
      if (hit) pkgs.set(hit[2], hit[1]);
    }
  }
  const parts = ["REDsave includes third-party software. Their notices follow."];
  for (const [name, dir] of [...pkgs].sort(([a], [b]) => a.localeCompare(b))) {
    const meta = JSON.parse(fs.readFileSync(`${dir}/package.json`, "utf8"));
    const file = fs.readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
    const text = file ? fs.readFileSync(`${dir}/${file}`, "utf8").trim() : `License: ${meta.license ?? "see the package"}`;
    parts.push(`${name} ${meta.version}\n\n${text}`);
  }
  fs.writeFileSync("ThirdPartyNotices.txt", parts.join(`\n\n${"-".repeat(78)}\n\n`) + "\n");
}
