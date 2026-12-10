# Contributing to FutureX Lab

FutureX Lab is proprietary software. The repository is public for transparency
and evaluation; it is not an open-source project. Unsolicited code, model,
dataset or asset contributions are not accepted.

## Before contributing

1. Open an issue describing the change and wait for written approval from the
   repository owner.
2. If invited to contribute, sign the
   [Contributor License Agreement](compliance/CONTRIBUTOR-LICENSE-AGREEMENT.md) or a
   separate written agreement provided by FutureX Lab.
3. Confirm that you own the rights to everything you submit and that no
   employer, client or third party has a conflicting claim.

## Rules for accepted contributions

- Do not submit third-party code, datasets, model weights, fonts, images or
  other assets unless the licence is compatible and recorded in
  [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
- Preserve the three-outcome contract: **No significant risk detected**,
  **Uncertain**, **High risk**. Do not introduce a two-outcome or
  confidence-only verdict.
- Detection changes must include tests and must not let a language model decide
  a verdict. Add benchmark evidence when changing the model or thresholds.
- Do not claim synthetic-media, watermark or authorship detection that has not
  been measured. Disabled capabilities must remain visible in results.
- Keep the shared engine dependency-free and browser-safe; Node-only work
  belongs in the backend or desktop wrapper.
- Never commit credentials, tokens, `.env` files, databases, personal data or
  private keys.
- Run the relevant tests before opening a pull request:

  ```sh
  cd backend && npm test
  cd desktop && npm test
  ```

## Security reports

Do not open a public issue for a vulnerability. Report it privately to the
repository owner through <https://github.com/18-Kevin/FutureX-lab> with steps to
reproduce, affected version and impact. Do not access other people's data,
disrupt the service or publish details before a fix is available.

## Ownership

Accepted contributions are governed by the signed Contributor License
Agreement. If no agreement is signed, no contribution is accepted and no
licence is granted to FutureX Lab. See [`LICENSE`](LICENSE).
