# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Indie founders and makers who need a name for a side project or a startup. They use a public website. They arrive with one sentence about the idea and want to leave with a domain that they can register.

## Product Purpose

Domain Divining suggests domain names for an idea and shows which names are free. A language model generates candidate names in rounds, and the app checks each name with a DNS lookup. The app keeps going until it finds enough available domains.

Success means that the user finds a name they like and that they can buy, in one session.

## Positioning

Two claims together make the product different:

- Only buyable names. The app hides names that are already taken, so the user does not fall in love with a name that is gone.
- Private, with no backend. When the browser can run a model locally, the idea never leaves the machine. If the user adds their own Anthropic API key, the idea can go to a cloud model.

## Operating Context

- The user types one sentence about the idea, chooses the TLDs, and sets a tone (safe, balanced or wild).
- The first run of a local model downloads the model weights. This can take a minute, and the user cannot cancel the download. The browser caches the weights for later visits.
- The user can check a single name that they type, outside of a search.
- Favorites and the last 20 searches stay in localStorage.

## Capabilities and Constraints

- The site is static, with no server and no accounts. All user data stays in the browser. Future work must not add a backend.
- The app selects a model through `local-first-ai`: Chrome Prompt API, WebLLM, transformers.js, or Anthropic with a user key.
- Availability is an estimate. A name with no DNS records (NXDOMAIN) shows as available, but a registered domain with no DNS records also shows as available. The product says so.
- Each TLD shows a rough first-year price.
- Available domains currently link to the Namecheap registration page. The registrar choice is not a brand commitment.
- The current name is "Domain Divining" (page title). The repository is named domain-checker. The final public name is undecided.
- The route `/dogfood` is an internal test page for `local-first-ai`. It is not part of the public product.

## Brand Commitments

None yet. The current look (serif headings, stone colors) is a default placeholder. It is not a chosen direction, and a redesign can replace it.

## Evidence on Hand

- The product copy in `src/routes/+page.svelte`, including the hero line "Names you can actually buy."
- `src/assets/hero.png`, `static/favicon.svg`, `static/icons.svg`.
- Prompt eval results in `evals/`.

There are no testimonials, no user counts, no press and no registrar partnership. Future work must not invent them.

## Product Principles

1. Show only what the user can act on. A taken name is noise.
2. Keep the idea private by default. If data leaves the machine, say so clearly.
3. Be honest about limits: estimated availability, rough prices, and slow first model downloads.
4. Give the user control over how far the names move away from the idea.

## Accessibility & Inclusion

WCAG 2.2 AA is a requirement. The full flow must work with a keyboard and with a screen reader, including search progress, results and model download status.
