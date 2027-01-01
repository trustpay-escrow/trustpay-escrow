# TrustPay Escrow 🛡️

[![CI Pipeline](https://github.com/trustpay-escrow/trustpay-escrow/actions/workflows/ci.yml/badge.svg)](https://github.com/trustpay-escrow/trustpay-escrow/actions/workflows/ci.yml)
[![Stellar Hacks: Full Orbit](https://img.shields.io/badge/Stellar%20Hacks-Full%20Orbit%20'26-blue.svg)](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail)
[![Stellar Soroban](https://img.shields.io/badge/Stellar-Soroban%20Testnet%20Live-purple.svg)](https://stellar.expert/explorer/testnet/contract/CBXZUITX6YQHHUD3YX7I7KP2L5M4GOOOGTMEYLCIKK2MUEMVCQOPXBLA)
[![Rust](https://img.shields.io/badge/Rust-wasm32v1--none-orange.svg)](contracts/trustpay-escrow/src/lib.rs)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-black.svg)](frontend/package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

**Non-custodial Stellar Soroban milestone escrow, collaborative team splits, DAO treasury compatibility, decentralized arbiter staking, and Blend yield routing for global freelance & B2B settlement.**

[🎥 Watch 2-Min Demo](https://youtu.be/Ljge1WWzxjs?si=YYJ7fqwoj8YTlCrO) | [🚀 How to Run](#how-to-run) | [🔗 Live Testnet Proof](#live-stellar-testnet-deployment--on-chain-proof) | [🤖 AGENTS.md](AGENTS.md) | [✅ What's Live vs. Preview](#honest-status-whats-live-vs-preview) | [📜 Contract Calls](docs/CONTRACT_CALLS.md) | [⚙️ Environment Guide](ENVIRONMENT.md)

---

## Live Stellar Testnet Deployment & On-Chain Proof

TrustPay Escrow is deployed and verified end-to-end on **Stellar Testnet** (`Test SDF Network ; September 2015`):

| Artifact | Value / Verification Link |
| --- | --- |
| **Soroban Escrow Contract ID** | [`CBXZUITX6YQHHUD3YX7I7KP2L5M4GOOOGTMEYLCIKK2MUEMVCQOPXBLA`](https://stellar.expert/explorer/testnet/contract/CBXZUITX6YQHHUD3YX7I7KP2L5M4GOOOGTMEYLCIKK2MUEMVCQOPXBLA) |
| **Verified WASM SHA-256** | `85019b92d44c1cb87e010b0016c1ada9774e762d4f28fbeb7fc675fd58175978` (`101,229 bytes`, `wasm32v1-none` + `wasm-opt -Oz`, ABI verified) |
| **Tx 1 — Upload Contract WASM** | [`f4037210...76ba5e5`](https://stellar.expert/explorer/testnet/tx/f40372103403f74ae28feae5485579a34b1a8bfbf08ec9f8d71a5228e76ba5e5) |
| **Tx 2 — Deploy Contract Instance** | [`fc3a1cb1...3f99b3d`](https://stellar.expert/explorer/testnet/tx/fc3a1cb1e634c18a409db54509a1fea617367280a4c7a58548912007a3f99b3d) |
| **Tx 3 — `initialize(admin, None)`** | [`8e1eb477...32fff2b`](https://stellar.expert/explorer/testnet/tx/8e1eb477c424710e833291a6ebd446ce1ab4bfc2ddd6e1057e120b50732fff2b) |
| **Tx 4 — `create_project` (10 XLM locked, Project #1)** | [`b0f535ea...cce8fcf`](https://stellar.expert/explorer/testnet/tx/b0f535eac21e2afb23024a0586cb0f74e4a5076f75da59a09777a5eaecce8fcf) |
| **Tx 5 — `submit_milestone` (IPFS deliverable hash)** | [`98009b6a...a28bd28`](https://stellar.expert/explorer/testnet/tx/98009b6a11cba0def81c99271a938bd74d8a3778fa5344d8e913d3302a28bd28) |
| **Tx 6 — `approve_milestone` (10 XLM released to freelancer)** | [`1621c398...61b20a8`](https://stellar.expert/explorer/testnet/tx/1621c39842059cf5dde31b2967d73bd1be6ca8f66f5364935b773a89261b20a8) |

Judges can reproduce a fresh Testnet deployment and full on-chain escrow lifecycle in ~45 seconds (zero secrets needed — uses Friendbot):

```bash
node scripts/deploy-testnet.mjs target/wasm32v1-none/release/trustpay_escrow.optimized.wasm
```

---

## Who It Is For & Why It Matters

Global freelance, DAO contributor, and cross-border B2B contracts still suffer from **10–20% platform escrow fees**, slow settlement, upfront payment risk for clients, non-payment risk for contractors, and idle locked capital.

**TrustPay Escrow** turns Stellar + Soroban into a full-lifecycle programmable settlement layer:
- **Clients & DAOs** fund non-custodial milestone escrows (including direct **DAO smart-account / `CustomAccountInterface` compatibility**, **batch milestone approvals**, and **retainer / collaborative team splits**) in native Stellar stablecoins (**USDC, EURC, PYUSD, XLM**).
- **Freelancers & Agencies** get cryptographic delivery proofs, **7-day self-executing auto-release timelocks**, basis-point team revenue splits, and **pull-fallback claimable vaults** so regulated SAC transfer restrictions never lock or lose payouts.
- **Arbiters** stake collateral on-chain, rule via **2-of-3 multisig consensus**, earn arbitration fees, and face **14-day inactivity slashing** with automatic timeout refunds to prevent stalled disputes.

---

## What Was Built for Stellar Hacks: Full Orbit (Dec 14, 2026 – Jan 1, 2027)

Connecting multiple tracks from **Stellar's '26 Mixtape** (Varial / smart accounts, multi-stablecoin regulated SACs, Blend yield accounting, real-time Soroban indexing):

### Soroban Smart Contract (`contracts/trustpay-escrow/src/lib.rs`)
- **Multi-Freelancer Collaborative Splits (`#460`)**: Basis-point (`BPS_DENOMINATOR = 10_000`) payout splits across up to multiple team recipients with exact dust handling.
- **Pull-Fallback Claimable Payout Vault (`#461`)**: If a direct token transfer fails (e.g., regulated SAC clawback/trustline pause), funds credit to an on-chain claimable balance (`claim_payout`) instead of reverting settlement.
- **Token Allowlist Governance, Balance-Delta & CEI Guards (`#462`)**: Admin-governed token allowlist, actual balance-delta verification on deposits, strict Checks-Effects-Interactions ordering, and contract solvency assertions.
- **Decentralized Arbiter Staking & 14-Day Inactivity Slashing (`#463`)**: `stake_arbiter`, unbonding cooldowns, arbiter fee basis points, and automatic slashing on dispute timeouts.
- **Atomic Batch Milestone Approvals (`#464`)**: `batch_approve_milestones` releases multiple submitted milestones in a single transaction signature.
- **DAO Treasury / Smart-Account Compatibility (`#465`)**: `create_project_internal` separation with `CustomAccountInterface` + DAO treasury governance proposal calldata generator.
- **Sequential Milestone DAGs, Assignment Consent & Timelocked Upgrades (`#484`, `#517`, `#521`)**: Optional prerequisite ordering, freelancer `accept_assignment`/`decline_assignment`, configurable review/dispute windows, dispute evidence history, cold-vault payouts, and automated WASM ABI validation (`frontend/check-escrow-wasm.mts`).

### Express 5 / Prisma Backend (`backend/`)
- **Live Blend Pool APY Oracle & Soroban RPC Verifier (`#357`, `#360`)**: Simulates Soroban reserve queries with Redis/in-memory caching and verifies on-chain project/milestone bindings before accepting off-chain state updates.
- **Atomic Creation, Invariants & Typed Prisma Repositories (`#358`, `#359`, `#363`, `#366`)**: Exact 7-decimal stroop budget-sum validation, cyclic dependency DAG rejection, multi-table rollback on failure, and Prisma 7 + Supabase parity.
- **Production Security & Real-Time Infra (`#450`, `#480`–`#483`, `#502`)**: SEP-0010 Web Auth, CSRF guard, one-time opaque SSE stream tickets, Redis SSE/Yjs backplane, distributed worker locks, OpenAPI 3.1 interactive docs (`/api/docs`), and multi-channel milestone deadline reminders (In-App, Browser Push, Telegram Bot).

### Next.js 16 Frontend (`frontend/`)
- **Multi-Wallet & Passkey Support**: **Varial (formerly Freighter)**, xBull, Lobstr, Hana, Albedo, plus WebAuthn Passkey smart-account adapter.
- **Strict 7-Decimal BigInt Stroop Math (`#501`)**: Zero IEEE-754 floating-point drift across project budgets, milestone splits, and bulk payouts.
- **Executive Responsive UI & WCAG 2.1 AA Compliance**: Unified `max-w-7xl` Client, Freelancer, and Arbiter workspaces, portaled accessible modals (`NotificationCenter`, `NotificationScheduleModal`, `SorobanResourceInspectorModal`, `DaoProposalGeneratorModal`), Escrow Analytics, and Transaction Ledger.

---

## How to Run

### Prerequisites
- **Node.js 22+**
- **Rust + `wasm32v1-none`** *(optional — only needed to recompile the Soroban contract)*
- **Varial (Freighter)** wallet browser extension for live Testnet signing

### 1. Clone & Configure Environment Variables (No Secrets Needed to Boot)

```bash
git clone https://github.com/trustpay-escrow/trustpay-escrow.git
cd trustpay-escrow

cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

Both templates are pre-configured with our live Stellar Testnet contract ID (`CBXZUITX6YQHHUD3YX7I7KP2L5M4GOOOGTMEYLCIKK2MUEMVCQOPXBLA`) and contain **no secrets**.

| Variable | Location | Purpose |
| --- | --- | --- |
| `PORT` | `backend/.env` | Express API port (default `3001`) |
| `ESCROW_CONTRACT_ID` | `backend/.env` | Deployed Soroban Escrow Contract ID on Testnet |
| `SOROBAN_RPC_URL` | `backend/.env` | Soroban RPC endpoint (`https://soroban-testnet.stellar.org`) |
| `CORS_ORIGINS` | `backend/.env` | Allowed frontend origins (`http://localhost:3000,https://localhost:3000`) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | `backend/.env` | Optional Supabase project for off-chain persistence |
| `DATABASE_URL`, `DIRECT_URL` | `backend/.env` | Optional Prisma PostgreSQL pooler URLs |
| `REDIS_URL`, `TELEGRAM_BOT_TOKEN` | `backend/.env` | Optional Redis cache/SSE backplane and Telegram reminder bot |
| `NEXT_PUBLIC_API_URL` | `frontend/.env.local` | Backend base URL (`http://localhost:3001`) |
| `NEXT_PUBLIC_ESCROW_CONTRACT_ID` | `frontend/.env.local` | Live Soroban Escrow Contract ID |

### 2. Install Dependencies

```bash
npm run setup
```

### 3. Start the Full Demo (One Command)

```bash
npm run demo
```

This starts both services concurrently:
- **Web App & Dashboards:** [http://localhost:3000](http://localhost:3000) ([/projects](http://localhost:3000/projects), [/analytics](http://localhost:3000/analytics), [/transactions](http://localhost:3000/transactions), [/arbiter](http://localhost:3000/arbiter))
- **Express API:** [http://localhost:3001/health](http://localhost:3001/health)
- **OpenAPI 3.1 Interactive Docs:** [http://localhost:3001/api/docs](http://localhost:3001/api/docs)

> **Using Varial (Freighter) on `localhost`:** Varial blocks non-HTTPS sites by default. Either allow non-SSL domains in Varial (**Settings → Security → Advanced settings**) or start the frontend with HTTPS (`npx --prefix frontend next dev --experimental-https` and open `https://localhost:3000`, which is pre-allowed in backend CORS).

### 4. Run Tests & Verify Smart Contract Build

```bash
# Run all automated backend (43 suites / 381 tests) + frontend (114 suites / 983 tests) suites
npm test

# Typecheck & build backend + frontend production bundles
npm run build

# Build Soroban release WASM, optimize, and verify ABI signatures
npm run build:wasm
npx --yes wasm-opt -Oz target/wasm32v1-none/release/trustpay_escrow.wasm -o target/wasm32v1-none/release/trustpay_escrow.optimized.wasm
node frontend/check-escrow-wasm.mts target/wasm32v1-none/release/trustpay_escrow.optimized.wasm

# Run Rust contract unit, sequential, and proptest invariant tests
cargo test --locked
```

---

## Honest Status: What's Live vs. Preview

In accordance with Stellar Hacks: Full Orbit guidelines, here is an exact breakdown of what runs live on-chain versus what uses graceful fallbacks or UI previews:

| Feature | Status | Details |
| --- | --- | --- |
| **Soroban Escrow Contract** | **Live on Stellar Testnet** | Deployed at `CBXZUITX...PXBLA` with verified on-chain `initialize`, `create_project`, `submit_milestone`, and `approve_milestone` transactions. |
| **Collaborative Splits, Batch Approvals, Claimable Vault, Arbiter Staking, Multisig Disputes, Timelocks** | **Live in Contract & Tests** | Compiled into the deployed `wasm32v1-none` binary and covered by Rust unit, sequential, and `proptest` invariant suites. |
| **SEP-0010 Web Auth, Express API, Prisma/Supabase Sync, OpenAPI 3.1, SSE Notifications** | **Live (43 suites / 381 tests)** | Requires active Supabase/Postgres credentials in `backend/.env` for persistent DB writes; `/api/auth/challenge`, `/health`, `/api/docs`, and `/api/blend/pools` work without a DB. |
| **Blend Protocol Yield APY Oracle** | **Live with Fallback** | Queries Soroban RPC when `BLEND_POOL_CONTRACT_ID` is configured; gracefully returns clearly-labelled fallback reserve estimates when omitted. |
| **Liquidity Depth Optimizer** | **Live with Fallback** | Reads live AMM pool reserves when `NEXT_PUBLIC_*_POOL_ADDRESS` env vars are set; renders clearly-labelled illustrative depth otherwise. |
| **Milestone Deadline Reminders (In-App / Push / Telegram)** | **Live (Backend Worker + UI)** | Persists user preferences via `PUT /api/users/me/notification-preferences`, dispatches In-App + Browser Push + Telegram webhooks; requires `TELEGRAM_BOT_TOKEN` for live Telegram delivery. |
| **Arbiter Chamber Initial List & ZK Attestation Badge** | **Preview / Illustrative** | `ArbiterDashboard` seeds illustrative sample disputes for immediate demo exploration; the `ZkAttestationBadge` UI previews credential metadata and does not yet verify Noir/RISC Zero proofs on-chain. |

---

## Architecture & Project Structure

```
trustpay-escrow/
├── package.json                    # Root one-command setup, demo, test, WASM & Testnet deploy scripts
├── AGENTS.md                       # Quick verification & runbook for judges and agents
├── scripts/
│   ├── dev-demo.mjs                # One-command cross-platform backend + frontend launcher
│   └── deploy-testnet.mjs          # Reproducible Stellar Testnet WASM deploy & lifecycle verifier
├── contracts/trustpay-escrow/      # Soroban Rust smart contract (lib.rs, test.rs, invariant_tests.rs, sequential_test.rs)
├── backend/                        # Express 5 + TypeScript + Prisma 7 API, RPC indexer, SSE & workers
├── frontend/                       # Next.js 16 + React 19 + Tailwind CSS client & WCAG 2.1 AA modals
└── supabase/migrations/            # PostgreSQL schema migrations
```

---

## License

MIT — see [LICENSE](LICENSE).
