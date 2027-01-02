import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { fromJson, type SpriteFile, toJson } from "dab-core";
import { afterEach, beforeEach } from "vitest";

import { createServer } from "../src/server";
import { Store } from "../src/store";

// A client of the server, over a folder of its own for each test of the file that imports this.

export let root: string;
export let client: Client;
export let store: Store;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "dab-mcp-"));
  const [a, b] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "test", version: "0" });
  store = await Store.open(root);
  await Promise.all([createServer(store).connect(a), client.connect(b)]);
});

afterEach(async () => {
  await client.close();
  await rm(root, { recursive: true, force: true });
});

type Content = { type: string; text?: string; data?: string };

export async function call(name: string, args: Record<string, unknown> = {}) {
  const r = await client.callTool({ name, arguments: args });
  const content = r.content as Content[];
  const text = content.flatMap((c) => (c.type === "text" ? [c.text!] : [])).join("\n");
  return { text, error: !!r.isError, content };
}

/** The version a result ends on: a read's, or a write's new one. */
export const versionIn = (text: string) => [...text.matchAll(/\b([0-9a-f]{12})\b/g)].at(-1)![1];

export const put = (name: string, s: SpriteFile) =>
  writeFile(path.join(root, `${name}.json`), toJson(s));
export const disk = async (name: string) => {
  const read = fromJson(await readFile(path.join(root, `${name}.json`), "utf8"));
  if ("errors" in read) throw new Error(read.errors.join("; "));
  return read.sprite;
};

export const PAL = { A: "#ff0000", B: "#0000ff" };

/** A write to `name` as it is now. */
export const edit = async (tool: string, name: string, args: Record<string, unknown>) => {
  const { version } = await store.load(name);
  return call(tool, { file: name, version, ...args });
};
