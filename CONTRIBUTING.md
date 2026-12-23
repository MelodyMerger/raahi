# Working on Raahi

## Branches

- `main` holds the version submitted to Winter Hacks (tag `winter-hacks-submission`). It is kept as submitted until the results are out.
- `develop` is where new work goes. Merge it into `main` with a pull request once it is ready.
- For a bigger change, branch off `develop` as `feature/<short-name>` or `fix/<short-name>`.

## Commits

Short, in the present tense, starting with what changed: `Add pharmacy filter to the emergency list`. One idea per commit.

## Before you push

```
git config core.hooksPath .githooks    # once: runs the tests before each commit
node --test test.mjs
node dev-server.mjs                    # then open http://localhost:5173
```

GitHub Actions runs the same tests on every push and pull request.
