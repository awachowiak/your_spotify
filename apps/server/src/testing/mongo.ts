// Starts the MongoDB the database tests of one project share, and removes it
import { execFile } from "child_process";
import { promisify } from "util";

import { connect, disconnect } from "mongoose";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  interface ProvidedContext {
    mongoVersion: string;
    mongoUrl: string;
  }
}

const run = promisify(execFile);
const docker = async (...args: string[]) =>
  (await run("docker", args)).stdout.trim();

export default async function setup(project: TestProject) {
  const version = project.getProvidedContext().mongoVersion;
  const container = await docker(
    "run",
    "--detach",
    "--rm",
    // A free port, reachable from this machine only
    "--publish=127.0.0.1::27017",
    // In memory: faster, and nothing is left behind
    "--tmpfs=/data/db",
    `mongo:${version}`,
    "--wiredTigerCacheSizeGB=0.25",
  );
  const stop = async () => {
    await docker("stop", "--time=1", container);
  };
  try {
    const address = await docker("port", container, "27017/tcp");
    const url = `mongodb://${address.split("\n")[0]}`;
    await connect(url, { serverSelectionTimeoutMS: 30_000 });
    await disconnect();
    project.provide("mongoUrl", url);
  } catch (error) {
    await stop();
    throw error;
  }
  return stop;
}
