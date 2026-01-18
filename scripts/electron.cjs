const { spawn } = require("node:child_process");

function electronExePath() {
  // eslint-disable-next-line import/no-extraneous-dependencies
  // @ts-ignore
  return require("electron");
}

function main() {
  const electronExe = electronExePath();
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;

  const proc = spawn(electronExe, ["."], {
    stdio: "inherit",
    env
  });

  proc.on("exit", (code) => process.exit(code ?? 0));
}

main();

