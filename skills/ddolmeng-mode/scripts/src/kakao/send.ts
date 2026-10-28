import type { Runner } from "../run.ts";

export async function kakaoSend(run: Runner, chat: string, text: string) {
  const { out, err } = await run(["lazykatok", "send", "--chat", chat, "--accept-use-policy", "--text", text]);
  let result: unknown;
  try {
    result = JSON.parse(out);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new Error(`Kakao send failed: ${err}\n${out}`);
  }
  if (typeof result === "object" && result !== null && "sent" in result && result.sent === true) return result;
  throw new Error(`Kakao send failed: ${err}\n${out}`);
}
