# Private repository readiness checklist

FutureX Lab is currently developed in a repository that may be public. The
detection engine, model, rules and evidence aggregation are commercially
sensitive. This checklist prepares a controlled move to a private repository.

**Do not change repository visibility without explicit owner approval.** This
document is preparation only. Switching visibility does not revoke copies,
forks, clones or archives that already exist.

## 0. Approval gate

- [ ] Repository owner records written approval, the reason and the target
  date.
- [ ] Confirm the GitHub account/plan supports the required private
  collaborators and Actions minutes.
- [ ] Decide what remains public: marketing site, legal pages, benchmarks,
  extension listing, security contact. Do not publish detection internals
  casually.
- [ ] Notify collaborators and set a freeze on public pushes during the change.

## 1. Secret and history audit

Run before changing visibility:

```sh
git log --all --name-only --pretty=format: | sort -u
git log --all -p -- .env "*.pem" "*.pfx" "*.p12" | head
```

- [ ] Confirm no `.env`, `FUTURTEX KEYS.txt`, database, SMTP password, JWT
  secret, API key, token or private key is tracked in any branch or tag.
- [ ] Check all remote branches, not just `main`.
- [ ] Run a dedicated scanner if available (gitleaks, trufflehog or GitHub
  secret scanning) over the full history.
- [ ] Rotate any credential that was ever exposed, even if the commit was later
  removed.
- [ ] Review GitHub Actions logs and artifacts for leaked values.
- [ ] Confirm `.gitignore` still covers `backend/.env`, local databases,
  `ml/data/`, `dist/`, `desktop/release/` and `desktop/node_modules/`.

## 2. Ownership and licensing

- [ ] `LICENSE`, `NOTICE`, `TRADEMARKS.md`, `THIRD_PARTY_NOTICES.md` and
  `CONTRIBUTING.md` are present on the default branch.
- [ ] Every contributor has signed a CLA or written assignment.
- [ ] No third-party code, dataset, model or asset is unaccounted for.
- [ ] `node scripts/license-audit.mjs` passes.
- [ ] The repository owner has approved the proprietary terms with counsel.
- [ ] Decide whether to add copyright headers to remaining historical files.

## 3. Repository settings review

- [ ] Require two-factor authentication for the owner and collaborators.
- [ ] Restrict who can change visibility, force-push or delete branches.
- [ ] Enable branch protection on `main`: pull request, review, status checks,
  no force push, no deletion.
- [ ] Enable secret scanning and Dependabot alerts (where the plan allows).
- [ ] Review deploy keys, GitHub Apps, webhooks and personal access tokens.
- [ ] Remove unused collaborators and stale branches.
- [ ] Review Actions secrets and environments; rotate anything uncertain.
- [ ] Confirm issue/PR templates do not ask for sensitive data.

## 4. Change visibility (owner action only)

GitHub: repository → **Settings** → **General** → **Danger Zone** → **Change
repository visibility** → **Make private**. Type the repository name to
confirm. This is an owner-only action.

- [ ] Change visibility.
- [ ] Verify anonymous access is denied: `git ls-remote` without credentials
  should fail or require auth.
- [ ] Verify the live deployment still builds from the private repository.
- [ ] Verify GitHub Pages/CI integrations that need public access are updated.
- [ ] Update local remotes and collaborator instructions.
- [ ] Record the change in `DEVELOPMENT_STATUS.md` without secrets.

## 5. Post-change protection

- [ ] Keep distributing compiled extension and desktop artifacts, not the
  private source.
- [ ] Add a proprietary notice to installers and store listings.
- [ ] Monitor forks, mirrors and package registries for copies.
- [ ] Consider DMCA/takedown or legal action for unauthorized redistribution;
  consult counsel.
- [ ] Revisit whether benchmark code and model weights need a separate private
  repository or release process.
- [ ] Repeat the secret and dependency audit before every public release.

## 6. What private visibility cannot fix

- It cannot recall clones, forks, screenshots, caches or archives.
- It does not automatically revoke licences already granted.
- It does not replace trademark registration or a licence review.
- It does not make the hosted service's Terms or Privacy Policy compliant.

Keep the public product surfaces (site, store listings, support) separate from
the proprietary implementation. Do not publish detection thresholds, model
weights or rule internals in marketing material.
