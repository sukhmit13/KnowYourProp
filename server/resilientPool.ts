import pg from "pg";

// pg-pool raises this only while opening a new connection, before any query has
// been sent, so trying once more cannot run a statement twice.
const CONNECT_TIMEOUT = /Connection terminated due to connection timeout/;

/** A pool that survives a slow first connection, e.g. a database waking from idle. */
export class ResilientPool extends pg.Pool {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  connect(callback?: any): any {
    const open = () => super.connect();
    const attempt = open().catch((error: Error) => {
      if (!CONNECT_TIMEOUT.test(error.message)) throw error;
      console.warn("[db] Connection timed out; retrying once");
      return open();
    });
    if (!callback) return attempt;
    attempt.then(
      (client) => callback(undefined, client, client.release),
      (error) => callback(error, undefined, () => {}),
    );
  }
}
