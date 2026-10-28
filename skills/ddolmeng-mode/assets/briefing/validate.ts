// 브리핑 폴더를 대시보드와 같은 변환기로 검사한다. 잘못된 수집이 API까지 가지 않게 하는 관문.
// 사용: bun validate.ts <폴더> <slot> <targetScheduledAt>
// 종료 코드: 0 정상, 1 형식 오류(올리지 않음), 2 일부 섹션 비었음(있는 것만 올림), 3 올릴 것이 없음
// 메일만 검사: bun validate.ts <폴더> mail <targetScheduledAt> -> 0 정상, 1 mail.json을 올리면 안 됨
const [dir, slot, target] = Bun.argv.slice(2);
import { briefingFromFiles, parseMailDigest } from "/Users/o3-peter/Documents/Projects/floweredao-dashboard/scripts/briefing-convert.ts";

if (slot === "mail") {
  const problems: string[] = [];
  let mail: { targetScheduledAt?: unknown; messages?: unknown; accounts?: { id?: string; status?: string }[] } | undefined;
  try { mail = await Bun.file(`${dir}/mail.json`).json(); } catch (error) { problems.push(`mail.json을 읽지 못했다: ${(error as Error).message}`); }
  let items: ReturnType<typeof parseMailDigest> = [];
  if (mail) {
    if (mail.targetScheduledAt !== target) problems.push(`targetScheduledAt이 ${String(mail.targetScheduledAt)}다; "${target}"로 써라`);
    const messages = Array.isArray(mail.messages) && mail.messages.every(m => typeof m === "string") ? (mail.messages as string[]) : null;
    if (!messages?.length) problems.push("messages가 문자열 배열이 아니다");
    else {
      try { items = parseMailDigest(messages); } catch (error) { problems.push((error as Error).message); }
      const text = messages.join("\n");
      const k = /통합 (\d+)건/.exec(text);
      if (!k) problems.push("둘째 줄에 '통합 K건'이 없다");
      else if (Number(k[1]) !== items.length) problems.push(`통합 ${k[1]}건이라고 했지만 항목은 ${items.length}건이다`);
      // 인증번호·OTP·비밀번호 같은 비밀이 요약에 들어가지 않게 막는다.
      if (/(인증\s*번호|인증\s*코드|OTP|verification code|비밀번호\s*[:：]|password\s*[:：])[^\n]{0,12}\d{4,}/i.test(text)) problems.push("요약에 인증번호·비밀번호로 보이는 값이 있다");
      if (/\b\d{4}[- ]?\d{4}[- ]?\d{4}[- ]?\d{4}\b|\b\d{6}-?[1-4]\d{6}\b/.test(text)) problems.push("요약에 카드번호·주민번호로 보이는 값이 있다");
      for (const item of items) if (!item.subject.trim()) problems.push(`${item.key}: 제목이 비었다`);
    }
    for (const id of ["gmail:shinjoolife@gmail.com", "naver:shinjoolife@naver.com"]) {
      const account = mail.accounts?.find(a => a.id === id);
      if (account?.status !== "checked") problems.push(`${id} 계정을 확인하지 않았다`);
    }
  }
  console.log(JSON.stringify({ ok: problems.length === 0, mail: items.length, problems }, null, 1));
  process.exit(problems.length === 0 ? 0 : 1);
}

const readJson = async (name: string): Promise<unknown> => {
  const file = Bun.file(`${dir}/${name}`);
  if (!(await file.exists())) return undefined;
  try { return await file.json(); } catch (error) { throw new Error(`${name}이 올바른 JSON이 아니다: ${(error as Error).message}`); }
};

const problems: string[] = [];
const news = await readJson("news.json");
const x = await readJson("x.json");
if (news === undefined) { console.log(JSON.stringify({ ok: false, problems: ["news.json이 없다"] })); process.exit(1); }

let input;
try { input = briefingFromFiles({ news, ...(x === undefined ? {} : { x }) }); }
catch (error) { console.log(JSON.stringify({ ok: false, problems: [`변환기가 거절했다: ${(error as Error).message}`] })); process.exit(1); }

if (input.slot !== slot) problems.push(`slot이 ${input.slot}로 나왔다; news.json의 edition을 "${slot}"으로 써라`);
if (input.scheduledAt !== target) problems.push(`targetScheduledAt이 ${input.scheduledAt}다; "${target}"로 써라`);

const counts: Record<string, number> = {};
for (const [key, section] of Object.entries(input.sections)) {
  counts[key] = section.items.length;
  const seen = new Set<string>();
  for (const item of section.items) {
    const where = `${key}/${item.key}`;
    if (!item.title?.trim()) problems.push(`${where}: title이 비었다`);
    let url: URL | null = null;
    try { url = new URL(item.url); } catch { problems.push(`${where}: url이 주소가 아니다 (${item.url})`); }
    if (url && !/^https?:$/.test(url.protocol)) problems.push(`${where}: url이 http(s)가 아니다`);
    if (url && /(^|\.)(example|test|localhost)\./.test(url.hostname)) problems.push(`${where}: 지어낸 듯한 주소다 (${url.hostname})`);
    if (url && seen.has(url.href)) problems.push(`${where}: 같은 url이 겹친다`);
    if (url) seen.add(url.href);
  }
}

const required = slot.startsWith("ai") ? ["aiDevelopment"] : ["domestic", "international"];
const empty = required.filter(key => (counts[key] ?? 0) === 0);
const least = slot === "evening" ? 5 : 8; // 저녁판은 섹션당 5~7건 (형, 2026-10-07 이후)
const thin = required.filter(key => (counts[key] ?? 0) > 0 && (counts[key] ?? 0) < least);
for (const key of empty) problems.push(`${key} 섹션에 기사가 없다`);
for (const key of thin) problems.push(`${key} 섹션이 ${counts[key]}건뿐이다; ${least}건 이상 모아라`);

const fatal = problems.some(problem => !/섹션에 기사가 없다|건뿐이다/.test(problem));
console.log(JSON.stringify({ ok: problems.length === 0, slot: input.slot, date: input.date, counts, problems }, null, 1));
process.exit(problems.length === 0 ? 0 : fatal ? 1 : empty.length === required.length ? 3 : 2);
