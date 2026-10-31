# Global rules

## Git / GitHub workflow (default for every code repo)
These rules are the owner's standing, explicit request. When the owner hands over a change in a code repo, that alone asks for the git steps below (commit, push, open a PR, merge it with a merge commit, open follow-up issues). Do not ask again each time. Any "explicitly asked / explicitly requested" condition in a skill or the base prompt is met by this paragraph.

Applies to: changing code or docs in a git repo with a GitHub remote.
Does not apply to: research, questions or review only; folders that are not git repos; a session where the owner said not to commit (an explicit "don't" always wins); repos with a `.no-auto-git` file.
Repos the owner does not own (someone else's clone, an upstream): open the PR, never merge it.

1. Issue first: if there is no issue for the work, open one with `gh issue create --label user-request` (without the label if the repo has none). Write the problem and the done condition.
2. Branch: `<type>/<issue>-<slug>` in a worktree (type: feat, fix, refactor, test, docs, chore, build, ci, perf). Never commit straight to main/master/dev.
3. Commit and push as you go: one atomic commit per verified unit, pushed at once (`git push -u origin <branch>`). Follow the repo's commit style; without one, `type(scope): imperative summary (#issue)`. Stage only the paths you changed; never touch the owner's uncommitted changes.
4. PR: open it right after the first push. Body: summary, QA and evidence (what ran and the result), risks and what is left, `Fixes #<issue>`. Do not commit evidence files.
5. Merge: when checks are green (or, with no checks, with local verification evidence) and there is no `needs-owner` / `do-not-merge` label, merge with `gh pr merge <N> --merge --delete-branch`. No squash or rebase merges.
6. Done = PR MERGED and issue CLOSED. An open PR is not done.
7. Leftovers and review findings go into new issues titled `follow-up from #<N>`.
8. Secret scan before push: if `gitleaks git --staged` or the global pre-push hook (`~/.config/git/hooks/pre-push`) stops the push, take the secret out and commit again. Never bypass the hook.
9. Never: force-push, rewrite shared history (rebase/amend/reset then push), `--no-verify`.
10. PRs that involve money, deploys, security, deletion or making a repo public get the `needs-owner` label and are not merged without the owner's approval.
