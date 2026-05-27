import { spawn } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp } from "node:fs/promises";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const OUTPUT = resolve(ROOT, process.env.PDF_OUTPUT || "reports/pdf-summary-draft.pdf");
const PDF_WIDTH_IN = Number(process.env.PDF_WIDTH_IN || 13.6);
const PDF_HEIGHT_IN = Number(process.env.PDF_HEIGHT_IN || 120);
const PX_PER_IN = 96;

const chromeCandidates = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "google-chrome",
  "chromium",
].filter(Boolean);

const chromePath = chromeCandidates.find((candidate) => {
  if (candidate.includes("/")) return existsSync(candidate);
  return true;
});

if (!chromePath) {
  console.error("Chrome/Chromium не найден. Укажите путь через CHROME_PATH.");
  process.exit(1);
}

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".jsx": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml; charset=utf-8",
};

const findFreePort = async () => {
  const probe = createServer();
  await new Promise((resolveListen) => probe.listen(0, "127.0.0.1", resolveListen));
  const { port } = probe.address();
  await new Promise((resolveClose) => probe.close(resolveClose));
  return port;
};

const waitForJson = async (url, attempts = 60) => {
  let lastError;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return response.json();
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 150));
  }
  throw lastError || new Error(`Не дождался ${url}`);
};

class CdpClient {
  constructor(wsUrl) {
    this.nextId = 1;
    this.pending = new Map();
    this.events = new Map();
    this.ws = new WebSocket(wsUrl);
    this.ws.addEventListener("message", (event) => this.handleMessage(event));
  }

  async open() {
    await new Promise((resolveOpen, rejectOpen) => {
      this.ws.addEventListener("open", resolveOpen, { once: true });
      this.ws.addEventListener("error", rejectOpen, { once: true });
    });
  }

  handleMessage(event) {
    const message = JSON.parse(event.data);
    if (message.id && this.pending.has(message.id)) {
      const { resolveCommand, rejectCommand } = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) rejectCommand(new Error(message.error.message));
      else resolveCommand(message.result);
      return;
    }

    if (message.method && this.events.has(message.method)) {
      const listeners = this.events.get(message.method);
      this.events.delete(message.method);
      for (const listener of listeners) listener(message.params);
    }
  }

  send(method, params = {}) {
    const id = this.nextId;
    this.nextId += 1;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolveCommand, rejectCommand) => {
      this.pending.set(id, { resolveCommand, rejectCommand });
    });
  }

  once(method) {
    return new Promise((resolveEvent) => {
      const listeners = this.events.get(method) || [];
      listeners.push(resolveEvent);
      this.events.set(method, listeners);
    });
  }

  close() {
    this.ws.close();
  }
}

const server = createServer((request, response) => {
  const url = new URL(request.url || "/", "http://127.0.0.1");
  const requestedPath = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const filePath = normalize(join(ROOT, requestedPath));

  if (!filePath.startsWith(ROOT)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  try {
    if (!existsSync(filePath) || !statSync(filePath).isFile()) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }

    response.writeHead(200, {
      "Content-Type": contentTypes[extname(filePath)] || "application/octet-stream",
    });
    createReadStream(filePath).pipe(response);
  } catch (error) {
    response.writeHead(500);
    response.end(error.message);
  }
});

mkdirSync(dirname(OUTPUT), { recursive: true });

let chrome = null;
let cdp = null;

try {
  await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  const { port } = server.address();
  const reportUrl = `http://127.0.0.1:${port}/?page=pdf-summary`;
  const debugPort = await findFreePort();
  const userDataDir = await mkdtemp(join(tmpdir(), "dashboard-pdf-"));

  chrome = spawn(chromePath, [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-sync",
    "--run-all-compositor-stages-before-draw",
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    "about:blank",
  ], {
    cwd: ROOT,
    stdio: "ignore",
  });

  const tabs = await waitForJson(`http://127.0.0.1:${debugPort}/json/list`);
  const tab = tabs.find((item) => item.type === "page");
  if (!tab?.webSocketDebuggerUrl) {
    throw new Error("Chrome DevTools не вернул вкладку для печати.");
  }

  cdp = new CdpClient(tab.webSocketDebuggerUrl);
  await cdp.open();
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setEmulatedMedia", { media: "print" });

  const loaded = cdp.once("Page.loadEventFired");
  await cdp.send("Page.navigate", { url: reportUrl });
  await loaded;

  await cdp.send("Runtime.evaluate", {
    awaitPromise: true,
    expression: `
      (async () => {
        const started = Date.now();
        while (!document.querySelector(".pdf-summary")) {
          if (Date.now() - started > 10000) {
            throw new Error("PDF summary page did not render in time");
          }
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        await document.fonts.ready;
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      })()
    `,
  });

  const metrics = await cdp.send("Runtime.evaluate", {
    returnByValue: true,
    expression: `
      (() => {
        const style = document.createElement("style");
        style.textContent = [
          "@media print {",
          "  html, body { width: ${PDF_WIDTH_IN * PX_PER_IN}px !important; margin: 0 !important; background: #fff !important; }",
          "  .pdf-page-break { display: none !important; break-before: auto !important; page-break-before: auto !important; }",
          "  * { break-before: auto !important; break-after: auto !important; page-break-before: auto !important; page-break-after: auto !important; }",
          "  .pdf-section, .pdf-chart, .pdf-sankey-card { break-inside: auto !important; page-break-inside: auto !important; }",
          "}",
        ].join("\\n");
        document.head.appendChild(style);
        document.querySelectorAll(".pdf-page-break").forEach((node) => node.remove());
        const summary = document.querySelector(".pdf-summary");
        const rect = summary.getBoundingClientRect();
        const width = Math.max(document.documentElement.scrollWidth, Math.ceil(rect.right));
        const height = Math.max(
          document.documentElement.scrollHeight,
          document.body.scrollHeight,
          Math.ceil(rect.bottom)
        );
        return { width, height };
      })()
    `,
  });

  const metricsValue = metrics.result?.value;
  if (!metricsValue) {
    throw new Error(metrics.exceptionDetails?.text || "Не удалось измерить размер PDF-страницы.");
  }

  const pageWidthIn = Math.max(PDF_WIDTH_IN, metricsValue.width / PX_PER_IN);
  const pageHeightIn = Math.max(PDF_HEIGHT_IN, (metricsValue.height / PX_PER_IN) + 0.25);
  console.log(`Размер PDF-страницы: ${pageWidthIn.toFixed(2)}in x ${pageHeightIn.toFixed(2)}in`);

  const pdf = await cdp.send("Page.printToPDF", {
    printBackground: true,
    preferCSSPageSize: false,
    paperWidth: pageWidthIn,
    paperHeight: pageHeightIn,
    marginTop: 0,
    marginBottom: 0,
    marginLeft: 0,
    marginRight: 0,
    scale: 1,
  });

  await import("node:fs").then(({ writeFileSync }) => {
    writeFileSync(OUTPUT, Buffer.from(pdf.data, "base64"));
  });

  cdp.close();
  cdp = null;
  chrome.kill();

  const code = await new Promise((resolveCode) => {
    chrome.on("close", resolveCode);
    setTimeout(() => resolveCode(0), 500);
  });

  if (code !== 0 && code !== null) {
    throw new Error(`Chrome завершился с кодом ${code}`);
  }

  console.log(`PDF сохранен одной страницей: ${OUTPUT}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (cdp) cdp.close();
  if (chrome && !chrome.killed) chrome.kill();
  server.close();
}
