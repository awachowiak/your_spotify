import { mkdir, writeFile } from "node:fs/promises";

import { buildImage, compose } from "./docker.ts";

const down = () => compose("down", "--volumes", "--timeout=2");

export default async function setup() {
  if (!process.env.E2E_SERVER_IMAGE || !process.env.E2E_CLIENT_IMAGE) {
    await Promise.all([buildImage("server"), buildImage("client")]);
  }
  // What a run that was stopped left behind
  await down();
  const saveLogs = async () => {
    const folder = `${import.meta.dirname}/test-results`;
    await mkdir(folder, { recursive: true });
    await writeFile(
      `${folder}/docker.log`,
      await compose("logs", "--no-color"),
    );
  };
  try {
    await compose("up", "--detach", "--wait", "--wait-timeout=90");
  } catch (error) {
    await saveLogs();
    await down();
    throw error;
  }
  return async () => {
    await saveLogs();
    await down();
  };
}
