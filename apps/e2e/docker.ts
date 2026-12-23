import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export const compose = async (...args: string[]) => {
  const { stdout } = await run("docker", ["compose", ...args], {
    cwd: import.meta.dirname,
    maxBuffer: 50 * 1024 * 1024,
  });
  return stdout;
};

export const buildImage = (name: "server" | "client") =>
  run(
    "docker",
    [
      "build",
      "--file",
      `Dockerfile.${name}.production`,
      "--tag",
      `your_spotify_e2e_${name}`,
      ".",
    ],
    { cwd: `${import.meta.dirname}/../..`, maxBuffer: 50 * 1024 * 1024 },
  );
