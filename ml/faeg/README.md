# FutureX Adaptive Evidence Graph

FAEG is an offline research implementation for English SMS and email.
It shares FutureX evidence extraction and contains no production model
registration. Keep FTE 3.1.1 in all shipped products.

## Model

For a message, node i records value xᵢ in [0, 1] and a fixed design weight
rᵢ in [0, 1]. Nodes describe sensitive requests, pressure, protective wording,
URL structure, reported sender conflict and the presence of a sender header.
Use the maximum detected weight per request or pressure category before
pooling categories. Repeated cues in one category have bounded influence.
A pasted authentication pass has no protective node value.

Each edge (i, j) has an observed gate gᵢⱼ in [0, 1]. Its feature is
gᵢⱼxᵢxⱼ√(rᵢrⱼ). Gates distinguish same-clause pressure, nearby protective
wording and a sender/link domain difference. Cross-source edges also couple
the request with URL structural risk or sender conflict. Co-occurrence alone
never proves trust or malicious intent. The graph identifies whether the
bounded clause pass could run. Omitted observations contribute zero.

Fit a separate logistic readout per channel with the existing optimizer:

```text
z = b + w_lex · h(text) + Σᵢ wᵢ rᵢxᵢ + Σᵢⱼ uᵢⱼ gᵢⱼxᵢxⱼ√(rᵢrⱼ) + w_context I(context ran)
p = sigmoid(a z + c)
```

The lexical block h uses hashed words, word pairs and character n-grams.
Hashed words alone, lexical subwords and lexical subwords with additive nodes
are ablations sharing the optimizer, language gate and decision policy.
The compound edge features change with the observed message context. The
learner estimates their signed readout weights by channel. The design weights
are fixed heuristics and carry no statistical calibration. Fit slope a and
intercept c on a separate calibration fold after packing weights to Float32.
Choose alert and reassurance thresholds on a distinct decision fold. The email
experiment suppresses low-risk verdicts, preserving the shipped scope for that
channel. Sum the signed graph contributions and the aggregate lexical
contribution with the intercept to reconstruct the raw margin. Contributions
explain the calculation and do not establish causality.

After bounded text and URL parsing, constant-time lookup for each of K nonzero
lexical features and pooling of V nodes and E edges take O(K + V + E) time
and O(K + V + E) working space. Tables are shared per model and take O(D)
space for D stored coefficients. The prototype outputs aggregate evidence
identifiers without text or domain values, uses no network and saves no user data.

Related methods include factor graphs, lexical spam and sentiment baselines,
and post-hoc probability calibration. NIST's reader-facing phishing scale
informs cue grouping. The local graph schema and gate design are the FutureX
implementation under evaluation. [Factor graphs](https://doi.org/10.1109/18.910572) · [Text baselines](https://aclanthology.org/P12-2018/) · [Subword representations](https://aclanthology.org/E17-2068/) · [Calibration](https://proceedings.mlr.press/v70/guo17a.html) · [NIST Phish Scale](https://www.nist.gov/publications/nist-phish-scale-user-guide)

## Reproduce

Prepare the licensed, pinned source files outside Git with
[`ml/reliability-data.py`](../reliability-data.py). Run using Node 24.

```sh
node --test ml/faeg/evidence.test.mjs
node ml/faeg/benchmark.mjs /private/path/examples.jsonl > /private/path/faeg-report.json
```

The experiment uses connected components of campaign and normalized text
keys. Groups that intersect the source holdout are excluded from all other
folds. Non-holdout groups hash into separate fit, early stop, calibration,
decision and grouped test folds. Disagreements on duplicated normalized labels
are excluded within a fold. The machine-readable report records the input hash,
fold counts, errors, coverage, Brier score, calibration error, memory and warmed
in-process latency. The benchmark reports aggregates only. [Experiment results](../reports/faeg-1.json) · [Dataset attribution](../../THIRD_PARTY_NOTICES.md)

## Scope

The new fit is split by campaign, but the source holdouts were used in earlier
FTE experiments and cannot establish prospective superiority. Source-tagged
Hindi, German and Arabic rows available here contain positive reports only.
There is no independent two-class Hinglish evaluation. Keep all four out of
learned FAEG coverage claims. The first implementation uses URL structure and
pasted sender evidence rather than fetching sites or verifying sender headers.
Website observations, trustworthy header provenance and current matched
control traffic need independently labeled evaluation before entering
decisions. [Benchmark limitations](../../DETECTION_BENCHMARK.md)

## Decision policy ablation

The policy study holds the graph fit fixed. It compares the original policy,
FTE's corroboration guard at the same cutoffs, threshold selection capped
separately on each adequately represented benign source, and an adaptive
margin that is shrunk when URL and sender evidence are weak. For the adaptive
arm, compute `z′ = z × (2 + I[structured URL risk] + I[sender conflict]) / 4`
before fitting a separate two-parameter calibrator. Wording and clause
features are deliberately treated as overlapping. Both extra weights are
heuristics and do not imply that the evidence sources are independent.

Fit the cutoffs on the campaign-separated decision fold. Apply the empirical
false-alarm cap to the overall fold and to each benign source with at least
15 controls. Group scenario splits by collector. The original scores and
fixed-cutoff arm isolate the effect of the guard. The wider retrospective
benchmarks show a false-alarm reduction accompanied by additional misses.
[Results](../../DETECTION_BENCHMARK.md)

The partially pooled calibration arms fit separate affine logits for two
evidence splits. One uses structured URL risk or sender conflict. The other
uses the availability of a parsed URL or sender header. A header or URL
presence is an observation about available features. Authentication and
safety still require their own evidence.

For a stratum with `n₀` benign and `n₁` malicious calibration observations,
compute `n_eff = 4n₀n₁ / (n₀ + n₁)` and `w = n_eff / (n_eff + 50)`. Blend
the new slope and intercept with the pooled parameters using weight `w`.
Use the pooled parameters if either class is absent. The fixed shrinkage
constant limits sparse-stratum estimates. Calibration uses the original
calibration fold, and the source-capped warning thresholds use the decision
fold. Runtime scoring adds one Boolean lookup and selects one affine transform.

```sh
node ml/faeg/policy-study.mjs /private/path/examples.jsonl
node ml/faeg/policy-study.mjs /private/path/examples-with-ceas.jsonl ceas08
```

To add the independent historical spam stress test, pass the pinned file
`--ceas-holdout CEAS_08.csv` to the existing preparation command. Then
run the policy study on that combined input. Both the original FAEG
benchmark and the release benchmark reject the extra source as a training
input. The policy study holds it aside automatically. The CEAS labels
describe historical spam rather than adjudicated contemporary phishing.
[Corpus license](https://zenodo.org/records/8339691)

## Arabic research

Use the pinned Arabic CSV already described in the detection benchmark
and the existing prepared corpus for the held-out IMC Arabic reports.

```sh
node ml/faeg/arabic-study.mjs /private/path/ARA_SMS_Dataset_Final.csv /private/path/examples.jsonl
```

This experiment compares words, character subwords and graph features
with the same Arabic folding and group-separated splits. Thresholds meet
an empirical false-alarm and false-reassurance budget on the decision
fold. The historical score does not generalize reliably to the separately
collected scam reports. The script outputs metrics; it does not produce a
shippable Arabic model. [Benchmark](../../DETECTION_BENCHMARK.md)
