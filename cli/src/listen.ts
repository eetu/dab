import type { Server } from "node:http";

/** Listen on this machine only; the port it got, which 0 leaves to the system. */
export const listen = (server: Server, port: number) =>
  new Promise<number>((done, fail) => {
    server.once("error", fail);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", fail);
      const at = server.address();
      done(typeof at === "object" && at ? at.port : port);
    });
  });

/** Let go of the port now, open connections and all. */
export function close(server: Server): void {
  server.closeAllConnections();
  server.close();
}
