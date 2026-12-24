# Commits and pull requests

[← Fizz](../README.md)

## Commit messages

Write the subject as a short imperative sentence with a capital letter and no prefix or full stop, and explain the change in the body: one or two sentences, or a list of `*` bullets.

```
Open Bloop's links through fizz-shell

* Links in the terminal and the Markdown preview go through a new open_link command, so only web and mail links are opened
* Bloop no longer needs the opener permission or its JavaScript package
```

- Say what changes and why, in plain words. Name the app or package when it is not obvious from the subject.
- Keep each commit small, and make sure it builds and passes the tests on its own.
- Rename or move files with `git mv` in a commit of their own, with no other changes than the ones the move needs. Git then shows the history of the file.

## Branches and pull requests

- One branch per piece of work, for example `phase-4/fizz-shell` or `fix/noot-paste`.
- Open a pull request against `main`. Describe what changes, how you tested it and what is left.
- CI must pass before a pull request is merged.
- Pull requests are merged with a merge commit, not squashed, so every commit stays in the history.
