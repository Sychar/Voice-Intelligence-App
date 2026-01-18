const fs = require("node:fs");
const path = require("node:path");

function main() {
  const distDir = path.join(__dirname, "..", "dist");
  if (!fs.existsSync(distDir)) return;
  try {
    fs.rmSync(distDir, { recursive: true, force: true });
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error("[clean-dist] Failed to remove dist/. Close any running 'The voice' app and try again.");
    // eslint-disable-next-line no-console
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  }
}

main();

