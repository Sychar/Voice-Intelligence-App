const path = require("node:path");
const net = require("node:net");
const { execFile, spawn } = require("node:child_process");
const fs = require("node:fs");
const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, nativeImage, clipboard, safeStorage } = require("electron");
const OpenAIModule = require("openai");
const OpenAIClient = OpenAIModule.default || OpenAIModule;
const uploads = require("openai/uploads");
const toFile = uploads.toFile || uploads.default?.toFile;

const isDev = !app.isPackaged;

/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {Tray | null} */
let tray = null;

let isQuitting = false;
let isRecording = false;
let currentHotkey = null;
let startUrlCache = null;
/** @type {import('node:child_process').ChildProcess | null} */
let nextServerProc = null;

const baseDataDir = process.env.LOCALAPPDATA || app.getPath("temp");
app.setPath("userData", path.join(baseDataDir, "The-voice"));
app.commandLine.appendSwitch("disk-cache-dir", path.join(app.getPath("temp"), "the-voice-cache"));
app.commandLine.appendSwitch("disable-gpu-shader-disk-cache");

const TRIAL_DAYS = 30;
const LICENSE_FILE = path.join(app.getPath("userData"), "license.json");
const CONFIG_FILE = path.join(app.getPath("userData"), "config.json");

function encryptSecret(plaintext) {
  if (!plaintext) return null;
  if (!safeStorage.isEncryptionAvailable()) return null;
  const enc = safeStorage.encryptString(String(plaintext));
  return enc.toString("base64");
}

function decryptSecret(base64) {
  if (!base64) return null;
  if (!safeStorage.isEncryptionAvailable()) return null;
  try {
    const buf = Buffer.from(String(base64), "base64");
    return safeStorage.decryptString(buf);
  } catch {
    return null;
  }
}

function crc16ccitt(input) {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) : crc << 1;
      crc &= 0xffff;
    }
  }
  return crc & 0xffff;
}

function normalizeLicenseKey(key) {
  return String(key || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

function validateLocalLicenseKey(key) {
  const normalized = normalizeLicenseKey(key);
  const m = /^TV-([0-9A-F]{32})-([0-9A-F]{4})$/.exec(normalized);
  if (!m) return false;
  const payload = m[1];
  const expected = crc16ccitt(payload).toString(16).toUpperCase().padStart(4, "0");
  return expected === m[2];
}

function readJson(filePath, fallback) {
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), "utf8");
}

function initLicenseState() {
  const state = readJson(LICENSE_FILE, {});
  if (!state.installedAt) {
    state.installedAt = Date.now();
    writeJson(LICENSE_FILE, state);
  }
  return state;
}

let licenseState = initLicenseState();

function readConfig() {
  const cfg = readJson(CONFIG_FILE, {});
  return typeof cfg === "object" && cfg ? cfg : {};
}

function writeConfig(nextCfg) {
  writeJson(CONFIG_FILE, nextCfg);
}

function getOpenAIKeyFromConfig() {
  const cfg = readConfig();
  const enc = typeof cfg.openaiApiKeyEnc === "string" ? cfg.openaiApiKeyEnc.trim() : "";
  const dec = enc ? decryptSecret(enc) : null;
  if (dec && dec.trim()) return dec.trim();

  // Legacy plaintext fallback (dev only). If found, migrate to encrypted storage.
  const legacy = typeof cfg.openaiApiKey === "string" ? cfg.openaiApiKey.trim() : "";
  if (legacy) {
    const migrated = encryptSecret(legacy);
    if (migrated) {
      writeConfig({ ...cfg, openaiApiKeyEnc: migrated, openaiApiKey: undefined, updatedAt: Date.now() });
      return legacy;
    }
  }
  return legacy || null;
}

function pickFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      server.close(() => {
        if (addr && typeof addr === "object") resolve(addr.port);
        else reject(new Error("Failed to pick port"));
      });
    });
  });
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

async function startPackagedNextServer() {
  if (!app.isPackaged) return null;
  if (nextServerProc) return null;

  const serverJs = path.join(process.resourcesPath, "standalone", "server.js");
  if (!fs.existsSync(serverJs)) return null;

  const port = await pickFreePort();

  const env = {
    ...process.env,
    NODE_ENV: "production",
    HOSTNAME: "127.0.0.1",
    PORT: String(port),
    EVERLAST_USER_DATA: app.getPath("userData"),
    OPENAI_API_KEY: getOpenAIKeyFromConfig() || "",
    ELECTRON_RUN_AS_NODE: "1"
  };

  nextServerProc = spawn(process.execPath, [serverJs], {
    env,
    stdio: "ignore",
    windowsHide: true
  });

  nextServerProc.on("exit", () => {
    nextServerProc = null;
  });

  await waitForTcp(port, 30000);
  return `http://127.0.0.1:${port}`;
}

async function determineStartUrl() {
  if (process.env.ELECTRON_START_URL) return process.env.ELECTRON_START_URL;
  if (app.isPackaged) {
    const url = await startPackagedNextServer();
    if (url) return url;
  }
  return "http://localhost:3000";
}

function computeLicenseStatus() {
  const now = Date.now();
  const installedAt = typeof licenseState.installedAt === "number" ? licenseState.installedAt : now;
  const trialEndsAt = installedAt + TRIAL_DAYS * 24 * 60 * 60 * 1000;
  const trialActive = now < trialEndsAt;

  const key = typeof licenseState.licenseKey === "string" ? licenseState.licenseKey.trim() : "";
  const configuredKeysRaw = (process.env.THE_VOICE_LICENSE_KEYS || "").trim();
  const configuredKeys = configuredKeysRaw
    ? configuredKeysRaw.split(",").map((k) => k.trim()).filter(Boolean)
    : null;

  const licenseValid = configuredKeys ? configuredKeys.includes(key) : validateLocalLicenseKey(key);
  const licenseSource = configuredKeys ? "configured-keys" : "local-crc16";

  const entitled = trialActive || licenseValid;
  const daysLeftTrial = Math.max(0, Math.ceil((trialEndsAt - now) / (24 * 60 * 60 * 1000)));

  return {
    ok: true,
    entitled,
    trialActive,
    trialEndsAt,
    daysLeftTrial,
    licenseValid,
    licenseSource,
    hasLicenseKey: Boolean(key)
  };
}

function saveLicenseKey(licenseKey) {
  licenseState = { ...licenseState, licenseKey, updatedAt: Date.now() };
  writeJson(LICENSE_FILE, licenseState);
}

function createTrayIcon() {
  const pngBase64 =
    "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAMAAAAoLQ9TAAAAPFBMVEUAAAD///////////////////////////////////////////////////////////////8eKq1fAAAAEHRSTlMAAQIDBAUGBwgJCgsMDQ5n0Z8AAABLSURBVBjTY2AgDGBgYGRkZGBgYGRgZGBgYGTg4ODgYGBgkJCSkZGBlZWVkZGRgYGBgZGRkYGBgYGBgYAAAw2QCl6Gd2hwAAAABJRU5ErkJggg==";
  return nativeImage.createFromDataURL(`data:image/png;base64,${pngBase64}`);
}

function showAndFocus() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function sendToRenderer(action) {
  if (!mainWindow) return;
  mainWindow.webContents.send("everlast:hotkey", { action });
}

function updateTray() {
  if (!tray) return;
  const label = isRecording ? "Recording..." : "Idle";
  tray.setToolTip(`The voice — ${label}`);

  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Show", click: () => showAndFocus() },
      { label: "Hide", click: () => mainWindow?.hide() },
      { type: "separator" },
      {
        label: isRecording ? "Stop recording" : "Start recording",
        click: () => {
          showAndFocus();
          sendToRenderer(isRecording ? "stop-recording" : "start-recording");
        }
      },
      { type: "separator" },
      {
        label: "Quit",
        click: () => {
          isQuitting = true;
          app.quit();
        }
      }
    ])
  );
}

function registerHotkey(accelerator) {
  if (!accelerator) return false;
  try {
    return globalShortcut.register(accelerator, () => {
      showAndFocus();
      sendToRenderer("toggle-recording");
    });
  } catch {
    return false;
  }
}

function createMainWindow(startUrl) {
  mainWindow = new BrowserWindow({
    width: 560,
    height: 720,
    show: false,
    backgroundColor: "#f4f7fb",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, "preload.cjs")
    }
  });

  mainWindow.webContents.session.setPermissionRequestHandler((webContents, permission, callback) => {
    try {
      const url = new URL(webContents.getURL());
      const isLocalhost = url.hostname === "localhost" || url.hostname === "127.0.0.1";
      if (isLocalhost && permission === "media") return callback(true);
    } catch {
      // ignore
    }
    callback(false);
  });

  mainWindow.loadURL(startUrl).catch(() => {});

  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
  });

  mainWindow.on("close", (e) => {
    if (isQuitting) return;
    e.preventDefault();
    mainWindow?.hide();
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  if (isDev) {
    mainWindow.webContents.openDevTools({ mode: "detach" });
  }
}

ipcMain.handle("everlast:focus", () => {
  showAndFocus();
  return true;
});

ipcMain.on("everlast:recording-state", (_evt, payload) => {
  isRecording = Boolean(payload?.isRecording);
  updateTray();
});

ipcMain.handle("everlast:hide", () => {
  mainWindow?.hide();
  return true;
});

ipcMain.handle("everlast:show", () => {
  showAndFocus();
  return true;
});

ipcMain.handle("everlast:auto-paste", async () => {
  if (process.platform !== "win32") {
    return { ok: false, error: "auto-paste is currently implemented for Windows only" };
  }

  try {
    mainWindow?.hide();
    await new Promise((r) => setTimeout(r, 150));

    const ps = [
      "[void][System.Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms')",
      "[System.Windows.Forms.SendKeys]::SendWait('^v')"
    ].join("; ");

    await new Promise((resolve, reject) => {
      execFile(
        "powershell.exe",
        ["-NoProfile", "-Sta", "-ExecutionPolicy", "Bypass", "-Command", ps],
        { windowsHide: true },
        (err) => (err ? reject(err) : resolve())
      );
    });

    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "auto-paste failed" };
  }
});

ipcMain.handle("everlast:clipboard-write", (_evt, payload) => {
  const text = typeof payload?.text === "string" ? payload.text : "";
  clipboard.writeText(text);
  return { ok: true };
});

ipcMain.handle("everlast:clipboard-read", () => {
  return { ok: true, text: clipboard.readText() };
});

ipcMain.handle("everlast:get-hotkey", () => {
  return { ok: true, accelerator: currentHotkey };
});

ipcMain.handle("everlast:set-hotkey", (_evt, payload) => {
  const accelerator = typeof payload?.accelerator === "string" ? payload.accelerator.trim() : "";
  if (!accelerator) return { ok: false, error: "Missing accelerator" };

  const previous = currentHotkey;
  if (previous) globalShortcut.unregister(previous);

  const ok = registerHotkey(accelerator);
  if (!ok) {
    if (previous) registerHotkey(previous);
    currentHotkey = previous;
    return { ok: false, error: "Failed to register hotkey (conflict or invalid)" };
  }

  currentHotkey = accelerator;
  return { ok: true, accelerator };
});

ipcMain.handle("everlast:export-pdf", async (_evt, payload) => {
  if (!app.isReady()) await app.whenReady();

  const html = typeof payload?.html === "string" ? payload.html : "";
  if (!html) return { ok: false, error: "Missing html" };

  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true }
  });

  try {
    const url = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
    await win.loadURL(url);
    const pdf = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: "A4",
      margins: { marginType: "default" }
    });
    return { ok: true, base64: pdf.toString("base64") };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "PDF export failed" };
  } finally {
    win.close();
  }
});

ipcMain.handle("everlast:get-license-status", () => {
  return computeLicenseStatus();
});

ipcMain.handle("everlast:activate-license", (_evt, payload) => {
  const licenseKey = typeof payload?.licenseKey === "string" ? payload.licenseKey.trim() : "";
  if (!licenseKey) return { ok: false, error: "Missing license key" };

  saveLicenseKey(licenseKey);
  const status = computeLicenseStatus();
  if (!status.licenseValid) {
    return {
      ok: false,
      error: status.licenseSource === "configured-keys" ? "Invalid license key" : "License key is not valid",
      status
    };
  }
  return { ok: true, status };
});

ipcMain.handle("everlast:get-config", () => {
  const key = getOpenAIKeyFromConfig();
  return { ok: true, hasOpenAIKey: Boolean(key) };
});

ipcMain.handle("everlast:set-openai-key", (_evt, payload) => {
  const openaiApiKey = typeof payload?.openaiApiKey === "string" ? payload.openaiApiKey.trim() : "";
  if (!openaiApiKey) return { ok: false, error: "Missing OpenAI API key" };
  const cfg = readConfig();
  const enc = encryptSecret(openaiApiKey);
  if (!enc) {
    return { ok: false, error: "Secure storage is not available on this system." };
  }
  writeConfig({ ...cfg, openaiApiKeyEnc: enc, openaiApiKey: undefined, updatedAt: Date.now() });
  return { ok: true };
});

ipcMain.handle("everlast:transcribe", async (_evt, payload) => {
  try {
    const key = getOpenAIKeyFromConfig();
    if (!key) return { ok: false, error: "OpenAI API key missing (Settings -> OpenAI)." };

    const model = typeof payload?.model === "string" && payload.model.trim() ? payload.model.trim() : "whisper-1";
    const mimeType = typeof payload?.mimeType === "string" && payload.mimeType.trim() ? payload.mimeType.trim() : "audio/webm";

    const audio = payload?.audio;
    let buf = null;
    if (audio instanceof ArrayBuffer) buf = Buffer.from(new Uint8Array(audio));
    else if (ArrayBuffer.isView(audio)) buf = Buffer.from(audio.buffer, audio.byteOffset, audio.byteLength);
    if (!buf || buf.length === 0) return { ok: false, error: "Missing audio data" };

    if (!toFile) return { ok: false, error: "OpenAI upload helper unavailable" };
    const openai = new OpenAIClient({ apiKey: key });
    const file = await toFile(buf, "recording.webm", { type: mimeType });
    const res = await openai.audio.transcriptions.create({ file, model });
    const text = (res?.text || "").toString();
    return { ok: true, text };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Transcription failed" };
  }
});

ipcMain.handle("everlast:enrich", async (_evt, payload) => {
  try {
    const key = getOpenAIKeyFromConfig();
    if (!key) return { ok: false, error: "OpenAI API key missing (Settings -> OpenAI)." };

    const transcript = typeof payload?.transcript === "string" ? payload.transcript : "";
    if (!transcript.trim()) return { ok: false, error: "Missing transcript" };

    const mode = typeof payload?.mode === "string" ? payload.mode : "note";
    const outputLanguage = typeof payload?.outputLanguage === "string" ? payload.outputLanguage : "auto";
    const template = typeof payload?.template === "string" ? payload.template : "";
    const model = typeof payload?.model === "string" && payload.model.trim() ? payload.model.trim() : "gpt-4o-mini";

    const openai = new OpenAIClient({ apiKey: key });

    const system = [
      "You transform raw transcripts into directly usable output.",
      "Return JSON with keys: markdown (string), structured (object, optional).",
      "Keep markdown concise and well formatted.",
      outputLanguage && outputLanguage !== "auto" ? `Write the output in: ${outputLanguage}.` : ""
    ]
      .filter(Boolean)
      .join("\n");

    const modeHint =
      mode === "tasks"
        ? "Create a task list with actionable items."
        : mode === "email"
          ? "Create an email draft."
          : mode === "meeting"
            ? "Create meeting notes with summary and action items."
            : "Create a structured note.";

    const user = [
      modeHint,
      template ? `Template:\n${template}` : "",
      `Transcript:\n${transcript}`
    ]
      .filter(Boolean)
      .join("\n\n");

    const resp = await openai.chat.completions.create({
      model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user }
      ]
    });

    const content = resp.choices?.[0]?.message?.content || "{}";
    const parsed = JSON.parse(content);
    const markdown = typeof parsed.markdown === "string" ? parsed.markdown : "";
    const structured = parsed.structured && typeof parsed.structured === "object" ? parsed.structured : undefined;
    return { ok: true, markdown, structured };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Enrichment failed" };
  }
});

app.whenReady().then(async () => {
  startUrlCache = await determineStartUrl();
  createMainWindow(startUrlCache);

  tray = new Tray(createTrayIcon());
  tray.on("click", () => showAndFocus());
  updateTray();

  const preferred = process.env.EVERLAST_HOTKEY || "CommandOrControl+Space";
  const fallback = "CommandOrControl+Shift+Space";
  const registeredPreferred = registerHotkey(preferred);
  const registered = registeredPreferred || registerHotkey(fallback);
  currentHotkey = registeredPreferred ? preferred : registered ? fallback : null;

  if (!registered) {
    // eslint-disable-next-line no-console
    console.warn("Failed to register global hotkey.");
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow(startUrlCache || "http://localhost:3000");
    showAndFocus();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  if (nextServerProc && !nextServerProc.killed) nextServerProc.kill();
});
