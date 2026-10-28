// Apple Reminders / Calendar / Notes watcher (macOS). Run: ddolmeng apple-watch [--once]
// Prints one line per new event: APPLE_EVENT <kind> | <title> | <detail>
// kinds: reminder_due (due within 15 min), reminder_overdue, event_soon (starts within 15 min),
//        note_new, note_changed. Each item is reported once per state (dedupe in state file).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const HOME = process.env.HOME!;
const WINDOW_MIN = 15;
const SEP = "\u001f";

type State = { seen: Record<string, number>; notes: Record<string, string> | null };

function load(STATE: string): State {
  try {
    return JSON.parse(readFileSync(STATE, "utf8"));
  } catch {
    return { seen: {}, notes: null };
  }
}

async function osa(script: string): Promise<string[]> {
  const p = Bun.spawn(["osascript", "-e", script], { stdout: "pipe", stderr: "pipe" });
  const timer = setTimeout(() => p.kill(), 50_000);
  const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
  await p.exited;
  clearTimeout(timer);
  if (p.exitCode !== 0) {
    console.error(`apple-watch: osascript failed (${p.exitCode}): ${err.trim()}`);
    return [];
  }
  return out.split("\n").filter((l) => l.length > 0);
}

function scriptReminders() {
  return `set s to ASCII character 31
set nowD to current date
set cutoff to nowD + ${WINDOW_MIN} * minutes
set out to ""
tell application "Reminders"
  repeat with r in (reminders whose completed is false and due date < cutoff)
    set out to out & (id of r) & s & (name of r) & s & ((due date of r) - nowD) & linefeed
  end repeat
end tell
return out`;
}

function scriptEvents() {
  return `set s to ASCII character 31
set nowD to current date
set cutoff to nowD + ${WINDOW_MIN} * minutes
set out to ""
tell application "Calendar"
  repeat with c in (calendars whose name is not "Scheduled Reminders")
    repeat with e in (events of c whose start date >= nowD and start date <= cutoff)
      set out to out & (uid of e) & s & (summary of e) & s & ((start date of e) - nowD) & s & (name of c) & linefeed
    end repeat
  end repeat
end tell
return out`;
}

const NOTES_DB = `${HOME}/Library/Group Containers/group.com.apple.notes/NoteStore.sqlite`;

// Read-only SQLite read: needs no Notes automation permission. Core Data dates count from 2001-01-01.
async function readNotes(): Promise<string[]> {
  const sql = `select Z_PK, replace(replace(ZTITLE1, char(10), ' '), char(31), ' '), datetime(ZMODIFICATIONDATE1 + 978307200, 'unixepoch')
    from ZICCLOUDSYNCINGOBJECT where ZTITLE1 is not null and ifnull(ZMARKEDFORDELETION, 0) = 0`;
  const p = Bun.spawn(["sqlite3", "-readonly", "-separator", SEP, `file:${NOTES_DB}?mode=ro`, sql], { stdout: "pipe", stderr: "pipe" });
  const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
  await p.exited;
  if (p.exitCode !== 0) {
    console.error(`apple-watch: notes read failed (${p.exitCode}): ${err.trim()}`);
    return [];
  }
  return out.split("\n").filter((l) => l.length > 0);
}

function emit(kind: string, title: string, detail: string) {
  console.log(`APPLE_EVENT ${kind} | ${title.replace(/\s+/g, " ")} | ${detail}`);
}

async function pass(stateDir: string) {
  const STATE = `${stateDir}/apple-watch.json`;
  const st = load(STATE);
  const now = Date.now();
  const [rem, ev, notes] = await Promise.all([osa(scriptReminders()), osa(scriptEvents()), readNotes()]);

  for (const line of rem) {
    const [id = "", name = "", secs = ""] = line.split(SEP);
    const s = Number(secs);
    const kind = s < 0 ? "reminder_overdue" : "reminder_due";
    const key = `${kind}:${id}`;
    if (st.seen[key]) continue;
    st.seen[key] = now;
    emit(kind, name, s < 0 ? `overdue ${Math.round(-s / 60)} min` : `due in ${Math.round(s / 60)} min`);
  }
  for (const line of ev) {
    const [uid = "", summary = "", secs = "", cal = ""] = line.split(SEP);
    const key = `event_soon:${uid}:${Math.round((now / 1000 + Number(secs)) / 60)}`;
    if (st.seen[key]) continue;
    st.seen[key] = now;
    emit("event_soon", summary, `starts in ${Math.round(Number(secs) / 60)} min (${cal})`);
  }
  if (notes.length > 0) {
    const cur: Record<string, string> = {};
    const names: Record<string, string> = {};
    for (const line of notes) {
      const [id = "", name = "", mod = ""] = line.split(SEP);
      cur[id] = mod;
      names[id] = name;
    }
    if (st.notes) {
      for (const [id, mod] of Object.entries(cur)) {
        if (!(id in st.notes)) emit("note_new", names[id] ?? "", mod);
        else if (st.notes[id] !== mod) emit("note_changed", names[id] ?? "", mod);
      }
    }
    st.notes = cur; // first run only records a baseline
  }
  for (const [k, t] of Object.entries(st.seen)) if (now - t > 2 * 86400_000) delete st.seen[k];
  mkdirSync(stateDir, { recursive: true });
  writeFileSync(STATE, JSON.stringify(st));
}

export async function appleWatch(stateDir: string, once: boolean): Promise<void> {
  if (once) return pass(stateDir);
  for (;;) {
    await pass(stateDir);
    await Bun.sleep(60_000);
  }
}
