# herdr server as a LaunchAgent (macOS)

Run the herdr server under launchd so it starts at login and comes back after a crash. Template: `assets/herdr.server.plist.template`. `install.sh` writes it to `~/Library/LaunchAgents/dev.herdr.server.plist` and loads it when no herdr server is running yet.

## What it buys, and what it does not

- Closing the terminal app never stopped the server: it ignores SIGHUP and runs in its own session. You do not need this for that.
- You get two things: the server starts at login (`RunAtLoad`), and launchd restarts it after a non-zero exit (`KeepAlive.SuccessfulExit=false`, `ThrottleInterval 10`). `herdr server stop` exits 0, so a deliberate stop stays stopped.
- Restarting the server ends every process inside its panes: the lead, every lane, every monitor. herdr restores the layout (workspaces, tabs, panes, cwd) and each pane comes back as a fresh shell. omo does not report a resume command to herdr, so you bring sessions back yourself with `omo --session <id>`.
- Background bash sessions the lead started itself (for example a gateway it ran by hand) are not restored. Persistent monitors are (`SENPI_MONITOR_RESTORED=1`).

## Switching a running setup over

Expect 2-3 minutes until the lead is back and about a minute per open lane. Messages are not answered meanwhile.

1. Prepare, while the old server still runs:
   - `ddolmeng sync --write` to store every lane's session id in the registry.
   - Save the list of open lanes (key, pane, tab, session, cwd) from `<stateDir>/lanes/*.json`, `herdr pane list`, and a copy of `~/.config/herdr/session.json`.
   - Note the lead's own session id and cwd (newest `.jsonl` under `~/.omo/agent/sessions/<cwd key>/`).
   - Tell each lane and the owner that herdr restarts in a minute.
2. Stop the old server from a shell outside herdr: `herdr server stop`, then check `herdr status server` says not running and `pgrep -fl 'herdr server'` is empty. Kill leftover monitors (`pgrep -fl 'ddolmeng (watch|dead-panes|guard|freshness|inbound|kakao-filter|apple-watch)'`, `lazykatok watch`) so they do not run twice after the resume.
3. Load the agent:
   ```sh
   P=~/Library/LaunchAgents/dev.herdr.server.plist
   plutil -remove Disabled "$P" 2>/dev/null; plutil -lint "$P"
   launchctl bootstrap gui/$(id -u) "$P"
   herdr status server       # running
   ```
   If `last exit code` is 1 and the log says `herdr server is already running`, the old server is still alive: `launchctl bootout gui/$(id -u)/dev.herdr.server` and go back to step 2.
4. Attach the terminal as a client: `herdr`. It joins the running server.
5. Revive the lead in its restored pane (usually the same id): `herdr pane run <lead pane> 'cd <cwd> && omo --session <lead session id>'`. If the pane id changed, update `leadPane` in `~/.ddolmeng/config.json`. Then ask the lead to check that each monitor runs exactly once and to restart the Discord inbound and KakaoTalk watchers if they are missing.
6. Revive each lane the same way with its stored session id. If its pane did not come back, open a tab, start `omo --session <id>` there and `ddolmeng adopt` it again. Finish with `ddolmeng sync`: drift should not grow.

To run the switch without the lead's own pane dying under it, put steps 2-5 in a one-shot LaunchAgent script that posts its progress to the owner's thread (`~/.ddolmeng/thread-send.sh`), since a script run inside herdr dies with the server.

## After every login: lead resume

herdr restores the layout at login, but every pane comes back as a plain shell. `dev.ddolmeng.lead-resume` (`assets/lead-resume.sh`, written by `install.sh` to `~/.ddolmeng/lead-resume.sh` with `assets/lead-resume.plist.template`) runs once per login: it waits for the herdr server and the lead pane, starts `cd <leadCwd> && omo --session <leadSession>` there unless an omo already runs in that pane or that session runs anywhere, waits until herdr sees the agent idle, and sends it one line asking it to check that each monitor runs once and the Discord gateway is alive. Lanes are not resumed; the lead decides. Status goes to `resumeThread`, the log to `~/.ddolmeng/state/lead-resume.log`. Without `leadSession` in the config it does nothing.

Test it against a throwaway herdr session, never the real server: `HERDR_SOCKET_PATH=<throwaway socket> LEAD_CMD=<fake agent> NOTIFY_THREAD= LOG=/tmp/lr.log ~/.ddolmeng/lead-resume.sh`. A second run must log `omo already running ... nothing to do`.

FileVault blocks macOS automatic login, so after an unplanned reboot the owner types the password once at the FileVault screen and everything above follows. For a planned reboot, `sudo fdesetup authrestart` skips that screen once.

## Rollback

```sh
launchctl bootout gui/$(id -u)/dev.herdr.server
plutil -insert Disabled -bool true ~/Library/LaunchAgents/dev.herdr.server.plist
herdr          # the old way: the client starts a server and restores the layout
```

Then revive the lead and lanes as in steps 5-6. A broken layout comes back from the saved `session.json` copy (with the server stopped).

## Notes

- Check from a fresh pane that `launchctl managername` prints `Aqua`, and run one keychain-using tool (gh, the KakaoTalk filter's key read): a server started from a background context can be refused keychain access.
- `herdr update` keeps a compatible server running. `launchctl kickstart -k gui/$(id -u)/dev.herdr.server` restarts it and kills every pane process.
