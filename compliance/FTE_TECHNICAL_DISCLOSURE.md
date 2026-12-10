# FutureX Trust Engine technical disclosure

Prepared for qualified IP review on 2026-12-10. This record describes the
implemented system, supporting experiments, and distribution boundaries.

## Engineering problem

Phishing and scam triage must detect independently corroborated indicators
while limiting false alarms and false reassurance. The same result needs
to work in a web service, a desktop app and a browser extension with varied
network access and incomplete evidence.

## Implemented method

1. Partition a pasted message into subject, body and recognized sender
   fields. Score sender, link and language evidence separately. The sender
   analysis treats authentication text inside a paste as a claim.
2. Build channel-specific feature vectors from masked word and subword
   patterns, context near payment or credential requests, and supporting
   sender and URL signals. Fit and calibrate a model for each supported
   channel using campaign-separated evaluation.
3. Combine learned and deterministic evidence. Corroboration adjusts the
   high-risk threshold. Weak, conflicting, or unsupported evidence can
   yield the explicit **Uncertain** verdict. Strong local evidence can
   independently warn. Optional reputation evidence can escalate a result.
4. Report the result, source evidence, coverage and protective actions.
   The assistant reads the saved result and keeps the analyzer's verdict.
   The shared package performs local inference across all three surfaces.

The repository records the grouped classifier and fusion experiments in
`922dffc`, and the SMS and email channel models in `9799020`. The runtime
patch further preserves the original calibrated inputs while storing each
eligible channel table in half the memory. [Technical specification](../FTE_TECHNICAL_SPEC.md) · [Benchmarks](../DETECTION_BENCHMARK.md)

## Evidence and limitations

Compare the word-only, concept-only and combined experiments on the same
recorded partitions. Preserve the source licenses and run metadata. The
likelihood estimate can drift across sources, and the confidence label
describes available evidence. English SMS and email results require broader
external validation. Hindi, German, Arabic and mixed-language detection
remain limited.

## Distribution and review

The browser extension and desktop bundle necessarily expose inspectable
offline model artifacts and rules. Production credentials, account data,
provider integrations and private evaluation inputs belong in controlled
server or operator environments. The public repository already contains
source and release history.

Before a filing or commercial release, a qualified reviewer should check
earliest public disclosure dates, provenance and attribution, contributor
records, third-party rights, novelty and jurisdiction-specific requirements.
Repository visibility is an owner decision. [Licensing audit](LICENSING_AUDIT.md) · [Private repository checklist](PRIVATE_REPOSITORY_CHECKLIST.md)
