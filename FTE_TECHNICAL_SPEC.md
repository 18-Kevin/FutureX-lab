# FutureX Trust Engine 3.1

## Experimental adaptive evidence graph

FAEG uses an offline channel-specific logistic readout over typed evidence
nodes, reliability-scaled edges and bounded hashed lexical features. The
first prototype conditions evidence on proximity and observed sender/URL
relationships. It records conflicting evidence and deconstructs the score
into contributions. Fit, early stopping, calibration and decision thresholds
use disjoint campaign groups. Its source-holdout tradeoffs do not support
replacing FTE 3.1.1. Fresh English controls and two-class Hindi and Hinglish
corpora are still needed. A fixed-weight policy ablation found that weak
corroboration accounted for most extra false alarms. The experimental
source-capped and attenuated policies reduced false alarms with measurable
recall losses. A new historical spam source exposed severe domain shift.
The partially pooled calibration experiment uses URL and sender feature
availability to change the mapping from margin to probability, with a
pooled estimate for evidence strata that lack either class.
[Formulation and reproduction](ml/faeg/README.md) · [Results and limits](DETECTION_BENCHMARK.md)


## Message routing and limits

The web service, desktop app and Trust Lens use the same offline JavaScript engine. A pasted RFC-style header block routes to the email model. The website and desktop app also accept an explicit Email selection for body-only pastes. Headerless material in automatic mode uses the SMS and chat path. A recognized email header takes precedence over an SMS selection. Message text is bounded to 20,000 characters before parsing. The message model receives the subject and body. Sender claims and URL evidence are handled separately, without opening links or attachments.

The two released models cover eligible English text only. Text needs at least four whitespace-delimited words and a positive English inference from the lightweight language check. A language hint cannot enable the English model on clearly non-English inputs. Devanagari and common romanized Hindi markers identify some mixed-language text. Hindi, German, Arabic, detected mixed-language text and other unsupported samples use rules only. The interface labels the coverage as limited and the engine never gives a low-risk verdict on that path. This is a coverage boundary. Romanized and multilingual language identification remains incomplete. An automatic replay routed some Hindi- and German-tagged reports to the English model. [Runtime benchmark](DETECTION_BENCHMARK.md#fte-311-runtime-replay)

## Learnable evidence

Three paired experiments compare concept and structure features, hashed word unigrams and bigrams, and a combination of both with character 3–5-grams. Each channel fits its own regularized sparse logistic model using AdaGrad. The word and character blocks have separate hash spaces and normalization. URL and email identities and digit sequences are masked before feature extraction where recognized. Inference uses up to 240 tokens across the start and end of long messages, short bounded subword windows, and a sparse weighted sum. The combined architecture was selected on validation for both channels.

Concepts include pressure, requests for credentials or payment, authority, protective language, and the relationship between proposed action and a link. Existing multilingual lexicons express these features in a common space. URL risk, reply-domain mismatches, and unauthenticated sender claims add independent evidence. The fusion model represents combinations directly so a word string shared by both an account alert and a fraud request need not carry the same weight. A zero-shot concept transfer experiment is recorded for Hindi, German and Arabic. Learned transfer remains outside the released language coverage. [Benchmark](DETECTION_BENCHMARK.md) · [Character subword research](https://aclanthology.org/Q17-1010/)

## Decisions and uncertainty

Each fitted channel has a logistic calibration transform and validation-derived warning threshold. The resulting score measures similarity to dataset labels, and its calibration can drift across sources. The selectable output bands remain 0–25 for low, 26–57 for uncertain and 58–100 for high. Recognized strong local link or sender evidence can produce a high-risk warning independently of a model. Weakly corroborated model predictions face a higher warning threshold with a floor of 0.90. Protective wording alone cannot trigger a learned high-risk warning in the absence of corroborating risk evidence.

English SMS can receive a low result only below the low threshold and without conflicting rule, URL or sender evidence. Email always yields either high or uncertain. Body-only email requires corroboration for a learned high-risk warning. Its confidence label is capped at medium while transfer calibration remains weak. Rules-only results have low evidence confidence. The risk band and suggested actions are advisory. Sender headers are user-supplied, and a displayed authentication claim does not verify the message's origin. The website can add reputation evidence only through its existing explicit consent path. The offline engine uses no network APIs and learns from no user scans.

## Evaluation and distribution

Training, validation, campaign-held-out evaluation and external source or subset evaluation are recorded separately. Connected groups use normalized templates, repeated phrase frames and non-shared linked domains. Conflicting-label duplicates are dropped within sources. Each candidate uses the same partitions, and the export requires no observed split-key overlap. Release checks cover high-risk false alarms and malicious samples that would otherwise receive a reassuring low verdict. The exact historical artifacts are available for research replay and are absent from the production engine's dependency graph.

The shared offline package includes both released weight sets. The desktop engine is about 737 KiB and the compressed extension package about 255 KiB. The runtime allocates each lookup table lazily and uses one channel model per scan. FTE 3.1.1 stores an integer scaled by 100,000 for each exactly representable released weight. Dividing by that scale reconstructs the original JavaScript number before applying the unchanged weighted sum. Models that cannot be reconstructed exactly use a 64-bit lookup table. The allocation is 128 KiB per released channel, reduced from 256 KiB. The archived replay covers 36,275 rows and found zero changes to complete outputs after excluding the engine version. A standalone link assessment and authenticated storage continue through the existing product paths. [Aggregate evaluation and cost](DETECTION_BENCHMARK.md)

## Provenance and intellectual property

Standalone writing-style and media metadata scores were retired after paired controls exposed unreliable provenance signals. The offline maintainer tool verifies embedded C2PA claim signatures, signer trust and asset binding against independently supplied trust anchors. [Audit and verification](PRODUCT_AUDIT.md)

FutureX Lab owns its implementation and documents its training and validation sources. A novelty search, inventorship determination and patentability opinion remain outside this record. Shipped rules and weights are inspectable. Reputation credentials, account administration, private evaluation material and production data belong outside public distributions. [Data attribution](THIRD_PARTY_NOTICES.md) · [Technical disclosure](compliance/FTE_TECHNICAL_DISCLOSURE.md)
