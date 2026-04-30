# Eval suite

Promptfoo-based regression tests for the domain-name generator.

## What it grades

For each (idea × provider × prompt-style), the grader reports three scores:

- **validity** — number of well-formed domains parsed from the model output (after `parseNamesJson` shape filters).
- **relevance** — % of parsed names that pass the topic-relevance gate (`isRelevant`). This is the same gate `generateRound` uses in production, so a high relevance score here means the gate is happy.
- **uniqueness** — % of unique domains in the parsed set.

Per-bucket floors:

| bucket     | min valid | min relevance |
|-----------:|----------:|--------------:|
| good       | 6         | 60%           |
| borderline | 4         | 40%           |
| bad        | 0         | 0%            |

Composite score weights relevance 0.6 / validity 0.25 / uniqueness 0.15.

## Run

```bash
# Cloud eval against Anthropic (needs ANTHROPIC_API_KEY in env)
bun run eval

# Subset for fast iteration
bun run eval -- --filter-first-n 3
bun run eval -- --filter-pattern 'pdf'

# Smoke run with no API (echo provider; everything fails grader, useful for
# verifying prompt rendering only)
bun run eval -- -r echo --filter-first-n 1

# Local models via ollama (uncomment ollama providers in
# promptfooconfig.yaml first; needs `ollama serve` running and the models
# pulled, e.g. `ollama pull llama3.2:1b`)
bun run eval -- --filter-providers ollama
```

## View results

```bash
bun run eval:view   # opens the promptfoo UI in browser
```

Latest JSON dump lives at `evals/results/latest.json` (gitignored).

## Baseline

Commit a known-good run as `evals/results/baseline.json` to track regressions:

```bash
bun run eval -- --output evals/results/baseline.json
```

The `.gitignore` keeps `latest.json` out but lets `baseline.json` through.

## Layout

```
evals/
├── promptfooconfig.yaml       # main config (providers, tests, assertions)
├── prompts/
│   ├── local.ts               # wraps buildLocalPrompt from src/lib/names
│   └── cloud.ts               # wraps buildCloudPrompt
├── assertions/
│   └── grade.ts               # custom grader: relevance/validity/uniqueness
├── datasets/
│   └── ideas.yaml             # 15 ideas across good/borderline/bad
└── results/
    └── latest.json            # most recent run (gitignored)
```

## Adding a new test idea

Append to `evals/datasets/ideas.yaml`:

```yaml
- description: short description for the table
  vars:
    idea: "your full idea text here"
    bucket: good   # or borderline / bad
```

## Adjusting acceptability bars

Edit the `RELEVANCE_FLOOR` and `MIN_VALID_NAMES` maps in `evals/assertions/grade.ts`.

## Why these specific assertions

The relevance gate (`isRelevant` in `src/lib/names.ts`) is the live filter that drops off-topic candidates before the user sees them. The eval's relevance score measures the gate's *workload* — how much it has to throw away. A model+prompt combo that scores 90% relevance is producing mostly-on-topic names; one that scores 30% is making the gate do all the work and leaving few survivors.

Track this number across prompt revisions to know whether you're improving the *generator* or just relying on the *filter*.
