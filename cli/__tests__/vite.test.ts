// The Vite plugin in a dev server that restarts, as an edited config makes it.
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { createServer as bare } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

import { createServer, type ViteDevServer } from "vite";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import dab from "../src/vite";

let root: string;
let mcp: number;
let server: ViteDevServer;

const freePort = () =>
  new Promise<number>((done) => {
    const probe = bare().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => done(port));
    });
  });

const serve = async () => {
  server = await createServer({
    configFile: false,
    root,
    logLevel: "silent",
    plugins: [dab({ sprites: "sprites", mcp })],
    server: { port: await freePort() },
  });
  await server.listen();
};

/** The folder MCP says it draws in, null if nothing answers. */
const drawnIn = async (): Promise<string | null> => {
  try {
    return (await (await fetch(`http://127.0.0.1:${mcp}/status`)).json()).root;
  } catch {
    return null;
  }
};

beforeEach(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), "dab-vite-")));
  await mkdir(path.join(root, "sprites"));
  await writeFile(path.join(root, "index.html"), "");
  mcp = await freePort();
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await server.close();
  await rm(root, { recursive: true, force: true });
});

test("MCP is back on its port when Vite restarts, and gone when it closes", async () => {
  vi.stubEnv("VITEST", "");
  await serve();
  const folder = path.join(root, "sprites");
  await expect.poll(drawnIn).toBe(folder);
  await server.restart();
  await expect.poll(drawnIn).toBe(folder);
  await server.close();
  await expect.poll(drawnIn).toBeNull();
});

test("a test run that loads the config leaves the port alone", async () => {
  await serve();
  await new Promise((r) => setTimeout(r, 100));
  expect(await drawnIn()).toBeNull();
});
