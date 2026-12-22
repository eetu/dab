// The editor on its own port, for a folder without a dev server: the page and
// the files API where the editor looks for them, and a model that can open it.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { toJson } from "dab-core";
import { afterEach, beforeEach, expect, test } from "vitest";

import { listenEditor } from "../src/editorport";
import { close } from "../src/listen";
import { createServer } from "../src/server";
import { Store } from "../src/store";

let top: string;
let store: Store;
let page: string;
const servers: Server[] = [];

const serve = async (port: number) => {
  const got = await listenEditor(store, port, page);
  servers.push(got.server);
  return got;
};

beforeEach(async () => {
  top = await mkdtemp(path.join(tmpdir(), "dab-editorport-"));
  page = path.join(top, "editor");
  await mkdir(page);
  await mkdir(path.join(top, "sprites"));
  await writeFile(path.join(page, "index.html"), "<!doctype html><title>dab</title>");
  const sign = { name: "sign", w: 1, h: 1, palette: { A: "#ff0000" }, frames: [["A"]] };
  await writeFile(path.join(top, "sprites", "sign.json"), toJson(sign));
  store = await Store.open(path.join(top, "sprites"));
});

afterEach(async () => {
  for (const s of servers.splice(0)) close(s);
  await rm(top, { recursive: true, force: true });
});

test("the page is at /__dab/, where / leads, and the folder at /__dab/api", async () => {
  const { url } = await serve(0);
  const home = await fetch(new URL("/", url));
  expect(home.url).toBe(url);
  expect(await home.text()).toContain("<title>dab</title>");
  const files = (await (await fetch(new URL("api/files", url))).json()) as { root: string };
  expect(files.root).toBe(store.root);
});

test("a port that is taken is somebody else's: the editor gets the next one free", async () => {
  const first = await serve(0);
  const port = Number(new URL(first.url).port);
  const second = await serve(port);
  expect(Number(new URL(second.url).port)).toBeGreaterThan(port);
  expect((await fetch(second.url)).status).toBe(200);
});

test("a model opens the editor and is told where it is", async () => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0" });
  const open = async () => "http://localhost:3062/__dab/";
  await Promise.all([createServer(store, open).connect(a), client.connect(b)]);
  const r = await client.callTool({ name: "open_editor", arguments: {} });
  expect(JSON.stringify(r.content)).toContain("http://localhost:3062/__dab/");
  await client.close();
});
