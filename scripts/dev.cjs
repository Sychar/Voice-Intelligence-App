const path = require("node:path");
const os = require("node:os");
const net = require("node:net");
const { spawn } = require("node:child_process");

function nextCliPath() {
  return path.join(__dirname, "..", "node_modules", "next", "dist", "bin", "next");
}

function electronExePath() {
  // electron package exports the path to the Electron executable.
  // eslint-disable-next-line import/no-extraneous-dependencies
  // @ts-ignore
  return require("electron");
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.on("error", () => resolve(false));
    // Next dev binds to all interfaces (incl. IPv6), so check conflicts with :::PORT as well.
    server.listen({ port }, () => server.close(() => resolve(true)));
  });
}

async function pickPort(start, end) {
  for (let port = start; port <= end; port++) {
    // eslint-disable-next-line no-await-in-loop
    if (await isPortFree(port)) return port;
  }
  return null;
}

function waitForTcp(port, timeoutMs) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const socket = net.connect({ port, host: "127.0.0.1" });
      socket.once("connect", () => {
        socket.destroy();
        resolve(true);
      });
      socket.once("error", () => {
        socket.destroy();
        next();
      });
      socket.setTimeout(600, () => {
        socket.destroy();
        next();
      });
    };

    const next = () => {
      if (Date.now() - started > timeoutMs) return reject(new Error(`Timeout waiting for port ${port}`));
      setTimeout(tick, 250);
    };

    tick();
  });
}

async function main() {
  const port = await pickPort(3000, 3010);
  if (!port) {
    // eslint-disable-next-line no-console
    console.error("No free port found in 3000..3010");
    process.exit(1);
  }

  const userData = path.join(process.env.LOCALAPPDATA || os.tmpdir(), "The-voice");
  const nextCli = nextCliPath();
  const electronExe = electronExePath();

  // eslint-disable-next-line no-console
  console.log(`[dev] Starting Next.js on port ${port}...`);

  const nextProc = spawn(process.execPath, [nextCli, "dev", "-p", String(port)], {
    stdio: "inherit",
    env: { ...process.env, PORT: String(port), EVERLAST_USER_DATA: userData }
  });

  let electronProc = null;

  const shutdown = () => {
    if (electronProc && !electronProc.killed) electronProc.kill();
    if (nextProc && !nextProc.killed) nextProc.kill();
  };

  process.on("SIGINT", () => {
    shutdown();
    process.exit(0);
  });
  process.on("SIGTERM", () => {
    shutdown();
    process.exit(0);
  });
  process.on("exit", shutdown);

  try {
    await waitForTcp(port, 120000);
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error(`[dev] Next.js didn't open the port: ${e instanceof Error ? e.message : String(e)}`);
    shutdown();
    process.exit(1);
  }

  // eslint-disable-next-line no-console
  console.log("[dev] Starting Electron...");

  const electronEnv = { ...process.env };
  delete electronEnv.ELECTRON_RUN_AS_NODE;

  electronProc = spawn(electronExe, ["."], {
    stdio: "inherit",
    env: {
      ...electronEnv,
      EVERLAST_USER_DATA: userData,
      ELECTRON_START_URL: `http://localhost:${port}`,
      ELECTRON_ENABLE_LOGGING: "1",
      ELECTRON_DISABLE_SECURITY_WARNINGS: "1"
    }
  });

  electronProc.on("exit", (code) => {
    // eslint-disable-next-line no-console
    console.log(`[dev] Electron exited (${code}). Shutting down Next.js...`);
    shutdown();
    process.exit(code ?? 0);
  });
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error(e);
  process.exit(1);
});

