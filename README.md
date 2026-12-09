# Kazi

*Kazi* is Swahili for "work". That's the whole idea: the agents do the work of a job search,
and I make the decisions.

Kazi finds jobs that match my profile, writes a resume and cover letter for each one, fills
in the application in a real browser, and then watches my inbox to see what came back.
Anything it can't or shouldn't submit lands in a queue for me, with the link and the
documents ready to go.

It all runs on my own machine. My documents, the database and my mailbox password never
leave it. The only thing that goes out is what the AI provider needs to see to do its job,
and you pick the provider: a Claude Code login, an Anthropic API key, or anything that
speaks the OpenAI API.

> **Read this first.** Kazi sends real applications with your name on them. I've only
> tested automatic submission against local practice forms, not live employer sites, so
> leave it on manual approval (the default) and read the first few applications properly
> before you trust it. What gets sent is on you, and so is respecting each site's terms.

## What you need

- Node.js 22.18 or newer. The server runs TypeScript directly and uses `node:sqlite`, so
  older versions won't start.
- pnpm
- Google Chrome. It renders the PDFs and it's the browser the Applier drives. If you'd
  rather use another Chromium browser, set `KAZI_BROWSER_CHANNEL` (for example `msedge`).
- One AI provider. More on that [below](#ai-providers).

## Running it

```sh
cp .env.example .env   # then pick a provider in it
pnpm install
pnpm start             # builds the dashboard and serves it at http://localhost:4600
```

When I'm working on it I use `pnpm dev` instead, which runs the API on port 4600 with
restart-on-change and the Vite dev server on 4601.

### With Docker

If you'd rather not install Node, pnpm and Chrome, run it in Docker instead:

```sh
cp .env.example .env   # set KAZI_PROVIDER and your API key
docker compose up -d --build
```

Each release also publishes a prebuilt image (amd64 and arm64), so you can skip the build:

```sh
docker run -d --name kazi -p 127.0.0.1:4600:4600 --shm-size 1g --env-file .env \
  -v "$PWD/data:/kazi/data" -v "$PWD/docs:/kazi/docs" ghcr.io/joelovien/kazi:latest
```

The dashboard is at http://localhost:4600, and only your own machine can reach it. Your
database lives in `data/` and your source resumes go in `docs/`, the same folders a normal
install uses, so you can switch between the two.

A few differences from running it directly:

- `claude-code` isn't available in the container, so use `anthropic` or `openai`. The
  image defaults to `anthropic`.
- The Applier's browser runs headless (Playwright's Chromium), so you can't watch it fill
  in a form. Jobs it can't finish still land in Needs you as usual.
- On Linux, the container runs as uid 1000. If `data/` or `docs/` belong to another user,
  `chown` them first.

One thing that might surprise you: `pnpm install` points git at `.githooks/`, and the
`pre-push` hook there refuses direct pushes to `main`. Push a branch and open a pull request.

## First-time setup

1. **AI provider.** Set it in `.env`, then hit Settings → Check AI provider to make sure it
   answers.
2. **Profile.** Drop your resumes and cover letters into `docs/`, then go to Profile →
   Documents → Build profile. The master profile it produces is the only source of facts
   the agents are allowed to use, so read it once and fix anything it got wrong.
3. **Preferences and screening answers** (also under Profile). Locations, work
   authorization and salary feed the fit score. The screening answers are what the agent
   may type into application forms. If a form asks something you haven't answered, it
   stops and asks you. It never guesses.

   There's also a **Never mention** list for past employers or projects you want left out.
   Saving it strips them from the master profile, a rebuild skips them, and any draft that
   names one gets rejected.
4. **Email** (optional). Create a Google app password at
   https://myaccount.google.com/apppasswords (you need 2-Step Verification on), put it in
   `.env` as `GMAIL_USER` and `GMAIL_APP_PASSWORD`, and restart. The mailbox is opened
   read-only. Not on Gmail? Set `IMAP_HOST` (and `IMAP_PORT` if it isn't 993) and put that
   account's address and password in the same two variables.
5. **Companies** (optional). Settings → Company watchlist. Paste a Greenhouse, Lever or
   Ashby job-board link, or let the agent suggest some.

## AI providers

`KAZI_PROVIDER` in `.env` decides who does the thinking. Model names go under Settings →
Models, spelled the way your provider spells them.

| `KAZI_PROVIDER` | What it needs | Model names | Good to know |
|---|---|---|---|
| `claude-code` (default) | The [Claude Code](https://claude.com/claude-code) CLI, signed in. `CLAUDE_CONFIG_DIR` picks a login other than the default. | `opus`, `sonnet`, `haiku`, `fable` | Runs on your Claude subscription. No API key. |
| `anthropic` | `ANTHROPIC_API_KEY` | The same short names, or a full id like `claude-opus-5-5` | Billed per token. |
| `openai` | `OPENAI_API_KEY`, plus `OPENAI_BASE_URL` if it isn't OpenAI itself | Whatever your provider calls them | OpenAI, OpenRouter, Gemini, Groq, Mistral, Ollama, LM Studio, or any other server with a chat completions API and function calling. |

A few honest notes if you move off the default:

- **Don't cheap out on the main model.** It writes and fact-checks your documents and has
  to get through long application forms without losing the plot. Small local models
  usually fail the review loop or get stuck halfway down a form. The bulk model, which
  only scores fit and sorts email, can be a cheaper one.
- **Company suggestions need web search**, and that only exists on `claude-code` and
  `anthropic`. On `openai` you add company boards by link instead.
- **The default model names are Claude's.** On `openai`, set both model names under
  Settings → Models before your first run or nothing will work.
- **Where it stands.** I run Kazi on `claude-code` myself, so that path has seen the most
  use. The two API-key paths pass their tests against stub servers, but I haven't put real
  mileage on them against the live APIs yet. If one breaks for you, open an issue.

Whichever you choose, the browser the Applier drives never gets your provider key or your
mailbox password, and it can only use a short allow-list of browser actions.

## How it works

| Stage | Agent | What happens |
|---|---|---|
| Find jobs | Scout | Pulls postings from the company boards you watch, plus Remotive, Remote OK, Himalayas, Jobicy and HN Who is hiring. Scores each one 0–100 for fit, taking location eligibility and dealbreakers into account. |
| Prepare | Writer + Reviewer | The Writer drafts a resume and cover letter from the master profile and nothing else. The Reviewer fact-checks and scores it. Up to three rounds. |
| Approve | you | Applications wait under Approvals. You can loosen this under Settings → Autonomy. |
| Submit | Applier | Fills in and submits the form in Chrome, and saves a screenshot of the confirmation. |
| Track | Tracker | Reads application emails and updates each status. |
| Learn | Analyst | Once five applications have a decided outcome, it writes down lessons with the evidence for each. Those lessons feed back into the Scout, Writer and Reviewer. |

## When it hands an application back to you

The Applier stops and moves the job to **Needs you** when it runs into:

- a CAPTCHA
- a login or account-creation wall
- a site that doesn't allow automated applications (LinkedIn, Indeed and the like are never
  even attempted)
- an application that goes by email
- a posting that asks for no AI or automation
- a required question it has no truthful answer for

It doesn't try to get around any of these. Questions it couldn't answer are added to your
screening answers, so you can fill them in and retry.

## Where things live

- `data/kazi.db`: everything Kazi knows (SQLite)
- `data/applications/<job id>/`: the PDFs and confirmation screenshot for each application
- `data/browser-profile/`: the Chrome profile the Applier uses
- `docs/`: your source resumes and cover letters
- `.env`: provider settings and mailbox credentials

`data/`, `docs/` and `.env` are in `.gitignore` for a reason. They hold your resume, your
applications and your credentials, so keep them out of any fork or pull request.

## Extending it

I tried to keep the two things people are most likely to add easy to add:

- **A job source.** In `src/server/sources.ts`, write a function that returns `RawJob[]`
  and add it to `AGGREGATORS` (a board you can search) or `BOARD_FETCHERS` (a company's
  applicant tracking system). A new board also needs its on/off switch: a key in `sources`
  in `src/shared/types.ts`, a default in `src/server/store.ts`, and a row on the Settings
  page.
- **An AI provider.** In `src/server/providers/`, implement `Provider` (a single `run`
  function that returns the structured result) and register it in `src/server/llm.ts`.

Pull requests are welcome. If it's a big change, open an issue first so we can talk it
through.

## Tests

```sh
pnpm test         # unit tests for the deterministic logic and the API guards
pnpm typecheck
```

## License

MIT. See [LICENSE](LICENSE).
