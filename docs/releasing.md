# Releasing

A tag makes the release. Everything else follows from it.

```bash
pnpm release 0.4.0              # on main: version, date in CHANGELOG.md, commit, tag
git push origin main v0.4.0     # builds, tries and publishes it
```

1. **While you work**, add a line under *Unreleased* in [CHANGELOG.md](../CHANGELOG.md) with every change people will notice. It is written once: the release on GitHub shows that text, and the app's *What's new* leads there.
2. **`pnpm release`** puts the version in `package.json` and on the website, dates the section, commits and tags. It pushes nothing.
3. **[release.yml](../.github/workflows/release.yml)** checks that the tag, the version and the changelog agree, packages on macOS, Windows and Linux, and runs the packaged app's own self-test on each. Only when all three passed does the release appear, with a table of which file to download, the changelog, the installers, `latest*.yml` (what the app's updates read) and `SHA256SUMS`.

A tag with a dash (`v0.4.0-beta.1`) becomes a prerelease: the website and the app's updates pass it by.

To try the packaging without releasing, run the workflow by hand (Actions › Release › Run workflow); the installers stay with that run. On your Mac, `pnpm package` puts them in `dist/`.

If a release turns out broken, fix it and release the next version. Files of a published version are not replaced: copies that already updated would not notice.

## Signing on macOS

Without a certificate the app is only sealed. It runs, but macOS asks before the first open, forgets its permissions with each version, and does not let the app replace itself, so updates are a download link. With an Apple Developer ID all three go away. Set these repository secrets (Settings › Secrets and variables › Actions), then take the *Open Anyway* note out of `scripts/release.mjs` and the five READMEs:

| Secret | What it is |
| --- | --- |
| `CSC_LINK` | The *Developer ID Application* certificate exported as `.p12`, in base64 |
| `CSC_KEY_PASSWORD` | The password of that `.p12` |
| `APPLE_TEAM_ID` | The ten characters of your team |
| `APPLE_ID` | The Apple account that notarizes |
| `APPLE_APP_SPECIFIC_PASSWORD` | An app-specific password of that account |

Windows shows a SmartScreen notice for an unsigned setup; updates work without a certificate.

## Which copies update themselves

| Copy | Updates |
| --- | --- |
| Windows setup | In place |
| Linux AppImage | In place |
| macOS, signed with a Developer ID | In place |
| macOS, not signed · built from source | A link to the release |

The app checks GitHub only when asked, or daily when that is on; see *Update check* in [SECURITY.md](../SECURITY.md).
