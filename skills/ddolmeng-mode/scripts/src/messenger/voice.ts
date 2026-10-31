import { rmSync } from "node:fs";

import { type ArgvTemplate, fill } from "../config.ts";
import type { Runner } from "../run.ts";

export class TranscriptionError extends Error {}

export const transcribe = async (run: Runner, hook: ArgvTemplate | undefined, audioPath: string): Promise<string> => {
  if (!hook?.length) throw new TranscriptionError("no hooks.transcribe configured");
  const r = await run(fill(hook, { file: audioPath }));
  const text = r.out.trim();
  if (r.code !== 0 || !text) throw new TranscriptionError(`transcription failed (exit ${r.code}): ${r.err.slice(0, 160)}`);
  return text;
};

// A downloaded voice note is a private recording: it is written only for the hook to read and removed
// again whether transcription succeeds or fails, so recordings never pile up in the temp directory.
export const transcribeDownload = async (run: Runner, hook: ArgvTemplate | undefined, bytes: Uint8Array | ArrayBuffer, path: string): Promise<string> => {
  await Bun.write(path, bytes);
  try {
    return await transcribe(run, hook, path);
  } finally {
    rmSync(path, { force: true });
  }
};

export const asOwnerMessage = (transcript: string): string => `[voice] ${transcript}`;
