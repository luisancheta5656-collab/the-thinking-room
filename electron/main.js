// Windows desktop shell for The Thinking Room.
//
// Starts two private background processes on random loopback ports, then
// shows the game in an app window:
//   1. the OpenSpiel engine (engine/server.py on the bundled Python), and
//   2. the Next.js server (the standalone build, run by Electron's own Node).
// In development (`npm run desktop`) it runs `next dev` and the engine from
// engine/.venv instead.

const { app, BrowserWindow, ipcMain, screen, shell } = require("electron");
const { spawn, execFile } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

// On laptops with two GPUs, Chromium otherwise renders the 3D boards on the
// integrated one; WebGL's powerPreference alone does not change that on Windows.
// Harmless on machines with a single GPU. Must be set before the app is ready.
app.commandLine.appendSwitch("force_high_performance_gpu");

const isDev = !app.isPackaged;
const projectRoot = path.join(__dirname, "..");
const resources = isDev ? projectRoot : process.resourcesPath;
const children = [];
let mainWindow = null;
let startupProgress = 0;
let startupProgressTimer = null;

const defaultWindowBounds = { width: 1440, height: 920 };
const windowStatePath = () => path.join(app.getPath("userData"), "window-state.json");

function publishStartupProgress(percentage, message) {
  startupProgress = Math.max(startupProgress, Math.min(99, Math.round(percentage)));
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send("startup:progress", { percentage: startupProgress, message });
}

function animateStartupProgress(target, durationMs, message) {
  if (startupProgressTimer) clearInterval(startupProgressTimer);
  const start = startupProgress;
  const startTime = Date.now();
  startupProgressTimer = setInterval(() => {
    const fraction = Math.min(1, (Date.now() - startTime) / durationMs);
    publishStartupProgress(start + (target - start) * fraction, message);
    if (fraction === 1) {
      clearInterval(startupProgressTimer);
      startupProgressTimer = null;
    }
  }, 100);
}

function completeStartupProgress(percentage, message) {
  if (startupProgressTimer) {
    clearInterval(startupProgressTimer);
    startupProgressTimer = null;
  }
  publishStartupProgress(percentage, message);
}

function loadWindowState() {
  const defaults = { bounds: defaultWindowBounds, isMaximized: false, isFullScreen: false };
  const settingsPath = windowStatePath();
  if (!fs.existsSync(settingsPath)) return defaults;

  try {
    const saved = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
    const bounds = { x: saved.x, y: saved.y, width: saved.width, height: saved.height };
    if (
      !Number.isFinite(bounds.x) ||
      !Number.isFinite(bounds.y) ||
      !Number.isFinite(bounds.width) ||
      !Number.isFinite(bounds.height) ||
      bounds.width < 1024 ||
      bounds.height < 700
    ) {
      throw new Error("Window settings contain invalid window bounds.");
    }

    const isVisible = screen.getAllDisplays().some(({ bounds: display }) =>
      bounds.x < display.x + display.width &&
      bounds.x + bounds.width > display.x &&
      bounds.y < display.y + display.height &&
      bounds.y + bounds.height > display.y
    );
    if (!isVisible) {
      console.warn("Saved window position is outside the available displays; using the default position.");
    }

    return {
      bounds: isVisible ? bounds : defaultWindowBounds,
      isMaximized: saved.isMaximized === true,
      isFullScreen: saved.isFullScreen === true,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error(`Could not load window settings from ${settingsPath}: ${detail}`);
    return defaults;
  }
}

function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  const bounds = mainWindow.getNormalBounds();
  const settings = {
    ...bounds,
    isMaximized: mainWindow.isMaximized(),
    isFullScreen: mainWindow.isFullScreen(),
  };
  const settingsPath = windowStatePath();

  try {
    fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2), "utf8");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error(`Could not save window settings to ${settingsPath}: ${detail}`);
  }
}

function assertMainWindowSender(event) {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
    throw new Error("Window display controls are only available to the app window.");
  }
  return mainWindow;
}

ipcMain.handle("window:get-fullscreen", (event) => assertMainWindowSender(event).isFullScreen());
ipcMain.handle("window:set-fullscreen", (event, isFullScreen) => {
  if (typeof isFullScreen !== "boolean") throw new TypeError("The full-screen setting must be a boolean.");
  const window = assertMainWindowSender(event);
  window.setFullScreen(isFullScreen);
  return window.isFullScreen();
});
ipcMain.handle("app:exit", (event) => {
  assertMainWindowSender(event);
  app.quit();
  return true;
});

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function track(child, name) {
  children.push(child);
  child.stderr?.on("data", (chunk) => process.stderr.write(`[${name}] ${chunk}`));
  child.on("exit", (code) => {
    if (code && !app.isQuitting) console.error(`[${name}] exited with code ${code}`);
  });
  return child;
}

function pythonCommand() {
  if (!isDev) return { command: path.join(resources, "python", "python.exe"), args: [] };
  if (process.env.OPENSPIEL_PYTHON) return { command: process.env.OPENSPIEL_PYTHON, args: [] };
  const venv = path.join(projectRoot, "engine", ".venv", "Scripts", "python.exe");
  if (fs.existsSync(venv)) return { command: venv, args: [] };
  return { command: "py", args: ["-3.11"] };
}

function startEngine() {
  const { command, args } = pythonCommand();
  const script = path.join(resources, "engine", "server.py");
  const engine = track(spawn(command, [...args, "-I", script, "--port", "0"], { windowsHide: true }), "engine");
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("The OpenSpiel engine did not start within 60 seconds.")), 60_000);
    let buffer = "";
    engine.stdout.on("data", (chunk) => {
      buffer += chunk;
      const match = buffer.match(/THINKING_ROOM_ENGINE_READY (\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve(Number(match[1]));
      }
    });
    engine.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    engine.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`The OpenSpiel engine exited with code ${code}.`));
    });
  });
}

function startWebServer(port, enginePort) {
  const env = {
    ...process.env,
    PORT: String(port),
    HOSTNAME: "127.0.0.1",
    NEXT_TELEMETRY_DISABLED: "1",
    ...(enginePort ? { OPENSPIEL_URL: `http://127.0.0.1:${enginePort}` } : {}),
  };
  if (isDev) {
    const nextBin = path.join(projectRoot, "node_modules", "next", "dist", "bin", "next");
    return track(spawn(process.execPath, [nextBin, "dev", "-p", String(port), "-H", "127.0.0.1"], {
      cwd: projectRoot,
      env: { ...env, ELECTRON_RUN_AS_NODE: "1" },
      windowsHide: true,
    }), "next");
  }
  const serverDir = path.join(resources, "app-server");
  return track(spawn(process.execPath, [path.join(serverDir, "server.js")], {
    cwd: serverDir,
    env: { ...env, ELECTRON_RUN_AS_NODE: "1", NODE_ENV: "production" },
    windowsHide: true,
  }), "next");
}

function waitForHttp(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      http.get(url, (response) => {
        response.resume();
        resolve();
      }).on("error", () => {
        if (Date.now() > deadline) reject(new Error(`The game server did not respond at ${url}.`));
        else setTimeout(attempt, 300);
      });
    };
    attempt();
  });
}

const pixelBoardMarkup = Array.from({ length: 16 }, () => '<span class="pixel"></span>').join("");
const loadingPage = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>The Thinking Room</title><style>
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-items: center; overflow: hidden;
    background: radial-gradient(ellipse at 50% 42%, #34315f 0%, #19182f 48%, #111125 100%);
    color: #f5f0cf; font: 12px Consolas, "Courier New", monospace; letter-spacing: .12em;
  }
  body::before {
    position: fixed; inset: 0; content: ""; pointer-events: none; opacity: .24;
    background-image: linear-gradient(#aaa0d20d 1px, transparent 1px), linear-gradient(90deg, #aaa0d20d 1px, transparent 1px);
    background-size: 24px 24px;
  }
  body::after {
    position: fixed; top: -40%; left: -35%; width: 32%; height: 180%; content: ""; pointer-events: none;
    background: linear-gradient(90deg, transparent, #d7ff7012, #d7ff7035, #d7ff7012, transparent);
    transform: rotate(24deg); animation: light-sweep 5s ease-in-out infinite;
  }
  .boot {
    position: relative; width: min(520px, calc(100vw - 40px)); padding: 22px 28px 20px;
    border: 2px solid #595482; background: #1b1a34ef; box-shadow: 8px 8px 0 #0b0a19, inset 0 0 0 2px #34315f;
    animation: boot-in 480ms steps(6, end) both;
  }
  .boot::before, .boot::after { position: absolute; width: 10px; height: 10px; content: ""; background: #d7ff70; }
  .boot::before { top: -5px; left: 18px; }
  .boot::after { right: 18px; bottom: -5px; }
  .boot-head { display: flex; align-items: center; gap: 9px; padding-bottom: 12px; border-bottom: 1px solid #454265; color: #c4bfdc; font-size: 9px; }
  .led { width: 7px; height: 7px; background: #d7ff70; box-shadow: 0 0 9px #d7ff7088; animation: blink 900ms steps(2, end) infinite; }
  .version { margin-left: auto; color: #d7ff70; }
  .identity { display: flex; flex-direction: column; align-items: center; gap: 13px; margin: 25px 0 22px; text-align: center; }
  .logo {
    width: 72px; height: 72px; display: grid; place-items: center; border: 3px solid #d7ff70;
    box-shadow: 5px 5px 0 #0b0a19, inset 0 0 0 3px #34315f; color: #d7ff70;
    animation: logo-float 1.8s steps(2, end) infinite;
  }
  .logo svg { width: 38px; height: 38px; }
  .eyebrow { margin: 0 0 6px; color: #72e8d2; font-size: 8px; }
  h1 { margin: 0; color: #f5f0cf; font-size: clamp(17px, 4vw, 23px); line-height: 1.25; letter-spacing: .09em; text-shadow: 3px 3px 0 #0b0a19; }
  .period { color: #d7ff70; }
  .pixel-board { width: 100px; height: 100px; margin: 0 auto 20px; padding: 7px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; border: 2px solid #595482; background: #111125; transform: perspective(220px) rotateX(10deg); }
  .pixel { background: #292747; }
  .pixel:nth-child(3n) { background: #454265; }
  .pixel:nth-child(5), .pixel:nth-child(10) { background: #d7ff70; box-shadow: 0 0 9px #d7ff7088; animation: blink 800ms steps(2, end) infinite; }
  .message { margin: 0 0 12px; color: #f5f0cf; font-size: 10px; text-align: center; }
  .progress-meta { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 7px; color: #aaa5c5; font-size: 8px; }
  .progress-meta span:last-child { color: #d7ff70; }
  .progress { height: 14px; padding: 2px; overflow: hidden; border: 1px solid #595482; background: #111125; }
  .progress-fill { width: 0; height: 100%; display: block; background: #d7ff70; box-shadow: 0 0 8px #d7ff7077; transition: width 180ms linear; }
  .boot-foot { display: flex; justify-content: space-between; gap: 12px; margin-top: 10px; color: #938caf; font-size: 8px; }
  .boot-foot span:last-child { color: #72e8d2; }
  @keyframes boot-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes logo-float { 50% { transform: translateY(-3px); } }
  @keyframes blink { 50% { opacity: .35; } }
  @keyframes light-sweep { 0%, 15% { transform: translateX(-20vw) rotate(24deg); opacity: 0; } 45%, 70% { opacity: 1; } 100% { transform: translateX(170vw) rotate(24deg); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; } }
  @media (max-width: 480px) { .boot { padding: 18px 17px; } .identity { gap: 13px; } .logo { width: 52px; height: 52px; } }
</style></head><body>
  <main class="boot" role="status" aria-live="polite" aria-label="Starting The Thinking Room">
    <div class="boot-head"><span class="led"></span> CONSOLE STARTUP <span class="version">TR-08</span></div>
    <div class="identity">
      <div class="logo" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="m13 19 6-6" />
          <path d="M14.5 17.5 3.586 6.586A2 2 0 0 1 3 5.172V3h2.172a2 2 0 0 1 1.414.586L17.5 14.5" />
          <path d="m14.828 6.172 2.586-2.586A2 2 0 0 1 18.828 3H21v2.172a2 2 0 0 1-.586 1.414l-2.586 2.586" />
          <path d="m16 16 4 4" />
          <path d="m19 21 2-2" />
          <path d="m5 14 4 4" />
          <path d="m5 21-2-2" />
          <path d="M7.5 16.5 4 20" />
        </svg>
      </div>
      <div><p class="eyebrow">WELCOME, PLAYER</p><h1>THE THINKING<br>ROOM<span class="period">.</span></h1></div>
    </div>
    <div class="pixel-board" aria-hidden="true">${pixelBoardMarkup}</div>
    <p class="message" id="startup-message">STARTING THE THINKING ROOM...</p>
    <div class="progress-meta"><span id="progress-complete">0% COMPLETE</span><span id="progress-remaining">100% LEFT</span></div>
    <div class="progress" role="progressbar" aria-label="Starting the game" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-valuetext="0% complete, 100% left">
      <span class="progress-fill"></span>
    </div>
    <div class="boot-foot"><span>INITIALIZING GAME SYSTEM</span><span>PLEASE WAIT</span></div>
  </main>
  <script>
    window.thinkingRoomDesktop?.onStartupProgress(({ percentage, message }) => {
      const progress = Math.max(0, Math.min(100, Math.round(percentage)));
      const bar = document.querySelector(".progress");
      document.querySelector(".progress-fill").style.width = progress + "%";
      bar.setAttribute("aria-valuenow", String(progress));
      bar.setAttribute("aria-valuetext", progress + "% complete, " + (100 - progress) + "% left");
      document.getElementById("progress-complete").textContent = progress + "% COMPLETE";
      document.getElementById("progress-remaining").textContent = (100 - progress) + "% LEFT";
      if (message) document.getElementById("startup-message").textContent = message;
    });
  </script>
</body></html>`)}`;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function startupFailurePage(message) {
  return `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Startup error · The Thinking Room</title><style>
  * { box-sizing: border-box; }
  body { min-height: 100vh; margin: 0; padding: 24px; display: grid; place-items: center; background: radial-gradient(ellipse at 50% 42%, #34315f, #19182f 48%, #111125); color: #f5f0cf; font: 12px Consolas, "Courier New", monospace; }
  main { width: min(520px, 100%); padding: 28px; border: 3px solid #746b9f; border-top: 5px solid #ff6b92; background: #211f3d; box-shadow: 8px 8px 0 #080817; }
  small { color: #72e8d2; letter-spacing: 1px; }
  h1 { margin: 10px 0; font-size: 20px; }
  p { color: #c4bfdc; line-height: 1.6; overflow-wrap: anywhere; }
  button { min-height: 38px; padding: 0 14px; border: 2px solid #ff6b92; background: #ff6b92; color: #19182f; box-shadow: 3px 3px 0 #0b0a19; font: 700 10px Consolas, monospace; cursor: pointer; }
</style></head><body>
  <main role="alert">
    <small>THE THINKING ROOM · STARTUP ERROR</small>
    <h1>The app could not start</h1>
    <p>${escapeHtml(message)}</p>
    <button type="button" onclick="window.thinkingRoomDesktop.exitApp()">Exit app</button>
  </main>
</body></html>`)}`;
}

async function createWindow() {
  const savedWindowState = loadWindowState();
  mainWindow = new BrowserWindow({
    ...savedWindowState.bounds,
    minWidth: 1024,
    minHeight: 700,
    title: "The Thinking Room",
    backgroundColor: "#111125",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
    },
  });
  mainWindow.on("close", saveWindowState);
  mainWindow.on("enter-full-screen", () => mainWindow?.webContents.send("window:fullscreen-changed", true));
  mainWindow.on("leave-full-screen", () => mainWindow?.webContents.send("window:fullscreen-changed", false));
  if (savedWindowState.isFullScreen) mainWindow.setFullScreen(true);
  else if (savedWindowState.isMaximized) mainWindow.maximize();
  mainWindow.setAlwaysOnTop(true);
  mainWindow.focus();
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });
  await mainWindow.loadURL(loadingPage);
  publishStartupProgress(3, "STARTING GAME ENGINE");
  animateStartupProgress(28, 12_000, "STARTING GAME ENGINE");

  let enginePort = null;
  try {
    enginePort = await startEngine();
    completeStartupProgress(36, "GAME ENGINE READY");
  } catch (error) {
    completeStartupProgress(36, "STARTING LOCAL GAME MODE");
    console.warn(
      "The OpenSpiel engine could not start; the built-in local AI will be used.",
      error instanceof Error ? error.message : error
    );
  }

  const port = await freePort();
  publishStartupProgress(40, "PREPARING GAME SERVER");
  startWebServer(port, enginePort);
  animateStartupProgress(72, 10_000, "STARTING GAME SERVER");
  const url = `http://127.0.0.1:${port}`;
  await waitForHttp(url, isDev ? 180_000 : 60_000);
  completeStartupProgress(92, "GAME SERVER READY");
  mainWindow.webContents.on("will-navigate", (event, target) => {
    if (!target.startsWith(url)) {
      event.preventDefault();
      void shell.openExternal(target);
    }
  });
  publishStartupProgress(99, "OPENING GAME ROOM");
  await mainWindow.loadURL(url);
  mainWindow.setAlwaysOnTop(false);
  mainWindow.focus();
}

function stopChildren() {
  for (const child of children) {
    if (child.exitCode === null && child.pid) {
      // Kill the whole tree: `next dev` starts worker processes of its own.
      execFile("taskkill", ["/pid", String(child.pid), "/t", "/f"], () => {});
    }
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.whenReady().then(() => createWindow().catch((error) => {
    const detail = error instanceof Error ? error.message : String(error);
    console.error("The Thinking Room could not start.", error);
    if (!mainWindow || mainWindow.isDestroyed()) {
      app.quit();
      return;
    }
    void mainWindow.loadURL(startupFailurePage(detail)).then(() => {
      mainWindow?.setAlwaysOnTop(false);
      mainWindow?.focus();
    }).catch((pageError) => {
      console.error("Could not display the startup error screen.", pageError);
      app.quit();
    });
  }));
  app.on("before-quit", () => {
    app.isQuitting = true;
    if (startupProgressTimer) {
      clearInterval(startupProgressTimer);
      startupProgressTimer = null;
    }
    stopChildren();
  });
  app.on("window-all-closed", () => app.quit());
}
