/**
 * TrustPay Escrow — Stellar Testnet Deployment & End-to-End On-Chain Verification Script
 *
 * Uses @stellar/stellar-sdk (zero native CLI dependency) to:
 *  1. Fund ephemeral Testnet actors via Friendbot (Admin/Client, Freelancer, Arbiter)
 *  2. Upload the compiled Soroban WASM to Stellar Testnet
 *  3. Deploy a fresh TrustPay Escrow contract instance
 *  4. Execute a full real on-chain escrow lifecycle:
 *       initialize -> create_project -> submit_milestone -> approve_milestone
 *  5. Print the Contract ID, Transaction Hashes, and Stellar Expert verification links
 *
 * Usage:
 *   node scripts/deploy-testnet.mjs [path/to/trustpay_escrow.wasm]
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const require = createRequire(path.join(repoRoot, 'backend', 'package.json'));

const {
  Address,
  Asset,
  Contract,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} = require('@stellar/stellar-sdk');

const RPC_URL = process.env.SOROBAN_RPC_URL || 'https://soroban-testnet.stellar.org';
const FRIENDBOT_URL = 'https://friendbot.stellar.org';
const NETWORK_PASSPHRASE = Networks.TESTNET;
const DEFAULT_WASM = path.join(
  repoRoot,
  'target',
  'wasm32v1-none',
  'release',
  'trustpay_escrow.wasm'
);

const wasmPath = path.resolve(process.argv[2] || DEFAULT_WASM);
if (!fs.existsSync(wasmPath)) {
  console.error(`WASM not found at ${wasmPath}`);
  console.error('Build first: cargo build --manifest-path contracts/trustpay-escrow/Cargo.toml --target wasm32v1-none --release');
  process.exit(1);
}

const server = new rpc.Server(RPC_URL);

async function fundAccount(publicKey, label) {
  const res = await fetch(`${FRIENDBOT_URL}?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Friendbot failed for ${label} (${publicKey}): ${res.status} ${text}`);
  }
  console.log(`  ✓ Funded ${label}: ${publicKey}`);
}

async function submitAndConfirm(signerKeypair, operation, label) {
  const account = await server.getAccount(signerKeypair.publicKey());
  const tx = new TransactionBuilder(account, {
    fee: '1000000',
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(operation)
    .setTimeout(60)
    .build();

  const prepared = await server.prepareTransaction(tx);
  prepared.sign(signerKeypair);

  const sendRes = await server.sendTransaction(prepared);
  if (sendRes.status === 'ERROR') {
    throw new Error(`${label} sendTransaction failed: ${JSON.stringify(sendRes.errorResult)}`);
  }

  const hash = sendRes.hash;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const status = await server.getTransaction(hash);
    if (status.status === 'SUCCESS') {
      console.log(`  ✓ ${label}`);
      console.log(`    TX: https://stellar.expert/explorer/testnet/tx/${hash}`);
      return { hash, status };
    }
    if (status.status === 'FAILED') {
      throw new Error(`${label} failed on-chain (tx: ${hash})`);
    }
  }
  throw new Error(`${label} timed out awaiting confirmation (tx: ${hash})`);
}

async function main() {
  const wasmBytes = fs.readFileSync(wasmPath);
  console.log(`\n🚀 TrustPay Escrow — Stellar Testnet Deploy & On-Chain Verification`);
  console.log(`   WASM: ${path.relative(repoRoot, wasmPath)} (${wasmBytes.length.toLocaleString()} bytes)`);
  console.log(`   RPC:  ${RPC_URL}\n`);

  const admin = Keypair.random();
  const freelancer = Keypair.random();
  const arbiter = Keypair.random();
  const nativeXlmContractId = Asset.native().contractId(NETWORK_PASSPHRASE);

  console.log('1) Funding ephemeral Testnet identities via Friendbot...');
  await Promise.all([
    fundAccount(admin.publicKey(), 'Admin / Client'),
    fundAccount(freelancer.publicKey(), 'Freelancer'),
    fundAccount(arbiter.publicKey(), 'Arbiter'),
  ]);

  console.log('\n2) Uploading Soroban WASM to Stellar Testnet...');
  const upload = await submitAndConfirm(
    admin,
    Operation.uploadContractWasm({ wasm: wasmBytes }),
    'Upload Contract WASM'
  );
  const wasmHash = crypto.createHash('sha256').update(wasmBytes).digest();

  console.log('\n3) Deploying TrustPay Escrow Contract Instance...');
  const deploy = await submitAndConfirm(
    admin,
    Operation.createCustomContract({
      address: Address.fromString(admin.publicKey()),
      wasmHash,
    }),
    'Deploy Escrow Contract'
  );
  const contractId = String(scValToNative(deploy.status.returnValue));
  console.log(`    Contract ID: ${contractId}`);
  console.log(`    Explorer:    https://stellar.expert/explorer/testnet/contract/${contractId}`);

  const contract = new Contract(contractId);

  console.log('\n4) Initializing contract admin...');
  const initTx = await submitAndConfirm(
    admin,
    contract.call('initialize', Address.fromString(admin.publicKey()).toScVal(), xdr.ScVal.scvVoid()),
    'initialize(admin, None)'
  );

  console.log('\n5) Creating real 10 XLM milestone escrow project on-chain...');
  const createTx = await submitAndConfirm(
    admin,
    contract.call(
      'create_project',
      Address.fromString(admin.publicKey()).toScVal(),
      Address.fromString(freelancer.publicKey()).toScVal(),
      Address.fromString(arbiter.publicKey()).toScVal(),
      Address.fromString(nativeXlmContractId).toScVal(),
      xdr.ScVal.scvVec([nativeToScVal(100_000_000n, { type: 'i128' })]), // 10 XLM
      nativeToScVal(false, { type: 'bool' })
    ),
    'create_project(10 XLM, 1 milestone)'
  );
  const projectId = scValToNative(createTx.status.returnValue).toString();
  console.log(`    On-Chain Project ID: ${projectId}`);

  console.log('\n6) Accepting assignment & submitting milestone deliverable as Freelancer...');
  const submitTx = await submitAndConfirm(
    freelancer,
    contract.call(
      'submit_milestone',
      nativeToScVal(BigInt(projectId), { type: 'u64' }),
      nativeToScVal(0, { type: 'u32' }),
      nativeToScVal('ipfs://bafybeifullorbittrustpaydeliverable2026', { type: 'string' })
    ),
    'submit_milestone(project_id, 0, deliverable_hash)'
  );

  console.log('\n7) Approving milestone & releasing 10 XLM escrow payout as Client...');
  const approveTx = await submitAndConfirm(
    admin,
    contract.call(
      'approve_milestone',
      nativeToScVal(BigInt(projectId), { type: 'u64' }),
      nativeToScVal(0, { type: 'u32' }),
      xdr.ScVal.scvVoid()
    ),
    'approve_milestone(project_id, 0, None)'
  );

  console.log('\n============================================================');
  console.log('✅ STELLAR TESTNET DEPLOYMENT & LIFECYCLE VERIFIED ON-CHAIN');
  console.log('============================================================');
  console.log(
    JSON.stringify(
      {
        network: 'Stellar Testnet',
        contractId,
        wasmHashHex: Buffer.from(wasmHash).toString('hex'),
        nativeXlmSac: nativeXlmContractId,
        adminClientPublicKey: admin.publicKey(),
        freelancerPublicKey: freelancer.publicKey(),
        arbiterPublicKey: arbiter.publicKey(),
        onChainProjectId: Number(projectId),
        transactions: {
          uploadWasm: upload.hash,
          deployContract: deploy.hash,
          initialize: initTx.hash,
          createProject: createTx.hash,
          submitMilestone: submitTx.hash,
          approveMilestone: approveTx.hash,
        },
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('\n❌ Deployment failed:', err?.message || err);
  process.exit(1);
});
