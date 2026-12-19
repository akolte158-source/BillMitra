import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const port = process.env.PORT ? Number(process.env.PORT) : 8787;

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`Invalid PORT value: ${process.env.PORT}`);
  process.exit(1);
}

const host = process.env.PORT ? "0.0.0.0" : "127.0.0.1";
const wranglerCli = resolve(projectRoot, "node_modules/wrangler/bin/wrangler.js");
const wrangler = spawn(
  process.execPath,
  [wranglerCli, "dev", "--ip", host, "--port", String(port)],
  { cwd: projectRoot, stdio: "inherit" },
);

wrangler.on("error", (error) => {
  console.error("Failed to start Wrangler:", error);
  process.exitCode = 1;
});

wrangler.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
