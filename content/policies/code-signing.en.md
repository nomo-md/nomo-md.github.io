# Code signing policy

The Windows installer and the portable copy of nomo.exe from this site and GitHub Releases are currently unsigned. The Microsoft Store distributes its own edition separately.

## Downloading and checking files

Windows may show an unknown publisher warning or block an unsigned program. If Windows blocks a download, try [Nomo Markdown in the Microsoft Store](https://apps.microsoft.com/detail/9p1g24gk650z). Keep your system protections enabled.

Get direct downloads from the [Nomo download page](/en/download/) or [GitHub Releases](https://github.com/nomo-md/nomo/releases). Check the version and file name, then compare the file’s SHA-256 digest with the digest for the corresponding GitHub release asset. A match confirms that the files are identical. A digest alone cannot establish the publisher’s identity. Do not run a file if the digests differ.

## Who is responsible

Nomo is licensed under [AGPL-3.0-or-later](https://github.com/nomo-md/nomo/blob/master/LICENSE) and offers no separate commercial license.

- **Authors and committers** — Project maintainers manage the source code, dependencies, packaging scripts and release workflows.
- **Reviewers** — Project maintainers review external contributions, with particular attention to changes affecting builds, dependencies and releases.
- **Signing approver** — Once Windows code signing is enabled, only [@LIXianSenQwQ](https://github.com/LIXianSenQwQ) may approve or reject signing requests. Each decision requires a manual review of the version tag, source commit, build record and files to be signed.

## Builds and signing scope

A maintainer starts an official release by pushing a version tag. [GitHub Actions](https://github.com/nomo-md/nomo/actions/workflows/release.yml) builds, tests and packages the [public source code](https://github.com/nomo-md/nomo) on GitHub-hosted runners. The release workflow checks the version and the complete set of files before publishing.

Nomo plans to apply to the [SignPath Foundation](https://signpath.org/) open source program. Signing is not active. The [program terms](https://signpath.org/terms) require all team members to enable multi-factor authentication on GitHub and SignPath before signing. If approved, Nomo will use free code signing provided by [SignPath.io](https://signpath.io/), with a certificate from the SignPath Foundation. Windows will display SignPath Foundation as the publisher of files signed under this program.

Only official Windows release binaries built from Nomo’s source will qualify for signing. These include the main executable, installer and uninstaller. The portable ZIP will contain the signed executable. Third-party runtimes keep their original signatures. Test builds, externally supplied binaries and personal builds are outside the scope of this policy.

## Privacy and reporting issues

The [privacy policy](/en/privacy/) covers local storage, network requests and data controls. To report a suspicious download or a signature problem, include the version, file name, public download URL and system message in a [GitHub issue](https://github.com/nomo-md/nomo/issues). Remove personal paths, tokens and other sensitive details before posting.
