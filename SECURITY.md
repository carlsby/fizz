# Security

## Reporting a problem

Please report security problems privately, not in a public issue: open the repository's **Security** tab on GitHub and choose **Report a vulnerability**. Say which app and version it concerns and how to reproduce it.

You will get an answer as soon as possible. Once a fix is released, the problem is described in the release notes and, where it makes sense, in a GitHub security advisory.

## Supported versions

Only the latest release of each app gets security fixes.

## What the apps promise

- No accounts and no telemetry. Apart from the update check, which you can turn off, network requests happen only when you use something that needs them, and each app's README lists them.
- Every app's data stays on your computer, in `%APPDATA%\se.carlsby.<app>\`.
- Links are only opened if they are `http`, `https` or `mailto`, and Rust checks them before they open.
- Programs are started with argument vectors, never by building shell strings from what you typed into a tool.
- Each app's README has a **Security and privacy** section with the details.
