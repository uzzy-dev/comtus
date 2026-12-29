# Optional notebook trial

The web trial is off by default. It spends hosted model credits only after a student presses the dedicated trial button in notebook chat. Students without a connected model can request a summary with three practice questions or submit their own question. Regular chat, paid passes and desktop models retain their existing routes.

## Before enabling

1. Confirm the hosted credentials, model access, provider pricing and spending ceiling. The trial uses the existing `ANTHROPIC_HOSTED_KEY`, `PASS_SIGNING_SECRET`, `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. The account and optional `HOSTED_MODELS` allowlist must support `claude-sonnet-5-5`. Keep the Redis counters durable and protected from eviction. Verify that only a trusted edge can set `x-real-ip`.
2. Set the server-only `TRIAL_BUDGET_CENTS` to an approved positive integer. Set `VITE_STUDY_TRIAL=1` at build time to show the web control. Only the server controls spending. Remove the server budget to stop new admissions immediately. `HOSTED_PROXY_OFF=1` also pauses paid traffic.
3. Check one approved preview session with a fresh browser, a small source and an invite link. Confirm the response, citation navigation, refusal at the limit, Redis counters and provider usage before any production rollout.

## Limits and privacy

- Each admitted attempt reserves 10 US cents permanently, including interruptions, provider errors and bonus attempts. A 100-cent campaign admits at most 10 attempts in total. There is no daily campaign reset. Raising the budget increases the cumulative ceiling. The proxy accepts at most 32 KiB of JSON and builds a text-only request capped at 640 output tokens. The reservation relies on the checked-in model rates and conservative input bound. Maintain a separate provider spending limit.
- The browser generates a random local identifier. The server uses keyed fingerprints for the browser and network. Each browser gets three attempts plus at most two bonus attempts. Each network gets six attempts per 24 hours from its first attempt. These are anonymous limits. They cannot prove a person's identity, and a shared network can affect eligibility.
- Only the current question and up to four locally selected text excerpts reach Claude. The trial excludes notebook names, conversation history, files, model credentials and web search. The local notebook stores questions and replies. Redis stores counters and pseudonymous participation records for the campaign. It receives no study text.
- An invite links to the desk with a public referral code. It grants no access to a notebook. First successful use from a new browser on a new network can reward its inviter with one extra attempt. Each network can qualify once. Unavailable reward tracking is reported separately from a successful answer.
