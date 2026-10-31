# Contributing

This is an experimental project. The bar for a change is: small, proven by its own run, and explained in English.

## Dev setup

```sh
gh repo clone floweredao/ddolmeng-mode
cd ddolmeng-mode/skills/ddolmeng-mode/scripts
bun install
```

bun 1.3 or newer. You do not need herdr, a messenger token, or a Mac to run the tests: they use fakes.

To exercise the installer without touching your own setup, give it a throwaway `HOME`, keep it from loading LaunchAgents, and skip the third-party installers:

```sh
env HOME="$(mktemp -d)" DDOLMENG_NO_LOAD=1 DDOLMENG_SRC="$PWD" \
  DDOLMENG_SKIP="tools kakao iphone skills" bash install.sh
```

## Checks before you push

```sh
cd skills/ddolmeng-mode/scripts
bun test           # behaviour tests
bunx tsc --noEmit  # typecheck
cd ../../..
bash -n install.sh && for f in skills/ddolmeng-mode/assets/*.sh; do bash -n "$f"; done
```

CI runs the same checks on Linux for every pull request (`.github/workflows/ci.yml`).

## Tests

- One behaviour per test, named after the behaviour rather than the function.
- Tests use the fakes in `scripts/test/fakes.ts`: no real pane, repo, GitHub call or outbound network. The KakaoTalk filter tests run the real CLI against a loopback endpoint (`--test-endpoint`), which refuses anything that is not `http://127.0.0.1`.
- A test that cannot fail when its behaviour breaks is not a test. Break the behaviour, watch the test fail, then put it back.

## Things a code change alone does not cover

- Shipped config (`references/config.example.json`, `references/kakao-filter.config.json`) stays neutral: no real ids, names, emails, chat ids or Keychain items. Anything one installation has to fill is a documented key with a harmless default, and an empty value has to keep working.
- Secrets come from the environment or the macOS Keychain, by name. No value belongs in a config file, a log, a command argument or this repo.
- Documented behaviour lives in `skills/ddolmeng-mode/references/`. A change to what a command does updates that file in the same commit.
- `README.md` is the source of truth; `README.ko.md`, `README.ja.md` and `README.zh-CN.md` follow it. Update the translations you can read, and say in the PR which ones you left alone.

## Commits and pull requests

1. Open an issue first with the problem and the done condition.
2. Branch `<type>/<issue>-<slug>` (type: feat, fix, refactor, test, docs, chore, build, ci, perf).
3. One atomic commit per verified unit: `type(scope): imperative summary (#issue)`.
4. PR body: what changed, why, QA and evidence (the commands you ran and what they printed), what is still risky, and `Fixes #<issue>`.
5. English in issues, PRs, commit messages and review comments.

Never force-push a shared branch, never rewrite pushed history, never use `--no-verify`, and never commit a secret. If you have `gitleaks`, run `gitleaks git` over your range before pushing.

## License

By contributing you agree that your contribution is licensed under the MIT License, like the rest of the repository.
