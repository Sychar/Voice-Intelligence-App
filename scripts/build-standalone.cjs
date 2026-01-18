const path = require("node:path");
const fs = require("node:fs");
const { spawnSync } = require("node:child_process");

function nextCliPath() {
  return path.join(__dirname, "..", "node_modules", "next", "dist", "bin", "next");
}

function run(cmd, args) {
  const res = spawnSync(cmd, args, { stdio: "inherit" });
  if (res.status !== 0) process.exit(res.status ?? 1);
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
}

function main() {
  run(process.execPath, [nextCliPath(), "build"]);

  const root = path.join(__dirname, "..");
  const standalone = path.join(root, ".next", "standalone");

  const staticSrc = path.join(root, ".next", "static");
  const staticDest = path.join(standalone, ".next", "static");
  copyDir(staticSrc, staticDest);

  const publicSrc = path.join(root, "public");
  const publicDest = path.join(standalone, "public");
  copyDir(publicSrc, publicDest);
}

main();
