const file = Bun.argv[2];
if (!file) throw new Error("usage: soniox-stt.ts <audio-file>");

// SONIOX_API_KEY wins; otherwise the key is read from the macOS Keychain item
// SONIOX_KEYCHAIN_SERVICE / SONIOX_KEYCHAIN_ACCOUNT (default soniox-api-key / ddolmeng).
const service = process.env.SONIOX_KEYCHAIN_SERVICE || "soniox-api-key";
const account = process.env.SONIOX_KEYCHAIN_ACCOUNT || "ddolmeng";
const key = process.env.SONIOX_API_KEY || (await Bun.$`security find-generic-password -a ${account} -s ${service} -w`.nothrow().quiet().text()).trim();
if (!key) throw new Error("no Soniox key: set SONIOX_API_KEY or add Keychain item " + service + " / " + account);
const api = async (path: string, init: RequestInit = {}) => {
  const res = await fetch(`https://api.soniox.com${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, ...(init.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`soniox ${path} ${res.status}: ${await res.text()}`);
  return init.method === "DELETE" ? null : res.json();
};

const form = new FormData();
form.append("file", Bun.file(file), file.split("/").at(-1));
const { id: fileId } = await api("/v1/files", { method: "POST", body: form });
const { id: txId } = await api("/v1/transcriptions", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ model: "stt-async-v5", language_hints: ["ko", "en"], file_id: fileId }),
});

try {
  while (true) {
    const { status, error_message } = await api(`/v1/transcriptions/${txId}`);
    if (status === "completed") break;
    if (status === "error") throw new Error(`soniox transcription failed: ${error_message}`);
    await Bun.sleep(1000);
  }
  const { tokens } = await api(`/v1/transcriptions/${txId}/transcript`);
  console.log(tokens.map((t: { text: string }) => t.text).join("").trim());
} finally {
  await api(`/v1/transcriptions/${txId}`, { method: "DELETE" });
  await api(`/v1/files/${fileId}`, { method: "DELETE" });
}
