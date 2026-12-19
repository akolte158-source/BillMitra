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

function runWrangler(args) {
  return new Promise((resolveExit, reject) => {
    const processHandle = spawn(process.execPath, [wranglerCli, ...args], {
      cwd: projectRoot,
      stdio: "inherit",
    });

    processHandle.once("error", reject);
    processHandle.once("exit", (code) => resolveExit(code ?? 1));
  });
}

try {
  const migrationExitCode = await runWrangler([
    "d1",
    "migrations",
    "apply",
    "kolte-business-hub",
    "--local",
  ]);
  if (migrationExitCode !== 0) {
    process.exitCode = migrationExitCode;
  } else {
    process.exitCode = await runWrangler([
      "dev",
      "--ip",
      host,
      "--port",
      String(port),
    ]);
  }
} catch (error) {
  console.error("Failed to run Wrangler:", error);
  process.exitCode = 1;
}
