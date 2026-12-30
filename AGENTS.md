# AGENTS.md — TrustPay Escrow Runbook & Verification Guide

This file provides exact setup, execution, and verification commands for **Stellar Hacks: Full Orbit** judges, developers, and automated agents.

## Live Stellar Testnet Deployment

- **Network:** Stellar Testnet (`Test SDF Network ; September 2015`)
- **Contract ID:** `CBXZUITX6YQHHUD3YX7I7KP2L5M4GOOOGTMEYLCIKK2MUEMVCQOPXBLA`
- **Stellar Expert:** https://stellar.expert/explorer/testnet/contract/CBXZUITX6YQHHUD3YX7I7KP2L5M4GOOOGTMEYLCIKK2MUEMVCQOPXBLA
- **Verified WASM SHA-256:** `85019b92d44c1cb87e010b0016c1ada9774e762d4f28fbeb7fc675fd58175978` (101,229 bytes, `wasm32v1-none` + `wasm-opt -Oz`)
- **Verified End-to-End Testnet Lifecycle Transactions:**
  - Upload WASM: `f40372103403f74ae28feae5485579a34b1a8bfbf08ec9f8d71a5228e76ba5e5`
  - Deploy Contract: `fc3a1cb1e634c18a409db54509a1fea617367280a4c7a58548912007a3f99b3d`
  - `initialize(admin, None)`: `8e1eb477c424710e833291a6ebd446ce1ab4bfc2ddd6e1057e120b50732fff2b`
  - `create_project` (10 XLM locked, Project #1): `b0f535eac21e2afb23024a0586cb0f74e4a5076f75da59a09777a5eaecce8fcf`
  - `submit_milestone` (`ipfs://bafybeifullorbittrustpaydeliverable2026`): `98009b6a11cba0def81c99271a938bd74d8a3778fa5344d8e913d3302a28bd28`
  - `approve_milestone` (10 XLM released to freelancer): `1621c39842059cf5dde31b2967d73bd1be6ca8f66f5364935b773a89261b20a8`

## Prerequisites

- **Node.js** 22+ (tested on Node 22 & 24)
- **Rust** toolchain with `wasm32v1-none` target (only required if rebuilding the Soroban contract from source)
- **Varial** (formerly Freighter) or another Stellar wallet extension for interactive browser signing

## Environment Variables (No Secrets Required to Boot Demo)

1. Copy templates:
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env.local
   ```
2. Default values work out of the box against **Stellar Testnet** (`ESCROW_CONTRACT_ID=CBXZUITX6YQHHUD3YX7I7KP2L5M4GOOOGTMEYLCIKK2MUEMVCQOPXBLA`).
3. To persist off-chain projects/proposals/notifications, set `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` (and optionally `DATABASE_URL` / `DIRECT_URL`) in `backend/.env`. Redis (`REDIS_URL`) and Telegram (`TELEGRAM_BOT_TOKEN`) are optional with graceful fallbacks.

## How to Run (One-Command Demo)

```bash
# 1. Install backend + frontend dependencies and generate Prisma client
npm run setup

# 2. Start BOTH Express backend (:3001) and Next.js frontend (:3000) in one command
npm run demo
```

- **Frontend UI:** http://localhost:3000 (Dashboard: http://localhost:3000/projects)
- **Backend API:** http://localhost:3001 (Health: http://localhost:3001/health)
- **OpenAPI 3.1 Interactive Docs:** http://localhost:3001/api/docs

> **Varial (Freighter) Wallet Note on Localhost:** Varial blocks plain HTTP sites by default. Either allow non-SSL domains in Varial (**Settings → Security → Advanced settings**) or start the frontend with HTTPS (`npx --prefix frontend next dev --experimental-https` at `https://localhost:3000`, which is pre-allowed in backend CORS).

## Verification Commands

```bash
# Run full automated backend (43 suites / 381 tests) + frontend (114 suites / 983 tests) suites
npm test

# Typecheck & build backend + frontend
npm run build

# Build Soroban contract, optimize with wasm-opt -Oz, and verify WASM ABI signatures
npm run build:wasm
npx --yes wasm-opt -Oz target/wasm32v1-none/release/trustpay_escrow.wasm -o target/wasm32v1-none/release/trustpay_escrow.optimized.wasm
node frontend/check-escrow-wasm.mts target/wasm32v1-none/release/trustpay_escrow.optimized.wasm

# Deploy a fresh contract to Stellar Testnet and run a full live on-chain escrow lifecycle
node scripts/deploy-testnet.mjs target/wasm32v1-none/release/trustpay_escrow.optimized.wasm

# Run Rust smart contract unit, sequential, and proptest invariant tests
cargo test --locked
```

## Architecture Overview

- `contracts/trustpay-escrow/src/lib.rs` — Soroban Rust smart contract (custody, milestones, collaborative splits, pull-fallback claimable vault, token allowlist, arbiter staking & slashing, multisig dispute resolution, timelock auto-release, DAO `CustomAccountInterface` compatibility, Blend pool principal accounting).
- `backend/src/` — Modular Express 5 + TypeScript + Prisma/Supabase API (SEP-0010 Web Auth, Soroban RPC indexer & state verifier, Blend APY oracle, distributed auto-release/reminder worker, SSE real-time gateway, OpenAPI 3.1 spec).
- `frontend/src/` — Next.js 16 + React 19 + Tailwind CSS web client (Client / Freelancer / Arbiter workspaces, Varial/xBull/Lobstr/Hana/Albedo/Passkey adapters, 7-decimal BigInt stroop math, DAO proposal calldata generator, Soroban pre-flight resource inspector, WCAG 2.1 AA audited modals).
