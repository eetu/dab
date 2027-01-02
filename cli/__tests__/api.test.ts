import { mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { createServer, request, type Server } from "node:http";
import * as http2 from "node:http2";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

import { type SpriteFile, toJson } from "dab-core";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { filesApi } from "../src/api";
import { Store, versionOf } from "../src/store";

let root: string;
let server: Server;
let base: string;

const sign = (row: string): SpriteFile => ({
  name: "sign",
  w: 2,
  h: 1,
  palette: { A: "#ff0000", B: "#0000ff" },
  frames: [[row]],
});

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "dab-api-"));
  await writeFile(path.join(root, "sign.json"), toJson(sign("AB")));
  await writeFile(path.join(root, "broken.json"), "{}");
  await mkdir(path.join(root, "deeper"));
  await writeFile(path.join(root, "deeper", "x.json"), toJson({ ...sign("AA"), name: "x" }));
  server = createServer(filesApi(await Store.open(root)));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  // A change feed holds its connection open; close it with the server.
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
  await rm(root, { recursive: true, force: true });
});

const put = (file: string, sprite: SpriteFile, headers: Record<string, string>) =>
  fetch(`${base}/files/${file}`, { method: "PUT", body: toJson(sprite), headers });

describe("the files API", () => {
  test("over HTTP/2, as a dev server on https speaks, it answers this machine alone too", async () => {
    const api = filesApi(await Store.open(root));
    const h2 = http2.createServer((req, res) => api(req as never, res as never));
    await new Promise<void>((done) => h2.listen(0, "127.0.0.1", done));
    const client = http2.connect(`http://127.0.0.1:${(h2.address() as AddressInfo).port}`);
    const ask = (host: string) =>
      new Promise((done) =>
        client
          .request({ ":path": "/files", ":authority": host })
          .on("response", (h) => done(h[":status"]))
          .resume(),
      );
    expect(await ask("localhost:5190")).toBe(200);
    expect(await ask("evil.example")).toBe(403);
    client.destroy();
    await new Promise((done) => h2.close(done));
  });

  test("lists the folder and its own folders, each sprite with its version, and what did not load", async () => {
    // JSON that is no sprite's, in a folder with no sprites.
    await mkdir(path.join(root, "data"));
    await writeFile(path.join(root, "data", "levels.json"), "{}");
    const res = await fetch(`${base}/files`);
    const body = await res.json();
    expect(body.entries.map((e: { file: string }) => e.file)).toEqual([
      "deeper/x.json",
      "sign.json",
    ]);
    expect(body.entries[1].version).toBe(versionOf(toJson(sign("AB"))));
    expect(body.root).toBe(await realpath(root));
    expect(body.problems.map((p: { file: string }) => p.file)).toEqual(["broken.json"]);
    expect(body.problems[0].errors.length).toBeGreaterThan(0);
  });

  test("a write quoting the version on disk lands; a stale one is 412 with the version now", async () => {
    const v = (await (await fetch(`${base}/files/sign.json`)).headers.get("etag"))!;
    const ok = await put("sign.json", sign("BB"), { "if-match": v });
    expect(ok.status).toBe(200);
    const { version } = await ok.json();
    expect(await readFile(path.join(root, "sign.json"), "utf8")).toBe(toJson(sign("BB")));

    const stale = await put("sign.json", sign("AA"), { "if-match": v });
    expect(stale.status).toBe(412);
    expect((await stale.json()).version).toBe(version);
    expect(await readFile(path.join(root, "sign.json"), "utf8")).toBe(toJson(sign("BB")));
  });

  test("a new file says so, and does not land on one that exists", async () => {
    const made = await put("new.json", { ...sign("AB"), name: "new" }, { "if-none-match": "*" });
    expect(made.status).toBe(200);
    const again = await put("new.json", { ...sign("BB"), name: "new" }, { "if-none-match": "*" });
    expect(again.status).toBe(412);
    expect((await put("sign.json", sign("BB"), {})).status).toBe(400);
  });

  test("a new file makes the folder it goes in", async () => {
    const made = await put("signs/tall/new.json", sign("AB"), { "if-none-match": "*" });
    expect(made.status).toBe(200);
    expect(await readFile(path.join(root, "signs/tall/new.json"), "utf8")).toBe(toJson(sign("AB")));
  });

  test("refuses invalid sprites, paths out of the folder, and deletes of a changed file", async () => {
    const v = versionOf(toJson(sign("AB")));
    const bad = await put("sign.json", { ...sign("AB"), frames: [["AZ"]] }, { "if-match": v });
    expect(bad.status).toBe(422);
    expect((await bad.json()).error).toContain("Z");
    expect((await put("..%2Fout.json", sign("AB"), { "if-none-match": "*" })).status).toBe(403);

    const stale = await fetch(`${base}/files/sign.json`, {
      method: "DELETE",
      headers: { "if-match": "000000000000" },
    });
    expect(stale.status).toBe(412);
    const gone = await fetch(`${base}/files/sign.json`, {
      method: "DELETE",
      headers: { "if-match": v },
    });
    expect(gone.status).toBe(204);
    expect((await fetch(`${base}/files/sign.json`)).status).toBe(404);
  });

  const ask = (headers: Record<string, string>) =>
    new Promise<number>((done) => {
      const port = (server.address() as AddressInfo).port;
      request({ host: "127.0.0.1", port, path: "/files", headers }, (r) => {
        r.resume();
        done(r.statusCode!);
      }).end();
    });

  test("answers only a request addressed to this machine", async () => {
    expect(await ask({ host: "evil.example" })).toBe(403);
  });

  // A dev server with `cors: true` lets every site read what is answered.
  test("answers a page of this machine, and no other site's", async () => {
    for (const origin of ["http://localhost:5190", "https://app.localhost", "http://[::1]:5190"])
      expect(await ask({ origin }), origin).toBe(200);
    for (const origin of ["https://evil.example", "http://localhost.evil.example", "null"])
      expect(await ask({ origin }), origin).toBe(403);
  });

  /** The change feed, as a tab listens to it: `until` reads on until `want` has been said, and
   *  answers with all it has heard. */
  async function listen() {
    const quit = new AbortController();
    const res = await fetch(`${base}/events`, { signal: quit.signal });
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    let heard = "";
    const until = async (want: string) => {
      while (!heard.includes(want)) heard += (await reader.read()).value ?? "";
      return heard;
    };
    await until(": dab");
    return { until, quit };
  }

  test("a request meant for another folder is refused: the server on a port is not always the same", async () => {
    const here = encodeURIComponent(await realpath(root));
    expect((await fetch(`${base}/files?root=${here}`)).status).toBe(200);
    expect((await fetch(`${base}/files?root=%2Fanother`)).status).toBe(409);
    expect((await fetch(`${base}/events?root=%2Fanother`)).status).toBe(409);
    const lost = await fetch(`${base}/files/new.json?root=%2Fanother`, {
      method: "PUT",
      body: toJson(sign("AB")),
      headers: { "if-none-match": "*" },
    });
    expect(lost.status).toBe(409);
    expect((await fetch(`${base}/files/new.json`)).status).toBe(404);
  });

  test("announces each change to a sprite, with its version — whoever wrote it", async () => {
    const { until, quit } = await listen();

    // Someone else — the model, another editor — writes the file.
    const theirs = toJson(sign("BB"));
    await writeFile(path.join(root, "sign.json"), theirs);
    expect(await until(versionOf(theirs))).toContain(
      `"file":"sign.json","version":"${versionOf(theirs)}"`,
    );

    // A write through the API is announced the same way, and a removal as null.
    const ours = toJson(sign("AA"));
    await put("sign.json", sign("AA"), { "if-match": versionOf(theirs) });
    await until(versionOf(ours));
    await fetch(`${base}/files/sign.json`, {
      method: "DELETE",
      headers: { "if-match": versionOf(ours) },
    });
    await until('"version":null');
    quit.abort();
  });

  test("announces a change in a folder of its own, and each sprite of one moved", async () => {
    const { until, quit } = await listen();
    const theirs = toJson({ ...sign("BB"), name: "x" });
    await writeFile(path.join(root, "deeper", "x.json"), theirs);
    await until(`"file":"deeper/x.json","version":"${versionOf(theirs)}"`);

    await rename(path.join(root, "deeper"), path.join(root, "moved"));
    await until('"file":"deeper/x.json","version":null');
    await until(`"file":"moved/x.json","version":"${versionOf(theirs)}"`);
    quit.abort();
  });
});
