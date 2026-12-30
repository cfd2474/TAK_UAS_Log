# Releasing a version

For the maintainer. Updaters only accept a release whose tag is signed with a trusted SSH key, so the last step needs the owner of that key.

1. Raise the number: `node scripts/version.mjs next patch` (or `minor`, `major`).
2. Add a section for it at the top of [release-notes.md](release-notes.md).
3. Update the [manual](manual.md), which is part of the app. If a page it shows looks different now, take [its pictures](#pictures-of-the-manual) again.
4. Run `node scripts/version.mjs check --before-tag`, then commit everything together.
5. Sign the tag and push it with the commit:

   ```bash
   git -c gpg.format=ssh -c user.signingkey=/path/to/release-key tag -s v1.2.3 -m "TAK UAS Log 1.2.3"
   git push --atomic origin main v1.2.3
   ```

   The key can be the private key file, or its `.pub` file when the private key is held by an SSH agent.

   On Windows, Git's own `ssh-keygen` cannot reach the Windows SSH agent. Add `-c gpg.ssh.program=C:/Windows/System32/OpenSSH/ssh-keygen.exe` before `tag`, and load the key first with `ssh-add`. Otherwise the command waits for a passphrase without saying so.

GitHub then checks the numbers and the signature, builds the image for Intel/AMD and ARM, signs a statement of where it was built, checks that anyone can download and verify it, and publishes the GitHub Release last. This takes about 20 minutes.

To verify an image yourself (needs the GitHub CLI):

```bash
gh attestation verify oci://ghcr.io/cfd2474/open-dronelog:1.2.3 --bundle-from-oci \
  --repo cfd2474/TAK_UAS_Log --signer-workflow cfd2474/TAK_UAS_Log/.github/workflows/release.yml \
  --source-ref refs/tags/v1.2.3
```

Updaters check the name of the repository and of `release.yml`. Tell their maintainers before changing either.

- **Nothing starts after the push:** open the **Actions** tab of the repository and enable workflows. GitHub turns them off in new forks. Then choose **Release > Run workflow** and select the tag.
- **The run fails halfway:** run it again the same way. A version that was published once is not changed: fix the problem in a new version.

## Pictures of the manual

They show made-up flights only. Never take them from a server with real ones. You need Node.js and Chrome, and an empty test server that runs the new version:

```bash
node scripts/manual/demo-data.mjs http://127.0.0.1:3080
node scripts/manual/screenshots.mjs http://127.0.0.1:3080
```

The first script adds the flights, and refuses a server that has any. The second writes all pictures to `docs/images`; add names such as `alerts pilots` to take only those. [shots.mjs](../scripts/manual/shots.mjs) lists the pictures. If Chrome is installed elsewhere, set `CHROME` to its path. Look at every new picture before you commit it.
