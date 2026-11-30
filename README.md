# VyaparVoice — Fresh build

A standalone VyaparVoice project. This codebase is separate from any other VyaparVoice repository.

## Stage 4: safe customer matching and duplicate-account repair

- Voice customer names are matched to canonical customer records using exact names, saved aliases and unique first-name matches.
- A first name that matches multiple customers is treated as ambiguous; the app does not guess.
- Voice drafts for unknown or ambiguous customers are not created. The user is asked to add or resolve the customer first.
- Customer confirmation no longer silently creates a new account when the voice customer cannot be resolved.
- Duplicate customer accounts can be merged into a chosen canonical record. All linked posted, pending and voided transactions move to the target; opening balances are combined; the source name is retained as an alias; and a merge event is written to the audit log.
- The merge keeps transaction history but removes the duplicate customer profile. Make a copy of the local data folder before merging accounts.

## Stage 3: multilingual voice AI integration

- User-started microphone recording with a visible recording state and Stop control.
- Short audio clips (automatically stopped after 20 seconds) are sent to the local backend.
- Sarvam Saaras v4 speech-to-text in code-mixed mode, with automatic language detection.
- Sarvam chat completion extracts transaction type, account name, amount, description, confidence and missing fields.
- Hindi, Kannada, English and code-mixed speech are supported by the provider model family; actual recognition quality depends on audio, accent and background noise.
- Voice results become pending drafts only. They never post into customer balances until the shop owner confirms them.
- Unclear statements or missing amount/account details are not saved as transactions.
- Pending credit/payment drafts must resolve to an existing customer before confirmation; unmatched or ambiguous names are held for clarification.
- API key remains server-side in `.env`; it is never sent to the browser.

## Current architecture

- Frontend: React + TypeScript + Vite.
- API: Express on Node.js.
- Local development persistence: atomic JSON file in `data/vyaparvoice.local.json`.
- Accounting core: integer paise calculations, customer ledger, posted/pending/void states, audit log and idempotency key handling.
- Voice providers: Sarvam Saaras v4 (speech-to-text) and Sarvam chat completion (structured transaction interpretation).

## Requirements

- Node.js 20.19+
- npm
- A Sarvam API key for live transcription and AI interpretation. Provider pricing/credits and account requirements are controlled by Sarvam and can change.

## Install

```powershell
npm.cmd install
```

## Configure Sarvam AI

1. Copy `.env.example` to a new file named `.env` in the project root.
2. Put your Sarvam API key after `SARVAM_API_KEY=` in `.env`. Keep the key private.
3. Do not paste the key into the frontend, source files, screenshots, chat messages, or GitHub. `.env` is ignored by Git.
4. Restart the backend after saving `.env`.

Example `.env` values (replace only the blank API key locally):

```dotenv
PORT=4100
CORS_ORIGIN=http://localhost:5173
VV_DATA_DIR=./data
SARVAM_API_KEY=
SARVAM_STT_MODEL=saaras:v4
SARVAM_STT_MODE=codemix
SARVAM_CHAT_MODEL=sarvam-105b-conversations
```

## Run the backend

Terminal 1:

```powershell
npm.cmd run server
```

The API listens on `http://localhost:4100`.

## Run the frontend

Terminal 2:

```powershell
npm.cmd run dev
```

Open `http://localhost:5173`.

## Verify

```powershell
npm.cmd test
npm.cmd run build
```

- API health: `http://localhost:4100/api/health`
- Voice setup status: `http://localhost:4100/api/voice/status`

The voice status endpoint should report `configured: true` after a valid key is loaded. The dashboard should then show `AI ready`.

## Test the voice workflow

1. Open the dashboard in the latest Chrome on `localhost`.
2. Tap **Start speaking** and allow microphone access.
3. Say one short transaction, such as `Ramesh ka 500 udhaar likh do`.
4. Tap **Stop recording** (or wait for the 20-second recording limit).
5. Review the transcript, language and confidence, then check the Transactions page for a pending draft.
6. Confirm the draft only after checking the name, amount and transaction type.

The REST transcription integration is designed for short clips under 30 seconds. The UI intentionally caps recordings at 20 seconds. Longer continuous speech will need a separate streaming integration.

## Data and privacy boundaries

- Browser audio is recorded only after the shop owner explicitly starts a session. No ambient or hidden listening is enabled.
- Audio is sent to Sarvam AI for transcription. This app does not save the raw audio to its local transaction JSON file. Review the provider's current privacy and data terms before using sensitive shop conversations.
- The transcript and resulting pending transaction draft are saved in the local development store.
- This local JSON store is not production multi-user storage. Do not put real customer financial data into this build.

## Not production-ready yet

- No user authentication, tenant isolation, production database, RLS policies or cloud backup.
- No robust multi-device sync or offline mutation queue.
- No Android foreground microphone service / native Android app. Voice capture is a foreground browser recording session only.
- No real-time streaming transcription; clips are uploaded after Stop.
- No GST, inventory, payments, bank or external accounting integrations.
- No independent accountant review or production security audit.

Before handling real shop accounts, add secure authentication, tenant-scoped database policies, encrypted transport/storage, backups, audit and privacy review, operational monitoring and thorough testing. Never expose a Supabase service-role key in browser code.

## Repairing duplicate customer accounts

1. Make a backup copy of the `data` folder before merging.
2. Open **Customers** and click **Merge** on the duplicate profile (the account being removed).
3. Choose the canonical customer account to keep, review the names, and confirm the merge.
4. The duplicate's opening balance and all its transaction rows (including voided rows) are moved to the canonical account. The duplicate name is retained as an alias, and the merge is recorded in the audit log.
5. Reopen the canonical customer's ledger and verify the recalculated balance.

Voice credit/payment drafts now require a unique match to an existing customer. Unique first-name matches are canonicalized to the saved full name; ambiguous or unmatched names are not saved as transaction drafts. This prevents the app from silently creating a second customer from a spoken first name.
