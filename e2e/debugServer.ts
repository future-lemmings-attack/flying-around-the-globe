// Starts a separate dev server for the tests of the startup diagnostics, because the
// switch is read when the server starts. See docs/startup-performance.md.
import { spawn } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("..", import.meta.url));
export const viteBin = join(root, "node_modules/vite/bin/vite.js");

/** Asks the system for a port that is free now. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });
}

/**
 * Starts Vite with the project's configuration and waits until it is ready.
 * Input: the arguments of Vite without the address, and the VITE_ variables to set.
 * Returns the address, output() with everything written to the terminal, and stop().
 */
export async function startVite(
  args: string[],
  variables: Record<string, string>,
) {
  const port = await freePort();
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NO_COLOR: "1",
    VITE_EARTH_BENCHMARK: "false",
    ...variables,
  };
  // Playwright may set these, and they change the mode or the colours of Vite.
  delete env.NODE_ENV;
  delete env.FORCE_COLOR;
  const child = spawn(
    process.execPath,
    [
      ...[viteBin, ...args, "--host", "127.0.0.1"],
      // Vite allows one server per project, but the one of Playwright is running too.
      "--bypass-lock",
      ...["--port", String(port), "--strictPort"],
    ],
    { cwd: root, env },
  );
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const closed = new Promise<void>((resolve) =>
    child.once("close", () => resolve()),
  );
  const stop = async () => {
    child.kill();
    await closed;
  };
  const deadline = Date.now() + 60_000;
  while (!output.includes(`:${port}`)) {
    if (child.exitCode !== null || Date.now() > deadline) {
      await stop();
      throw new Error(`The server did not start: ${output}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return { url: `http://127.0.0.1:${port}`, output: () => output, stop };
}

export type ViteServer = Awaited<ReturnType<typeof startVite>>;
