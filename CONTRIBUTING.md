# Working on Raahi

## Branches

- `main` is the working version. The Winter Hacks submission is kept under the tag `winter-hacks-submission`.
- Small changes can go straight to `main`. For a bigger change, branch off as `feature/<short-name>` or `fix/<short-name>` and merge with a pull request.

## Commits

Short, in the present tense, starting with what changed: `Add pharmacy filter to the emergency list`. One idea per commit.

## Before you push

```
git config core.hooksPath .githooks    # once: runs the tests before each commit
node --test test.mjs
node dev-server.mjs                    # then open http://localhost:5173
```

GitHub Actions runs the same tests on every push and pull request.
