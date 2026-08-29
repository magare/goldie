#!/usr/bin/env bun
import { execSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * Publishes the studio as a static site to GitHub Pages.
 *
 *   bun run deploy:pages
 *
 * The Pages site has no studio API behind it (no design saving, uploads or
 * exports), so the studio is built in static mode: everything renders, the
 * server-only controls disappear. The site is the built app shell plus the
 * app's out/web (manifest, bezel art, fonts, captures) — run the studio or
 * `goldie manifest` once before deploying so out/web reflects the current
 * design.
 *
 * GitHub Pages serves project sites under /<repo>/, so the build gets
 * STUDIO_BASE from the origin remote; a user site (owner.github.io) deploys
 * at the root.
 */

const ROOT = resolve(import.meta.dirname, "..");
const DIST = join(ROOT, "dist-pages");
const WEB = join(ROOT, "out", "web");

const run = (cmd: string, args: string[], env: Record<string, string> = {}) => {
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit", env: { ...process.env, ...env } });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed`);
};

// The site's subpath comes from the origin repo: magare/goldie → /goldie/.
const origin = execSync("git remote get-url origin", { cwd: ROOT, encoding: "utf8" }).trim();
const slug = origin.replace(/\.git$/, "").match(/github\.com[/:]([^/]+\/[^/]+)$/)?.[1];
if (!slug) throw new Error(`Could not read a GitHub repo from origin: ${origin}`);
const [owner, repo] = slug.split("/");
const base = repo.endsWith(".github.io") ? "/" : `/${repo}/`;

// Regenerate the manifest so out/web reflects the current config and design.
run("bun", ["src/cli.ts", "manifest"]);

// Build the studio shell for that base, without server-only controls.
run("bun", ["run", "build:studio"], { STUDIO_BASE: base, VITE_GOLDIE_STATIC: "1" });

// Assemble the site: the app shell plus the generated out/web. Symlinks
// (out/web/raw → out/raw) are copied as real files; Pages serves plain trees.
rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });
cpSync(join(ROOT, "studio", "dist"), DIST, { recursive: true });
for (const entry of ["store.json", "frames", "fonts", "raw"]) {
  const from = join(WEB, entry);
  if (!existsSync(from)) throw new Error(`Missing out/web/${entry}. Run: bun run studio`);
  cpSync(from, join(DIST, entry), { recursive: true, dereference: true });
}
writeFileSync(join(DIST, ".nojekyll"), "");

// Publish to the gh-pages branch.
run("npx", ["--yes", "gh-pages", "-d", "dist-pages"]);
console.log(
  `\nPublished ${slug} → gh-pages. Once Pages serves that branch, the studio is at\n` +
    `  https://${owner}.github.io/${repo === `${owner}.github.io` ? "" : repo}\n` +
    `(first deploy: Settings → Pages, source branch gh-pages, if not enabled already)`,
);
