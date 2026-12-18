#![cfg(test)]

use super::*;
use soroban_sdk::{
    testutils::Address as _, testutils::Events as _, testutils::Ledger as _, Address, Env, String,
    Vec,
};
use soroban_sdk::token;

#[test]
fn test_create_project() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);
    
    // Create a mock token
    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin.clone());
    let token = token::StellarAssetClient::new(&env, &token_contract);
    
    // Mint some tokens to the client
    token.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(500);
    amounts.push_back(500);

    let project_id = client.create_project(
        &client_addr,
        &Some(freelancer_addr.clone()),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    assert_eq!(project_id, 1);

    let project = client.get_project(&project_id);
    assert_eq!(project.freelancer, Some(freelancer_addr));
    assert_eq!(project.yield_enabled, false);
    assert_eq!(project.total_amount, 1000);
    assert_eq!(project.remaining_amount, 1000);
    assert_eq!(project.principal_liquid, 1000);
    assert_eq!(project.principal_blend, 0);
}

#[test]
fn test_multi_token_escrow() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    // Test creating projects with different token contracts (USDC, EURC, XLM, PYUSD)
    let tokens = ["USDC_ADMIN", "EURC_ADMIN", "XLM_ADMIN", "PYUSD_ADMIN"];

    for (idx, _name) in tokens.iter().enumerate() {
        let token_admin = Address::generate(&env);
        let token_contract = env.register_stellar_asset_contract(token_admin.clone());
        let token_client = token::StellarAssetClient::new(&env, &token_contract);
        let sac_token = token::Client::new(&env, &token_contract);

        // Mint 2000 tokens to client
        token_client.mint(&client_addr, &2000);

        let mut amounts = Vec::new(&env);
        amounts.push_back(1000);
        amounts.push_back(1000);

        let p_id = escrow_client.create_project(
            &client_addr,
            &Some(freelancer_addr.clone()),
            &arbiter_addr,
            &token_contract,
            &amounts,
            &false,
        );

        assert_eq!(p_id, (idx as u64) + 1);

        // Submit and approve first milestone
        let deliverable = String::from_str(&env, "ipfs://QmMultiTokenEscrowMilestoneCID");
        escrow_client.submit_milestone(&p_id, &0, &deliverable);
        escrow_client.approve_milestone(&p_id, &0, &None);

        // Freelancer should have received 1000 tokens of this specific token
        assert_eq!(sac_token.balance(&freelancer_addr), 1000);
        let p_after = escrow_client.get_project(&p_id);
        assert_eq!(p_after.remaining_amount, 1000);
    }
}

#[test]
fn test_yield_enabled_principal_split() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    // Deposit 1000 USDC
    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    // Create project with Yield Toggle ON
    let p_id = escrow_client.create_project(
        &client_addr,
        &Some(freelancer_addr.clone()),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &true,
    );

    let proj = escrow_client.get_project(&p_id);
    assert_eq!(proj.yield_enabled, true);
    // 70% in Blend = 700
    assert_eq!(proj.principal_blend, 700);
    // 30% liquid reserve = 300
    assert_eq!(proj.principal_liquid, 300);
}

#[test]
fn test_yield_interest_split_on_milestone_approval() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);
    let platform_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    let token_client = token::Client::new(&env, &token_contract);

    let admin_addr = Address::generate(&env);
    let oracle_addr = Address::generate(&env);
    escrow_client.initialize(&admin_addr, &Some(oracle_addr.clone()));
    escrow_client.set_treasury(&platform_addr);

    // Deposit 1000 tokens
    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.create_project(
        &client_addr,
        &Some(freelancer_addr.clone()),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &true,
    );

    // Simulate interest earned from Blend (100 tokens of yield transferred by oracle)
    token_admin_client.mint(&oracle_addr, &100);
    escrow_client.accrue_yield(&oracle_addr, &p_id, &100);

    // Submit and approve milestone
    let deliverable = String::from_str(&env, "ipfs://QmYieldMilestoneCID");
    escrow_client.submit_milestone(&p_id, &0, &deliverable);
    escrow_client.approve_milestone(&p_id, &0, &None);

    // Freelancer receives exact milestone amount (1000 tokens) - 0% yield share
    assert_eq!(token_client.balance(&freelancer_addr), 1000);

    // 70% of 100 yield -> Client (70 tokens)
    assert_eq!(token_client.balance(&client_addr), 70);

    // 30% of 100 yield -> Platform fee (30 tokens)
    assert_eq!(token_client.balance(&platform_addr), 30);
}

#[test]
fn test_yield_dispute_resolution_with_reserve() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);
    let platform_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    let token_client = token::Client::new(&env, &token_contract);

    let admin_addr = Address::generate(&env);
    let oracle_addr = Address::generate(&env);
    escrow_client.initialize(&admin_addr, &Some(oracle_addr.clone()));
    escrow_client.set_treasury(&platform_addr);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.create_project(
        &client_addr,
        &Some(freelancer_addr.clone()),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &true,
    );

    // Raise dispute
    escrow_client.raise_dispute(&client_addr, &p_id);

    // Accrue yield (50 tokens yield transferred by oracle)
    token_admin_client.mint(&oracle_addr, &50);
    escrow_client.accrue_yield(&oracle_addr, &p_id, &50);

    // Resolve dispute: 400 to client, 600 to freelancer
    escrow_client.resolve_dispute(&p_id, &400, &600, &None);

    // Freelancer gets 600
    assert_eq!(token_client.balance(&freelancer_addr), 600);

    // Client gets 400 principal + 70% of 50 yield (35) = 435 total
    assert_eq!(token_client.balance(&client_addr), 435);

    // Platform gets 30% of 50 yield (15)
    assert_eq!(token_client.balance(&platform_addr), 15);
}

#[test]
fn test_auto_release_milestone_timelock() {
    let env = Env::default();
    env.mock_all_auths();

    // Set initial ledger timestamp
    env.ledger().set_timestamp(1_000_000);

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    let token_client = token::Client::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(600);
    amounts.push_back(400);

    let p_id = escrow_client.create_project(
        &client_addr,
        &Some(freelancer_addr.clone()),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    // Freelancer submits milestone 0 at timestamp 1_000_000
    let deliverable = String::from_str(&env, "ipfs://QmAutoReleaseMilestoneCID");
    escrow_client.submit_milestone(&p_id, &0, &deliverable);
    let proj_after_sub = escrow_client.get_project(&p_id);
    let m0 = proj_after_sub.milestones.get(0).unwrap();
    assert_eq!(m0.state, MilestoneState::Submitted);
    assert_eq!(m0.submitted_at, 1_000_000);

    // Fast-forward ledger time past 7 days (7 * 24 * 60 * 60 = 604_800s)
    // 1_000_000 + 604_800 = 1_604_800
    env.ledger().set_timestamp(1_000_000 + 604_800);

    // Call auto_release_milestone (caller can be anyone, does not require client.require_auth())
    escrow_client.auto_release_milestone(&p_id, &0, &None);

    // Freelancer balance should now be 600
    assert_eq!(token_client.balance(&freelancer_addr), 600);

    let proj_after_release = escrow_client.get_project(&p_id);
    assert_eq!(proj_after_release.milestones.get(0).unwrap().state, MilestoneState::Approved);
}

#[test]
#[should_panic(expected = "Timelock review period has not expired")]
fn test_auto_release_before_timelock_fails() {
    let env = Env::default();
    env.mock_all_auths();

    env.ledger().set_timestamp(1_000_000);

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.create_project(
        &client_addr,
        &Some(freelancer_addr.clone()),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    let deliverable = String::from_str(&env, "ipfs://QmAutoReleaseMilestoneCID");
    escrow_client.submit_milestone(&p_id, &0, &deliverable);

    // Advance only 6 days (518_400 seconds)
    env.ledger().set_timestamp(1_000_000 + 518_400);

    // Must panic because 7 days have not elapsed
    escrow_client.auto_release_milestone(&p_id, &0, &None);
}

#[test]
#[should_panic(expected = "Resolution exceeds escrowed balance")]
fn test_resolve_dispute_exceeding_balance_fails() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.create_project(
        &client_addr,
        &Some(freelancer_addr.clone()),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    escrow_client.raise_dispute(&client_addr, &p_id);

    // Arbiter attempts to resolve 600 + 500 = 1100 when only 1000 is locked in escrow
    escrow_client.resolve_dispute(&p_id, &600, &500, &None);
}

#[test]
#[should_panic(expected = "Client amount cannot be negative")]
fn test_resolve_dispute_negative_amounts_fails() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.create_project(
        &client_addr,
        &Some(freelancer_addr.clone()),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    escrow_client.raise_dispute(&client_addr, &p_id);

    // Arbiter attempts to pass negative amount
    escrow_client.resolve_dispute(&p_id, &-100, &500, &None);
}

#[test]
#[should_panic(expected = "Resolution exceeds escrowed balance")]
fn test_multi_project_drain_prevention() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client1 = Address::generate(&env);
    let freelancer1 = Address::generate(&env);
    let arbiter1 = Address::generate(&env);

    let client2 = Address::generate(&env);
    let freelancer2 = Address::generate(&env);
    let arbiter2 = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    // Client 1 deposits 500, Client 2 deposits 2000
    token_admin_client.mint(&client1, &500);
    token_admin_client.mint(&client2, &2000);

    let mut amounts1 = Vec::new(&env);
    amounts1.push_back(500);

    let mut amounts2 = Vec::new(&env);
    amounts2.push_back(2000);

    let p1 = escrow_client.create_project(&client1, &Some(freelancer1), &arbiter1, &token_contract, &amounts1, &false);
    let _p2 = escrow_client.create_project(&client2, &Some(freelancer2), &arbiter2, &token_contract, &amounts2, &false);

    // Escrow contract balance is now 2500 total
    escrow_client.raise_dispute(&client1, &p1);

    // Arbiter 1 tries to award 1500 to client1 on Project 1 (attempting to drain Project 2's funds)
    escrow_client.resolve_dispute(&p1, &1500, &0, &None);
}

#[test]
#[should_panic(expected = "Caller not authorized oracle or admin")]
fn test_accrue_yield_unauthorized_caller_fails() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);
    let random_stranger = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.create_project(
        &client_addr,
        &Some(freelancer_addr.clone()),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &true,
    );

    // Random stranger attempts to call accrue_yield
    escrow_client.accrue_yield(&random_stranger, &p_id, &500);
}

#[test]
fn test_accrue_yield_authorized_oracle_succeeds() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let admin = Address::generate(&env);
    let oracle = Address::generate(&env);
    escrow_client.initialize(&admin, &Some(oracle.clone()));

    assert_eq!(escrow_client.get_admin(), Some(admin));
    assert_eq!(escrow_client.get_oracle(), Some(oracle.clone()));

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.create_project(
        &client_addr,
        &Some(freelancer_addr.clone()),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &true,
    );

    // Mint yield to oracle and call accrue_yield as authorized oracle
    token_admin_client.mint(&oracle, &75);
    escrow_client.accrue_yield(&oracle, &p_id, &75);

    let proj = escrow_client.get_project(&p_id);
    assert_eq!(proj.accrued_yield, 75);
}

#[test]
fn test_unassigned_escrow_and_assign_freelancer() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    let token_client = token::Client::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    // Option B: Client posts open job and funds escrow upfront without a freelancer assigned
    let p_id = escrow_client.create_project(
        &client_addr,
        &None,
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    let proj_init = escrow_client.get_project(&p_id);
    assert_eq!(proj_init.freelancer, None);
    assert_eq!(proj_init.remaining_amount, 1000);
    assert_eq!(token_client.balance(&contract_id), 1000);

    // Client accepts winning freelancer proposal and binds them on-chain
    escrow_client.assign_freelancer(&p_id, &freelancer_addr);

    let proj_assigned = escrow_client.get_project(&p_id);
    assert_eq!(proj_assigned.freelancer, Some(freelancer_addr.clone()));

    // Assigned freelancer submits and gets approved
    let deliverable = String::from_str(&env, "ipfs://QmAutoReleaseMilestoneCID");
    escrow_client.submit_milestone(&p_id, &0, &deliverable);
    escrow_client.approve_milestone(&p_id, &0, &None);

    assert_eq!(token_client.balance(&freelancer_addr), 1000);
}

#[test]
#[should_panic(expected = "Freelancer not assigned yet")]
fn test_cannot_submit_milestone_if_freelancer_unassigned() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.create_project(
        &client_addr,
        &None,
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    // Should panic because freelancer is not assigned yet
    let deliverable = String::from_str(&env, "ipfs://QmAutoReleaseMilestoneCID");
    escrow_client.submit_milestone(&p_id, &0, &deliverable);
}

#[test]
#[should_panic(expected = "Freelancer already assigned")]
fn test_cannot_reassign_freelancer_once_assigned() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer1 = Address::generate(&env);
    let freelancer2 = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.create_project(
        &client_addr,
        &Some(freelancer1),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    // Attempting to overwrite assigned freelancer must panic
    escrow_client.assign_freelancer(&p_id, &freelancer2);
}

#[test]
fn test_cancel_unassigned_project_refund() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    let token_client = token::Client::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.create_project(
        &client_addr,
        &None,
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    assert_eq!(token_client.balance(&client_addr), 0);
    assert_eq!(token_client.balance(&contract_id), 1000);

    // Client cancels the unassigned project and gets a 100% refund
    escrow_client.cancel_unassigned_project(&p_id);

    assert_eq!(token_client.balance(&client_addr), 1000);
    assert_eq!(token_client.balance(&contract_id), 0);

    let proj = escrow_client.get_project(&p_id);
    assert_eq!(proj.remaining_amount, 0);
    assert_eq!(proj.state, ProjectState::Completed);
}

#[test]
fn test_lock_escrow_atomic_award() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    // Option A: Client signs lock_escrow on award
    let p_id = escrow_client.lock_escrow(
        &client_addr,
        &freelancer_addr,
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    let proj = escrow_client.get_project(&p_id);
    assert_eq!(proj.freelancer, Some(freelancer_addr));
    assert_eq!(proj.remaining_amount, 1000);
}

#[test]
fn test_submit_milestone_stores_deliverable_hash() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.lock_escrow(
        &client_addr,
        &freelancer_addr,
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    let ipfs_hash = String::from_str(&env, "bafybeicysadkjfhw98yfhewiufh98wehf");
    escrow_client.submit_milestone(&p_id, &0, &ipfs_hash);

    let proj = escrow_client.get_project(&p_id);
    let m = proj.milestones.get(0).unwrap();
    assert_eq!(m.state, MilestoneState::Submitted);
    assert_eq!(m.deliverable_hash, Some(ipfs_hash));
    assert_eq!(m.revisions_remaining, 2);
}

#[test]
#[should_panic(expected = "Deliverable hash cannot be empty")]
fn test_submit_milestone_empty_hash_fails() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.lock_escrow(
        &client_addr,
        &freelancer_addr,
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    let empty_hash = String::from_str(&env, "");
    escrow_client.submit_milestone(&p_id, &0, &empty_hash);
}

#[test]
fn test_request_revision_cycle() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    let token_client = token::Client::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.lock_escrow(
        &client_addr,
        &freelancer_addr,
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    // Initial deliverable submission
    let initial_hash = String::from_str(&env, "ipfs://QmFirstDraftHash123");
    escrow_client.submit_milestone(&p_id, &0, &initial_hash);

    let proj_sub = escrow_client.get_project(&p_id);
    let m_sub = proj_sub.milestones.get(0).unwrap();
    assert_eq!(m_sub.state, MilestoneState::Submitted);
    assert_eq!(m_sub.revisions_remaining, 2);

    // Client requests revision
    escrow_client.request_revision(&p_id, &0);

    let proj_rev = escrow_client.get_project(&p_id);
    let m_rev = proj_rev.milestones.get(0).unwrap();
    assert_eq!(m_rev.state, MilestoneState::InRevision);
    assert_eq!(m_rev.revisions_remaining, 1);
    assert_eq!(m_rev.submitted_at, 0); // Timelock reset

    // Freelancer resubmits revised work with new proof
    let revised_hash = String::from_str(&env, "ipfs://QmRevisedDeliverableHash456");
    escrow_client.submit_milestone(&p_id, &0, &revised_hash);

    let proj_resub = escrow_client.get_project(&p_id);
    let m_resub = proj_resub.milestones.get(0).unwrap();
    assert_eq!(m_resub.state, MilestoneState::Submitted);
    assert_eq!(m_resub.deliverable_hash, Some(revised_hash));
    assert_eq!(m_resub.revisions_remaining, 1);

    // Client approves revised milestone
    escrow_client.approve_milestone(&p_id, &0, &None);

    let proj_final = escrow_client.get_project(&p_id);
    let m_final = proj_final.milestones.get(0).unwrap();
    assert_eq!(m_final.state, MilestoneState::Approved);
    assert_eq!(token_client.balance(&freelancer_addr), 1000);
}

#[test]
#[should_panic(expected = "No revisions remaining for milestone")]
fn test_request_revision_limit_exhausted_fails() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.lock_escrow(
        &client_addr,
        &freelancer_addr,
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    // Set revision limit to exactly 1
    escrow_client.set_milestone_revision_limit(&p_id, &0, &1);

    let hash1 = String::from_str(&env, "ipfs://QmDraft1");
    escrow_client.submit_milestone(&p_id, &0, &hash1);

    // First revision request succeeds (revisions_remaining -> 0)
    escrow_client.request_revision(&p_id, &0);

    let hash2 = String::from_str(&env, "ipfs://QmDraft2");
    escrow_client.submit_milestone(&p_id, &0, &hash2);

    // Second revision request must panic as revisions are exhausted
    escrow_client.request_revision(&p_id, &0);
}

#[test]
#[should_panic(expected = "Milestone not submitted")]
fn test_auto_release_fails_while_in_revision() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.lock_escrow(
        &client_addr,
        &freelancer_addr,
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    let hash = String::from_str(&env, "ipfs://QmDraft");
    escrow_client.submit_milestone(&p_id, &0, &hash);
    escrow_client.request_revision(&p_id, &0);

    // Even if time passes, auto_release cannot execute while InRevision
    env.ledger().set_timestamp(env.ledger().timestamp() + 10 * 24 * 60 * 60);
    escrow_client.auto_release_milestone(&p_id, &0, &None);
}

#[test]
fn test_contract_emits_structured_events() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);
    let token_admin = Address::generate(&env);

    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.lock_escrow(
        &client_addr,
        &freelancer_addr,
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    let hash = String::from_str(&env, "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi");
    escrow_client.submit_milestone(&p_id, &0, &hash);
    escrow_client.approve_milestone(&p_id, &0, &None);

    let events = env.events().all();
    assert!(!events.is_empty(), "Expected structured contract events emitted");
}

#[test]
fn test_approved_arbiters_registry() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let admin = Address::generate(&env);
    escrow_client.initialize(&admin, &None);

    let arbiter1 = Address::generate(&env);
    let arbiter2 = Address::generate(&env);
    let arbiter3 = Address::generate(&env);

    let mut arbiters = Vec::new(&env);
    arbiters.push_back(arbiter1.clone());
    arbiters.push_back(arbiter2.clone());

    escrow_client.set_approved_arbiters(&arbiters);
    let list = escrow_client.get_approved_arbiters();
    assert_eq!(list.len(), 2);

    escrow_client.add_approved_arbiter(&arbiter3);
    let list2 = escrow_client.get_approved_arbiters();
    assert_eq!(list2.len(), 3);

    escrow_client.remove_approved_arbiter(&arbiter1);
    let list3 = escrow_client.get_approved_arbiters();
    assert_eq!(list3.len(), 2);
}

#[test]
fn test_multisig_dispute_resolution_2_of_3() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter1 = Address::generate(&env);
    let arbiter2 = Address::generate(&env);
    let arbiter3 = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    let token_client = token::Client::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let mut arbiters = Vec::new(&env);
    arbiters.push_back(arbiter1.clone());
    arbiters.push_back(arbiter2.clone());
    arbiters.push_back(arbiter3.clone());

    let p_id = escrow_client.create_project_multisig(
        &client_addr,
        &Some(freelancer_addr.clone()),
        &arbiters,
        &token_contract,
        &amounts,
        &false,
    );

    let proj = escrow_client.get_project(&p_id);
    assert_eq!(proj.arbiters.len(), 3);

    // Client raises dispute
    escrow_client.raise_dispute(&client_addr, &p_id);

    // Arbiter 1 and Arbiter 2 reach 2-of-3 threshold consensus to split 400 client / 600 freelancer
    escrow_client.resolve_dispute_multisig(&p_id, &arbiter1, &arbiter2, &400, &600, &None);

    assert_eq!(token_client.balance(&client_addr), 400);
    assert_eq!(token_client.balance(&freelancer_addr), 600);
    assert_eq!(token_client.balance(&contract_id), 0);

    let proj_after = escrow_client.get_project(&p_id);
    assert_eq!(proj_after.state, ProjectState::Completed);
    assert_eq!(proj_after.remaining_amount, 0);
}

#[test]
#[should_panic(expected = "Multisig threshold enabled for project")]
fn test_single_arbiter_cannot_resolve_multisig_project() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter1 = Address::generate(&env);
    let arbiter2 = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let mut arbiters = Vec::new(&env);
    arbiters.push_back(arbiter1);
    arbiters.push_back(arbiter2);

    let p_id = escrow_client.create_project_multisig(
        &client_addr,
        &Some(freelancer_addr),
        &arbiters,
        &token_contract,
        &amounts,
        &false,
    );

    escrow_client.raise_dispute(&client_addr, &p_id);

    // Single arbiter calling legacy resolve_dispute must fail
    escrow_client.resolve_dispute(&p_id, &500, &500, &None);
}

#[test]
#[should_panic(expected = "Arbiters must be distinct")]
fn test_multisig_dispute_same_arbiter_fails() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter1 = Address::generate(&env);
    let arbiter2 = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let mut arbiters = Vec::new(&env);
    arbiters.push_back(arbiter1.clone());
    arbiters.push_back(arbiter2);

    let p_id = escrow_client.create_project_multisig(
        &client_addr,
        &Some(freelancer_addr),
        &arbiters,
        &token_contract,
        &amounts,
        &false,
    );

    escrow_client.raise_dispute(&client_addr, &p_id);

    // Passing the same arbiter twice must panic
    escrow_client.resolve_dispute_multisig(&p_id, &arbiter1, &arbiter1, &500, &500, &None);
}

#[test]
fn test_asynchronous_dispute_ruling_voting() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter1 = Address::generate(&env);
    let arbiter2 = Address::generate(&env);
    let arbiter3 = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    let token_client = token::Client::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let mut arbiters = Vec::new(&env);
    arbiters.push_back(arbiter1.clone());
    arbiters.push_back(arbiter2.clone());
    arbiters.push_back(arbiter3);

    let p_id = escrow_client.create_project_multisig(
        &client_addr,
        &Some(freelancer_addr.clone()),
        &arbiters,
        &token_contract,
        &amounts,
        &false,
    );

    escrow_client.raise_dispute(&freelancer_addr, &p_id);

    // Arbiter 1 votes (300 to client, 700 to freelancer)
    let resolved_first = escrow_client.submit_dispute_ruling(&arbiter1, &p_id, &300, &700, &None);
    assert_eq!(resolved_first, false);

    let proposal = escrow_client.get_dispute_proposal(&p_id).unwrap();
    assert_eq!(proposal.client_amount, 300);
    assert_eq!(proposal.freelancer_amount, 700);
    assert_eq!(proposal.votes.len(), 1);

    // Arbiter 2 votes for the same ruling -> threshold 2 reached, dispute resolved!
    let resolved_second = escrow_client.submit_dispute_ruling(&arbiter2, &p_id, &300, &700, &None);
    assert_eq!(resolved_second, true);

    assert_eq!(token_client.balance(&client_addr), 300);
    assert_eq!(token_client.balance(&freelancer_addr), 700);

    let proj = escrow_client.get_project(&p_id);
    assert_eq!(proj.state, ProjectState::Completed);
}

#[test]
fn test_dispute_14_day_timeout_refund_50_50() {
    let env = Env::default();
    env.mock_all_auths();

    env.ledger().set_timestamp(1_000_000);

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    let token_client = token::Client::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.lock_escrow(
        &client_addr,
        &freelancer_addr,
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    // Raise dispute at timestamp 1_000_000
    escrow_client.raise_dispute(&client_addr, &p_id);

    // Advance 14 days + 1 second (14 * 86_400 = 1_209_600s)
    env.ledger().set_timestamp(1_000_000 + 1_209_601);

    // Arbiter was inactive: claim 50/50 refund split
    escrow_client.resolve_dispute_timeout(&p_id, &true, &None);

    assert_eq!(token_client.balance(&client_addr), 500);
    assert_eq!(token_client.balance(&freelancer_addr), 500);
    assert_eq!(token_client.balance(&contract_id), 0);

    let proj = escrow_client.get_project(&p_id);
    assert_eq!(proj.state, ProjectState::Completed);
    assert_eq!(proj.remaining_amount, 0);
}

#[test]
fn test_dispute_14_day_timeout_default_client_refund() {
    let env = Env::default();
    env.mock_all_auths();

    env.ledger().set_timestamp(1_000_000);

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    let token_client = token::Client::new(&env, &token_contract);

    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.lock_escrow(
        &client_addr,
        &freelancer_addr,
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    escrow_client.raise_dispute(&freelancer_addr, &p_id);

    // Advance 14 days + 10 seconds
    env.ledger().set_timestamp(1_000_000 + 1_209_610);

    // Arbiter was inactive: default to 100% client refund
    escrow_client.resolve_dispute_timeout(&p_id, &false, &None);

    assert_eq!(token_client.balance(&client_addr), 1000);
    assert_eq!(token_client.balance(&freelancer_addr), 0);

    let proj = escrow_client.get_project(&p_id);
    assert_eq!(proj.state, ProjectState::Completed);
}

#[test]
#[should_panic(expected = "14-day arbiter inactivity window has not elapsed")]
fn test_dispute_timeout_before_14_days_fails() {
    let env = Env::default();
    env.mock_all_auths();

    env.ledger().set_timestamp(1_000_000);

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.lock_escrow(
        &client_addr,
        &freelancer_addr,
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    escrow_client.raise_dispute(&client_addr, &p_id);

    // Advance only 10 days (10 * 86_400 = 864_000s)
    env.ledger().set_timestamp(1_000_000 + 864_000);

    // Must panic because 14 days have not elapsed
    escrow_client.resolve_dispute_timeout(&p_id, &true, &None);
}

#[test]
#[should_panic(expected = "Caller not authorized oracle or admin")]
fn test_arbiter_cannot_accrue_yield() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let admin_addr = Address::generate(&env);
    let oracle_addr = Address::generate(&env);
    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    escrow_client.initialize(&admin_addr, &Some(oracle_addr));
    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.create_project(
        &client_addr,
        &Some(freelancer_addr),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &true,
    );

    // Project arbiter must NOT be authorized to accrue yield (#392)
    escrow_client.accrue_yield(&arbiter_addr, &p_id, &100);
}

#[test]
fn test_auto_release_routes_platform_yield_to_treasury_only() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, TrustPayEscrow);
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let admin_addr = Address::generate(&env);
    let oracle_addr = Address::generate(&env);
    let treasury_addr = Address::generate(&env);
    let attacker_addr = Address::generate(&env);
    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract(token_admin);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    let token_client = token::Client::new(&env, &token_contract);

    escrow_client.initialize(&admin_addr, &Some(oracle_addr.clone()));
    escrow_client.set_treasury(&treasury_addr);
    assert_eq!(escrow_client.get_treasury(), Some(treasury_addr.clone()));

    token_admin_client.mint(&client_addr, &1000);
    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.create_project(
        &client_addr,
        &Some(freelancer_addr.clone()),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &true,
    );

    token_admin_client.mint(&oracle_addr, &100);
    escrow_client.accrue_yield(&oracle_addr, &p_id, &100);

    let deliverable = String::from_str(&env, "ipfs://QmAutoReleaseYield");
    env.ledger().set_timestamp(1000);
    escrow_client.submit_milestone(&p_id, &0, &deliverable);

    // Advance past 7-day timelock
    env.ledger().set_timestamp(1000 + 7 * 86_400 + 1);
    // Attacker passes Some(attacker_addr) as platform override — must be ignored (#393)
    escrow_client.auto_release_milestone(&p_id, &0, &Some(attacker_addr.clone()));

    assert_eq!(token_client.balance(&attacker_addr), 0);
    assert_eq!(token_client.balance(&treasury_addr), 30);
    assert_eq!(token_client.balance(&client_addr), 70);
    assert_eq!(token_client.balance(&freelancer_addr), 1000);
}

#[test]
fn test_split_70_30_large_i128_no_overflow() {
    let max = i128::MAX;
    let (share_70, share_30) = crate::split_70_30(max);
    assert_eq!(share_70 + share_30, max);
    assert_eq!(share_70, (max / 100) * 70 + ((max % 100) * 70) / 100);

    let near_max = i128::MAX - 99;
    let (s70, s30) = crate::split_70_30(near_max);
    assert_eq!(s70 + s30, near_max);

    assert_eq!(crate::split_70_30(0), (0, 0));
    assert_eq!(crate::split_70_30(1), (0, 1));
    assert_eq!(crate::split_70_30(99), (69, 30));
    assert_eq!(crate::split_70_30(100), (70, 30));
    assert_eq!(crate::split_70_30(1000), (700, 300));
}

#[test]
#[should_panic(expected = "Timestamp overflow")]
fn test_auto_release_timestamp_overflow_panics() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(TrustPayEscrow, ());
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let admin_addr = Address::generate(&env);
    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract_v2(token_admin).address();
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    escrow_client.initialize(&admin_addr, &None);
    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.create_project(
        &client_addr,
        &Some(freelancer_addr),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    env.ledger().set_timestamp(u64::MAX - 10);
    let deliverable = String::from_str(&env, "ipfs://QmOverflowTest");
    escrow_client.submit_milestone(&p_id, &0, &deliverable);

    escrow_client.auto_release_milestone(&p_id, &0, &None);
}

#[test]
fn test_set_project_arbiters_client_only_when_unassigned() {
    use soroban_sdk::testutils::{MockAuth, MockAuthInvoke};
    use soroban_sdk::IntoVal;

    let env = Env::default();
    let contract_id = env.register(TrustPayEscrow, ());
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let admin_addr = Address::generate(&env);
    let client_addr = Address::generate(&env);
    let arbiter1 = Address::generate(&env);
    let arbiter2 = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract_v2(token_admin).address();
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    env.mock_all_auths();
    escrow_client.initialize(&admin_addr, &None);
    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.create_project(
        &client_addr,
        &None,
        &arbiter1,
        &token_contract,
        &amounts,
        &false,
    );

    let mut new_arbiters = Vec::new(&env);
    new_arbiters.push_back(arbiter1.clone());
    new_arbiters.push_back(arbiter2.clone());

    // Client-only auth succeeds when project.freelancer is None
    env.mock_auths(&[MockAuth {
        address: &client_addr,
        invoke: &MockAuthInvoke {
            contract: &contract_id,
            fn_name: "set_project_arbiters",
            args: (p_id, new_arbiters.clone()).into_val(&env),
            sub_invokes: &[],
        },
    }]);

    escrow_client.set_project_arbiters(&p_id, &new_arbiters);
    let events = env.events().all();
    assert!(!events.is_empty());
    let updated = escrow_client.get_project(&p_id);
    assert_eq!(updated.arbiters, new_arbiters);
}

#[test]
#[should_panic]
fn test_set_project_arbiters_fails_without_freelancer_cosig() {
    use soroban_sdk::testutils::{MockAuth, MockAuthInvoke};
    use soroban_sdk::IntoVal;

    let env = Env::default();
    let contract_id = env.register(TrustPayEscrow, ());
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let admin_addr = Address::generate(&env);
    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter1 = Address::generate(&env);
    let arbiter2 = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract_v2(token_admin).address();
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    env.mock_all_auths();
    escrow_client.initialize(&admin_addr, &None);
    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.create_project(
        &client_addr,
        &Some(freelancer_addr),
        &arbiter1,
        &token_contract,
        &amounts,
        &false,
    );

    let mut new_arbiters = Vec::new(&env);
    new_arbiters.push_back(arbiter1);
    new_arbiters.push_back(arbiter2);

    // Only client authorizes — must fail once freelancer is assigned
    env.mock_auths(&[MockAuth {
        address: &client_addr,
        invoke: &MockAuthInvoke {
            contract: &contract_id,
            fn_name: "set_project_arbiters",
            args: (p_id, new_arbiters.clone()).into_val(&env),
            sub_invokes: &[],
        },
    }]);

    escrow_client.set_project_arbiters(&p_id, &new_arbiters);
}

#[test]
fn test_set_project_arbiters_succeeds_with_client_and_freelancer_cosig() {
    use soroban_sdk::testutils::{MockAuth, MockAuthInvoke};
    use soroban_sdk::IntoVal;

    let env = Env::default();
    let contract_id = env.register(TrustPayEscrow, ());
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let admin_addr = Address::generate(&env);
    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter1 = Address::generate(&env);
    let arbiter2 = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract_v2(token_admin).address();
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    env.mock_all_auths();
    escrow_client.initialize(&admin_addr, &None);
    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.create_project(
        &client_addr,
        &Some(freelancer_addr.clone()),
        &arbiter1,
        &token_contract,
        &amounts,
        &false,
    );

    let mut new_arbiters = Vec::new(&env);
    new_arbiters.push_back(arbiter1);
    new_arbiters.push_back(arbiter2);

    // Both client and freelancer co-authorize
    env.mock_auths(&[
        MockAuth {
            address: &client_addr,
            invoke: &MockAuthInvoke {
                contract: &contract_id,
                fn_name: "set_project_arbiters",
                args: (p_id, new_arbiters.clone()).into_val(&env),
                sub_invokes: &[],
            },
        },
        MockAuth {
            address: &freelancer_addr,
            invoke: &MockAuthInvoke {
                contract: &contract_id,
                fn_name: "set_project_arbiters",
                args: (p_id, new_arbiters.clone()).into_val(&env),
                sub_invokes: &[],
            },
        },
    ]);

    escrow_client.set_project_arbiters(&p_id, &new_arbiters);
    let events = env.events().all();
    assert!(!events.is_empty());
    let updated = escrow_client.get_project(&p_id);
    assert_eq!(updated.arbiters, new_arbiters);
}

#[test]
fn test_accrue_yield_without_balance_reverts_atomically() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(TrustPayEscrow, ());
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let admin_addr = Address::generate(&env);
    let oracle_addr = Address::generate(&env);
    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract_v2(token_admin).address();
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    escrow_client.initialize(&admin_addr, &Some(oracle_addr.clone()));
    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let p_id = escrow_client.create_project(
        &client_addr,
        &Some(freelancer_addr),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &true,
    );

    // Oracle has 0 tokens — accrue_yield must fail atomically without mutating state
    let res = escrow_client.try_accrue_yield(&oracle_addr, &p_id, &500);
    assert!(res.is_err());

    let project = escrow_client.get_project(&p_id);
    assert_eq!(project.accrued_yield, 0);
    assert_eq!(escrow_client.get_locked_liability(&token_contract), 1000);
}

#[test]
fn test_accrue_yield_cross_project_principal_drain_prevented() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(TrustPayEscrow, ());
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let admin_addr = Address::generate(&env);
    let oracle_addr = Address::generate(&env);
    let treasury_addr = Address::generate(&env);
    let client_a = Address::generate(&env);
    let freelancer_a = Address::generate(&env);
    let client_b = Address::generate(&env);
    let freelancer_b = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract_v2(token_admin).address();
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    let token_client = token::Client::new(&env, &token_contract);

    escrow_client.initialize(&admin_addr, &Some(oracle_addr.clone()));
    escrow_client.set_treasury(&treasury_addr);

    token_admin_client.mint(&client_a, &1000);
    token_admin_client.mint(&client_b, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    let project_a = escrow_client.create_project(
        &client_a,
        &Some(freelancer_a.clone()),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &true,
    );
    let project_b = escrow_client.create_project(
        &client_b,
        &Some(freelancer_b.clone()),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );
    assert_eq!(escrow_client.get_locked_liability(&token_contract), 2000);

    // Accrue 500 yield on Project A backed by actual token deposit from oracle
    token_admin_client.mint(&oracle_addr, &500);
    escrow_client.accrue_yield(&oracle_addr, &project_a, &500);
    assert_eq!(escrow_client.get_locked_liability(&token_contract), 2500);
    assert_eq!(token_client.balance(&contract_id), 2500);

    // Settle Project A completely
    let deliverable = String::from_str(&env, "ipfs://QmProjectA");
    escrow_client.submit_milestone(&project_a, &0, &deliverable);
    escrow_client.approve_milestone(&project_a, &0, &None);

    // Project A payouts: 1000 to freelancer_a, 350 (70%) to client_a, 150 (30%) to treasury
    assert_eq!(token_client.balance(&freelancer_a), 1000);
    assert_eq!(token_client.balance(&client_a), 350);
    assert_eq!(token_client.balance(&treasury_addr), 150);

    // Project B's 1000 principal remains 100% intact and withdrawable
    assert_eq!(escrow_client.get_locked_liability(&token_contract), 1000);
    assert_eq!(token_client.balance(&contract_id), 1000);

    let deliverable_b = String::from_str(&env, "ipfs://QmProjectB");
    escrow_client.submit_milestone(&project_b, &0, &deliverable_b);
    escrow_client.approve_milestone(&project_b, &0, &None);

    assert_eq!(token_client.balance(&freelancer_b), 1000);
    assert_eq!(escrow_client.get_locked_liability(&token_contract), 0);
    assert_eq!(token_client.balance(&contract_id), 0);
}

#[test]
fn test_claim_expired_pending_funds_succeeds_past_deadline_and_grace() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(TrustPayEscrow, ());
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let admin_addr = Address::generate(&env);
    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract_v2(token_admin).address();
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    let token_client = token::Client::new(&env, &token_contract);

    escrow_client.initialize(&admin_addr, &None);
    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(400);
    amounts.push_back(600);

    env.ledger().set_timestamp(1000);
    let deadline: u64 = 5000;
    let p_id = escrow_client.create_project_with_deadline(
        &client_addr,
        &Some(freelancer_addr.clone()),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
        &Some(deadline),
    );

    // Freelancer completes milestone 0, then ghosts milestone 1
    let deliverable = String::from_str(&env, "ipfs://QmMilestone0");
    escrow_client.submit_milestone(&p_id, &0, &deliverable);
    escrow_client.approve_milestone(&p_id, &0, &None);
    assert_eq!(token_client.balance(&freelancer_addr), 400);

    // Advance past deadline + 7-day grace period
    env.ledger().set_timestamp(deadline + 7 * 86_400 + 1);
    escrow_client.claim_expired_pending_funds(&p_id);

    assert_eq!(token_client.balance(&client_addr), 600);
    assert_eq!(escrow_client.get_locked_liability(&token_contract), 0);
    let project = escrow_client.get_project(&p_id);
    assert_eq!(project.remaining_amount, 0);
    assert_eq!(project.state, ProjectState::Completed);
}

#[test]
#[should_panic(expected = "Deadline grace period has not elapsed")]
fn test_claim_expired_pending_funds_blocked_before_grace_period() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(TrustPayEscrow, ());
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let admin_addr = Address::generate(&env);
    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract_v2(token_admin).address();
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    escrow_client.initialize(&admin_addr, &None);
    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    env.ledger().set_timestamp(1000);
    let deadline: u64 = 5000;
    let p_id = escrow_client.create_project_with_deadline(
        &client_addr,
        &Some(freelancer_addr),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
        &Some(deadline),
    );

    // Exactly at deadline + grace_period (not past it)
    env.ledger().set_timestamp(deadline + 7 * 86_400);
    escrow_client.claim_expired_pending_funds(&p_id);
}

#[test]
#[should_panic(expected = "Cannot claim while a milestone is submitted for review")]
fn test_claim_expired_pending_funds_blocked_when_milestone_submitted() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(TrustPayEscrow, ());
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let admin_addr = Address::generate(&env);
    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract_v2(token_admin).address();
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    escrow_client.initialize(&admin_addr, &None);
    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    env.ledger().set_timestamp(1000);
    let deadline: u64 = 5000;
    let p_id = escrow_client.create_project_with_deadline(
        &client_addr,
        &Some(freelancer_addr),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
        &Some(deadline),
    );

    // Freelancer submits deliverable before deadline
    env.ledger().set_timestamp(4000);
    let deliverable = String::from_str(&env, "ipfs://QmSubmittedBeforeDeadline");
    escrow_client.submit_milestone(&p_id, &0, &deliverable);

    // Advance past deadline + grace period — client must still be blocked
    env.ledger().set_timestamp(deadline + 7 * 86_400 + 1);
    escrow_client.claim_expired_pending_funds(&p_id);
}

#[test]
fn test_extend_deadline_moves_expiry_forward() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(TrustPayEscrow, ());
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let admin_addr = Address::generate(&env);
    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract_v2(token_admin).address();
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);
    let token_client = token::Client::new(&env, &token_contract);

    escrow_client.initialize(&admin_addr, &None);
    token_admin_client.mint(&client_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    env.ledger().set_timestamp(1000);
    let p_id = escrow_client.create_project_with_deadline(
        &client_addr,
        &Some(freelancer_addr),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
        &Some(5000),
    );

    // Client extends deadline to 10_000
    escrow_client.extend_deadline(&p_id, &10_000);
    assert_eq!(escrow_client.get_project(&p_id).deadline, Some(10_000));

    // Claiming past old deadline + grace fails
    env.ledger().set_timestamp(5000 + 7 * 86_400 + 1);
    assert!(escrow_client.try_claim_expired_pending_funds(&p_id).is_err());

    // Claiming past new deadline + grace succeeds
    env.ledger().set_timestamp(10_000 + 7 * 86_400 + 1);
    escrow_client.claim_expired_pending_funds(&p_id);
    assert_eq!(token_client.balance(&client_addr), 1000);
}

mod mock_revocable_token {
    use soroban_sdk::{contract, contractimpl, contracttype, Address, Env};

    #[contracttype]
    pub enum TokenKey {
        Balance(Address),
        Frozen(Address),
    }

    #[contract]
    pub struct MockRevocableToken;

    #[contractimpl]
    impl MockRevocableToken {
        pub fn mint(env: Env, to: Address, amount: i128) {
            let cur: i128 = env
                .storage()
                .persistent()
                .get(&TokenKey::Balance(to.clone()))
                .unwrap_or(0);
            env.storage()
                .persistent()
                .set(&TokenKey::Balance(to), &(cur + amount));
        }

        pub fn freeze(env: Env, account: Address) {
            env.storage()
                .persistent()
                .set(&TokenKey::Frozen(account), &true);
        }

        pub fn unfreeze(env: Env, account: Address) {
            env.storage()
                .persistent()
                .remove(&TokenKey::Frozen(account));
        }

        pub fn balance(env: Env, id: Address) -> i128 {
            env.storage()
                .persistent()
                .get(&TokenKey::Balance(id))
                .unwrap_or(0)
        }

        pub fn transfer(env: Env, from: Address, to: Address, amount: i128) {
            from.require_auth();
            let from_frozen: bool = env
                .storage()
                .persistent()
                .get(&TokenKey::Frozen(from.clone()))
                .unwrap_or(false);
            let to_frozen: bool = env
                .storage()
                .persistent()
                .get(&TokenKey::Frozen(to.clone()))
                .unwrap_or(false);
            assert!(!from_frozen, "Source account trustline frozen");
            assert!(!to_frozen, "Destination account trustline frozen");
            assert!(amount >= 0, "Negative transfer amount");

            let from_bal = Self::balance(env.clone(), from.clone());
            assert!(from_bal >= amount, "Insufficient balance");
            env.storage()
                .persistent()
                .set(&TokenKey::Balance(from), &(from_bal - amount));

            let to_bal = Self::balance(env.clone(), to.clone());
            env.storage()
                .persistent()
                .set(&TokenKey::Balance(to), &(to_bal + amount));
        }
    }
}

#[test]
fn test_arbiter_staking_and_get_arbiter_info() {
    let env = Env::default();
    env.mock_all_auths();

    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(TrustPayEscrow, ());
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let admin_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let stake_token = env.register_stellar_asset_contract_v2(token_admin).address();
    let stake_admin_client = token::StellarAssetClient::new(&env, &stake_token);
    let stake_token_client = token::Client::new(&env, &stake_token);

    escrow_client.initialize(&admin_addr, &None);
    escrow_client.configure_arbiter_staking(&stake_token, &1000, &2500);

    let cfg = escrow_client.get_arbiter_staking_config().unwrap();
    assert_eq!(cfg.stake_token, stake_token);
    assert_eq!(cfg.min_arbiter_stake, 1000);
    assert_eq!(cfg.inactivity_slash_bps, 2500);
    assert_eq!(cfg.unbonding_period, UNBONDING_COOLDOWN_SECS);

    stake_admin_client.mint(&arbiter_addr, &1500);

    // Below min_arbiter_stake fails
    assert!(escrow_client.try_stake_arbiter(&arbiter_addr, &999).is_err());
    assert!(escrow_client.get_arbiter_info(&arbiter_addr).is_none());

    // Posting min_arbiter_stake succeeds and adds arbiter to ApprovedArbiters
    escrow_client.stake_arbiter(&arbiter_addr, &1000);
    let info = escrow_client.get_arbiter_info(&arbiter_addr).unwrap();
    assert_eq!(info.staked_amount, 1000);
    assert_eq!(info.active_disputes_count, 0);
    assert_eq!(info.unstake_unlock_at, 0);
    assert_eq!(info.rulings_completed, 0);
    assert_eq!(info.slashed_total, 0);
    assert!(escrow_client.get_approved_arbiters().contains(&arbiter_addr));
    assert_eq!(escrow_client.get_locked_liability(&stake_token), 1000);
    assert_eq!(stake_token_client.balance(&contract_id), 1000);

    // Topping up stake succeeds
    escrow_client.stake_arbiter(&arbiter_addr, &500);
    assert_eq!(escrow_client.get_arbiter_info(&arbiter_addr).unwrap().staked_amount, 1500);
    assert_eq!(escrow_client.get_locked_liability(&stake_token), 1500);
}

#[test]
fn test_arbiter_unbonding_cooldown_enforcement() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(TrustPayEscrow, ());
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let admin_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let stake_token = env.register_stellar_asset_contract_v2(token_admin).address();
    let stake_admin_client = token::StellarAssetClient::new(&env, &stake_token);
    let stake_token_client = token::Client::new(&env, &stake_token);

    escrow_client.initialize(&admin_addr, &None);
    escrow_client.configure_arbiter_staking(&stake_token, &1000, &2000);
    stake_admin_client.mint(&arbiter_addr, &1000);

    env.ledger().set_timestamp(10_000);
    escrow_client.stake_arbiter(&arbiter_addr, &1000);
    assert!(escrow_client.get_approved_arbiters().contains(&arbiter_addr));

    // Cannot finalize before requesting unstake
    assert!(escrow_client.try_finalize_unstake(&arbiter_addr).is_err());

    // Request unstake -> immediately removed from ApprovedArbiters, cooldown set to +7 days
    escrow_client.request_unstake(&arbiter_addr);
    assert!(!escrow_client.get_approved_arbiters().contains(&arbiter_addr));
    let expected_unlock = 10_000 + UNBONDING_COOLDOWN_SECS;
    assert_eq!(
        escrow_client.get_arbiter_info(&arbiter_addr).unwrap().unstake_unlock_at,
        expected_unlock
    );

    // Duplicate unstake request fails
    assert!(escrow_client.try_request_unstake(&arbiter_addr).is_err());

    // Finalize 1 second before cooldown expires MUST fail
    env.ledger().set_timestamp(expected_unlock - 1);
    assert!(escrow_client.try_finalize_unstake(&arbiter_addr).is_err());

    // Finalize once cooldown elapses succeeds and returns collateral
    env.ledger().set_timestamp(expected_unlock);
    let withdrawn = escrow_client.finalize_unstake(&arbiter_addr);
    assert_eq!(withdrawn, 1000);
    assert_eq!(stake_token_client.balance(&arbiter_addr), 1000);
    assert_eq!(escrow_client.get_locked_liability(&stake_token), 0);

    let info_after = escrow_client.get_arbiter_info(&arbiter_addr).unwrap();
    assert_eq!(info_after.staked_amount, 0);
    assert_eq!(info_after.unstake_unlock_at, 0);
}

#[test]
fn test_arbiter_unstake_blocked_during_active_disputes() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(TrustPayEscrow, ());
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let token_admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(token_admin.clone());
    let token_contract = sac.address();
    let token_client = token::Client::new(&env, &token_contract);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    let admin_addr = Address::generate(&env);
    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arbiter_addr = Address::generate(&env);

    escrow_client.initialize(&admin_addr, &None);
    escrow_client.configure_arbiter_staking(&token_contract, &1000, &2000);

    token_admin_client.mint(&arbiter_addr, &1000);
    token_admin_client.mint(&client_addr, &500);

    escrow_client.stake_arbiter(&arbiter_addr, &1000);

    let mut amounts = Vec::new(&env);
    amounts.push_back(500);

    let p_id = escrow_client.create_project(
        &client_addr,
        &Some(freelancer_addr.clone()),
        &arbiter_addr,
        &token_contract,
        &amounts,
        &false,
    );

    // Raising dispute locks arbiter against unstaking
    env.ledger().set_timestamp(5_000);
    escrow_client.raise_dispute(&client_addr, &p_id);
    assert_eq!(
        escrow_client.get_arbiter_info(&arbiter_addr).unwrap().active_disputes_count,
        1
    );
    assert!(escrow_client.try_request_unstake(&arbiter_addr).is_err());

    // Resolving dispute clears active_disputes_count and increments rulings_completed
    escrow_client.resolve_dispute(&p_id, &200, &300, &None);
    let info = escrow_client.get_arbiter_info(&arbiter_addr).unwrap();
    assert_eq!(info.active_disputes_count, 0);
    assert_eq!(info.rulings_completed, 1);

    // Unstake now succeeds after 7-day cooldown
    escrow_client.request_unstake(&arbiter_addr);
    env.ledger().set_timestamp(5_000 + UNBONDING_COOLDOWN_SECS);
    assert_eq!(escrow_client.finalize_unstake(&arbiter_addr), 1000);
    assert_eq!(token_client.balance(&arbiter_addr), 1000);
    assert_eq!(escrow_client.get_locked_liability(&token_contract), 0);
}

#[test]
fn test_arbiter_14_day_inactivity_slashing_accounting() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(TrustPayEscrow, ());
    let escrow_client = TrustPayEscrowClient::new(&env, &contract_id);

    let token_admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(token_admin.clone());
    let token_contract = sac.address();
    let token_client = token::Client::new(&env, &token_contract);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_contract);

    let admin_addr = Address::generate(&env);
    let treasury_addr = Address::generate(&env);
    let client_addr = Address::generate(&env);
    let freelancer_addr = Address::generate(&env);
    let arb1 = Address::generate(&env);
    let arb2 = Address::generate(&env);
    let arb3 = Address::generate(&env);

    escrow_client.initialize(&admin_addr, &None);
    escrow_client.set_treasury(&treasury_addr);
    // 20% (2000 bps) inactivity slash penalty, min stake 1000
    escrow_client.configure_arbiter_staking(&token_contract, &1000, &2000);

    token_admin_client.mint(&arb1, &1000);
    token_admin_client.mint(&arb2, &1000);
    token_admin_client.mint(&arb3, &1000);
    token_admin_client.mint(&client_addr, &1000);

    escrow_client.stake_arbiter(&arb1, &1000);
    escrow_client.stake_arbiter(&arb2, &1000);
    escrow_client.stake_arbiter(&arb3, &1000);

    let mut panel = Vec::new(&env);
    panel.push_back(arb1.clone());
    panel.push_back(arb2.clone());
    panel.push_back(arb3.clone());

    let mut amounts = Vec::new(&env);
    amounts.push_back(1000);

    env.ledger().set_timestamp(1000);
    let p_id = escrow_client.create_project_multisig(
        &client_addr,
        &Some(freelancer_addr.clone()),
        &panel,
        &token_contract,
        &amounts,
        &false,
    );

    // Raise dispute: all 3 assigned arbiters have active_disputes_count == 1
    escrow_client.raise_dispute(&client_addr, &p_id);
    assert_eq!(escrow_client.get_arbiter_info(&arb1).unwrap().active_disputes_count, 1);
    assert_eq!(escrow_client.get_arbiter_info(&arb2).unwrap().active_disputes_count, 1);
    assert_eq!(escrow_client.get_arbiter_info(&arb3).unwrap().active_disputes_count, 1);

    // Only arb1 casts a ruling vote; arb2 and arb3 abandon the dispute completely
    let resolved = escrow_client.submit_dispute_ruling(&arb1, &p_id, &500, &500, &None);
    assert!(!resolved);

    // Advance 14 days and execute timeout settlement
    env.ledger().set_timestamp(1000 + 14 * 86_400);
    escrow_client.resolve_dispute_timeout(&p_id, &true, &None);

    // Escrow settled 50/50 cleanly
    assert_eq!(token_client.balance(&client_addr), 500);
    assert_eq!(token_client.balance(&freelancer_addr), 500);

    // arb1 voted -> 0 slash, retains 1000 bond and ApprovedArbiters status
    let info1 = escrow_client.get_arbiter_info(&arb1).unwrap();
    assert_eq!(info1.staked_amount, 1000);
    assert_eq!(info1.slashed_total, 0);
    assert_eq!(info1.active_disputes_count, 0);
    assert!(escrow_client.get_approved_arbiters().contains(&arb1));

    // arb2 and arb3 cast zero votes -> each slashed 20% (200), left with 800, removed from ApprovedArbiters
    let info2 = escrow_client.get_arbiter_info(&arb2).unwrap();
    assert_eq!(info2.staked_amount, 800);
    assert_eq!(info2.slashed_total, 200);
    assert_eq!(info2.active_disputes_count, 0);
    assert!(!escrow_client.get_approved_arbiters().contains(&arb2));

    let info3 = escrow_client.get_arbiter_info(&arb3).unwrap();
    assert_eq!(info3.staked_amount, 800);
    assert_eq!(info3.slashed_total, 200);
    assert_eq!(info3.active_disputes_count, 0);
    assert!(!escrow_client.get_approved_arbiters().contains(&arb3));

    // Treasury received 400 slashed tokens; remaining contract balance == remaining bonds (2600)
    assert_eq!(token_client.balance(&treasury_addr), 400);
    assert_eq!(escrow_client.get_locked_liability(&token_contract), 2600);
    assert_eq!(token_client.balance(&contract_id), 2600);

    // Slashed arbiter can still unbond remaining 800 after 7-day cooldown
    escrow_client.request_unstake(&arb2);
    env.ledger().set_timestamp(1000 + 14 * 86_400 + UNBONDING_COOLDOWN_SECS);
    assert_eq!(escrow_client.finalize_unstake(&arb2), 800);
    assert_eq!(token_client.balance(&arb2), 800);
    assert_eq!(escrow_client.get_locked_liability(&token_contract), 1800);
}

#[contract]
pub struct MockCustomAccount;

use soroban_sdk::auth::CustomAccountInterface;

#[contractimpl]
impl CustomAccountInterface for MockCustomAccount {
    type Signature = soroban_sdk::Val;
    type Error = soroban_sdk::Error;

    fn __check_auth(
        env: Env,
        _signature_payload: soroban_sdk::crypto::Hash<32>,
        _signatures: Self::Signature,
        _auth_contexts: Vec<soroban_sdk::auth::Context>,
    ) -> Result<(), Self::Error> {
        let key = symbol_short!("auths");
        let count: u32 = env.storage().instance().get(&key).unwrap_or(0);
        env.storage().instance().set(&key, &(count + 1));
        Ok(())
    }
}

#[contractimpl]
impl MockCustomAccount {
    pub fn auth_count(env: Env) -> u32 {
        env.storage().instance().get(&symbol_short!("auths")).unwrap_or(0)
    }
}

#[contract]
pub struct MockDaoExecutor;

#[contractimpl]
impl MockDaoExecutor {
    fn authorize_token_transfer(env: &Env, token: &Address, escrow_id: &Address, amounts: &Vec<i128>) {
        use soroban_sdk::auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation};
        use soroban_sdk::IntoVal;
        let mut total: i128 = 0;
        for a in amounts.iter() {
            total += a;
        }
        let sub = SubContractInvocation {
            context: ContractContext {
                contract: token.clone(),
                fn_name: symbol_short!("transfer"),
                args: soroban_sdk::vec![
                    env,
                    env.current_contract_address().into_val(env),
                    escrow_id.into_val(env),
                    total.into_val(env),
                ],
            },
            sub_invocations: soroban_sdk::vec![env],
        };
        env.authorize_as_current_contract(soroban_sdk::vec![
            env,
            InvokerContractAuthEntry::Contract(sub),
        ]);
    }

    pub fn create_project(
        env: Env,
        escrow_id: Address,
        freelancer: Option<Address>,
        arbiter: Address,
        token: Address,
        amounts: Vec<i128>,
    ) -> u64 {
        Self::authorize_token_transfer(&env, &token, &escrow_id, &amounts);
        let client = TrustPayEscrowClient::new(&env, &escrow_id);
        client.create_project(
            &env.current_contract_address(),
            &freelancer,
            &arbiter,
            &token,
            &amounts,
            &false,
        )
    }

    pub fn create_project_multisig(
        env: Env,
        escrow_id: Address,
        freelancer: Option<Address>,
        arbiters: Vec<Address>,
        token: Address,
        amounts: Vec<i128>,
    ) -> u64 {
        Self::authorize_token_transfer(&env, &token, &escrow_id, &amounts);
        let client = TrustPayEscrowClient::new(&env, &escrow_id);
        client.create_project_multisig(
            &env.current_contract_address(),
            &freelancer,
            &arbiters,
            &token,
            &amounts,
            &false,
        )
    }

    pub fn lock_escrow(
        env: Env,
        escrow_id: Address,
        freelancer: Address,
        arbiter: Address,
        token: Address,
        amounts: Vec<i128>,
    ) -> u64 {
        Self::authorize_token_transfer(&env, &token, &escrow_id, &amounts);
        let client = TrustPayEscrowClient::new(&env, &escrow_id);
        client.lock_escrow(
            &env.current_contract_address(),
            &freelancer,
            &arbiter,
            &token,
            &amounts,
            &false,
        )
    }

    pub fn assign_freelancer(env: Env, escrow_id: Address, project_id: u64, freelancer: Address) {
        let client = TrustPayEscrowClient::new(&env, &escrow_id);
        client.assign_freelancer(&project_id, &freelancer);
    }

    pub fn approve_milestone(env: Env, escrow_id: Address, project_id: u64, milestone_index: u32) {
        let client = TrustPayEscrowClient::new(&env, &escrow_id);
        client.approve_milestone(&project_id, &milestone_index, &None);
    }

    pub fn cancel_unassigned_project(env: Env, escrow_id: Address, project_id: u64) {
        let client = TrustPayEscrowClient::new(&env, &escrow_id);
        client.cancel_unassigned_project(&project_id);
    }

    pub fn submit_milestone(env: Env, escrow_id: Address, project_id: u64, milestone_index: u32, hash: String) {
        let client = TrustPayEscrowClient::new(&env, &escrow_id);
        client.submit_milestone(&project_id, &milestone_index, &hash);
    }

    pub fn raise_dispute(env: Env, escrow_id: Address, project_id: u64) {
        let client = TrustPayEscrowClient::new(&env, &escrow_id);
        client.raise_dispute(&env.current_contract_address(), &project_id);
    }

    pub fn resolve_dispute(
        env: Env,
        escrow_id: Address,
        project_id: u64,
        client_amount: i128,
        freelancer_amount: i128,
    ) {
        let client = TrustPayEscrowClient::new(&env, &escrow_id);
        client.resolve_dispute(&project_id, &client_amount, &freelancer_amount, &None);
    }
}

#[test]
fn test_dao_executor_contract_full_escrow_lifecycle() {
    let env = Env::default();

    let escrow_id = env.register(TrustPayEscrow, ());
    let escrow_client = TrustPayEscrowClient::new(&env, &escrow_id);

    let dao_client_id = env.register(MockDaoExecutor, ());
    let dao_client = MockDaoExecutorClient::new(&env, &dao_client_id);

    let dao_freelancer_id = env.register(MockDaoExecutor, ());
    let dao_freelancer = MockDaoExecutorClient::new(&env, &dao_freelancer_id);

    let dao_arbiter_id = env.register(MockDaoExecutor, ());
    let dao_arbiter = MockDaoExecutorClient::new(&env, &dao_arbiter_id);

    let token_admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(token_admin.clone());
    let token_id = sac.address();
    let token_client = token::Client::new(&env, &token_id);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_id);

    env.mock_all_auths();
    token_admin_client.mint(&dao_client_id, &2500);
    env.set_auths(&[]);

    let mut amounts = Vec::new(&env);
    amounts.push_back(500);
    amounts.push_back(500);

    // 1. DAO Executor funds unassigned project via cross-contract invocation, assigns DAO freelancer, approves milestone 0
    let p1 = dao_client.create_project(&escrow_id, &None, &dao_arbiter_id, &token_id, &amounts);
    dao_client.assign_freelancer(&escrow_id, &p1, &dao_freelancer_id);
    dao_freelancer.submit_milestone(&escrow_id, &p1, &0, &String::from_str(&env, "ipfs://dao-deliverable-1"));
    dao_client.approve_milestone(&escrow_id, &p1, &0);
    assert_eq!(token_client.balance(&dao_freelancer_id), 500);

    // DAO Client raises dispute, DAO Arbiter resolves remaining 500 (200 back to DAO client, 300 to DAO freelancer)
    dao_client.raise_dispute(&escrow_id, &p1);
    dao_arbiter.resolve_dispute(&escrow_id, &p1, &200, &300);
    assert_eq!(token_client.balance(&dao_freelancer_id), 800);
    assert_eq!(token_client.balance(&dao_client_id), 1700);

    // 2. DAO Executor funds & cancels an unassigned project via create_project_multisig + cancel_unassigned_project
    let mut arbiters = Vec::new(&env);
    arbiters.push_back(dao_arbiter_id.clone());
    arbiters.push_back(Address::generate(&env));
    let mut single_amount = Vec::new(&env);
    single_amount.push_back(600);
    let p2 = dao_client.create_project_multisig(&escrow_id, &None, &arbiters, &token_id, &single_amount);
    assert_eq!(token_client.balance(&dao_client_id), 1100);
    dao_client.cancel_unassigned_project(&escrow_id, &p2);
    assert_eq!(token_client.balance(&dao_client_id), 1700);

    // 3. DAO Executor funds & settles via lock_escrow (verifying no duplicate require_auth panic)
    let p3 = dao_client.lock_escrow(&escrow_id, &dao_freelancer_id, &dao_arbiter_id, &token_id, &single_amount);
    dao_freelancer.submit_milestone(&escrow_id, &p3, &0, &String::from_str(&env, "ipfs://dao-lock-escrow"));
    dao_client.approve_milestone(&escrow_id, &p3, &0);
    assert_eq!(token_client.balance(&dao_freelancer_id), 1400);
    assert_eq!(escrow_client.get_project(&p3).state, ProjectState::Completed);
}

#[test]
fn test_custom_account_check_auth_end_to_end() {
    use soroban_sdk::xdr::{
        InvokeContractArgs, ScAddress, ScVal, SorobanAddressCredentials,
        SorobanAuthorizationEntry, SorobanAuthorizedFunction, SorobanAuthorizedInvocation,
        SorobanCredentials,
    };
    use soroban_sdk::{IntoVal, TryFromVal};

    let env = Env::default();

    let escrow_id = env.register(TrustPayEscrow, ());
    let escrow_client = TrustPayEscrowClient::new(&env, &escrow_id);

    let wallet_client_id = env.register(MockCustomAccount, ());
    let wallet_client = MockCustomAccountClient::new(&env, &wallet_client_id);

    let wallet_freelancer_id = env.register(MockCustomAccount, ());
    let wallet_freelancer = MockCustomAccountClient::new(&env, &wallet_freelancer_id);

    let arbiter_addr = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(token_admin.clone());
    let token_id = sac.address();
    let token_client = token::Client::new(&env, &token_id);
    let token_admin_client = token::StellarAssetClient::new(&env, &token_id);

    env.mock_all_auths();
    token_admin_client.mint(&wallet_client_id, &1000);
    env.set_auths(&[]);

    let mut amounts = Vec::new(&env);
    amounts.push_back(400);
    let empty_sub = soroban_sdk::xdr::VecM::default();
    let to_sc_val = |v: soroban_sdk::Val| -> ScVal { ScVal::try_from_val(&env, &v).unwrap() };
    let to_sc_addr = |a: &Address| -> ScAddress {
        match to_sc_val(a.to_val()) {
            ScVal::Address(sc) => sc,
            _ => panic!("expected ScVal::Address"),
        }
    };

    // Helper to build a real SorobanAuthorizationEntry that triggers CustomAccountInterface::__check_auth
    let build_auth = |signer: &Address,
                      nonce: i64,
                      contract: &Address,
                      fn_name: &str,
                      sc_args: soroban_sdk::xdr::VecM<ScVal>,
                      sub_invocations: soroban_sdk::xdr::VecM<SorobanAuthorizedInvocation>|
     -> SorobanAuthorizationEntry {
        SorobanAuthorizationEntry {
            credentials: SorobanCredentials::Address(SorobanAddressCredentials {
                address: to_sc_addr(signer),
                nonce,
                signature_expiration_ledger: 1000,
                signature: ScVal::Void,
            }),
            root_invocation: SorobanAuthorizedInvocation {
                function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
                    contract_address: to_sc_addr(contract),
                    function_name: fn_name.try_into().unwrap(),
                    args: sc_args,
                }),
                sub_invocations,
            },
        }
    };

    // 1. Custom Account client funds via lock_escrow (includes token.transfer sub-invocation)
    let transfer_sub = SorobanAuthorizedInvocation {
        function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
            contract_address: to_sc_addr(&token_id),
            function_name: "transfer".try_into().unwrap(),
            args: [
                to_sc_val(wallet_client_id.to_val()),
                to_sc_val(escrow_id.to_val()),
                to_sc_val(400_i128.into_val(&env)),
            ]
            .as_slice()
            .try_into()
            .unwrap(),
        }),
        sub_invocations: empty_sub.clone(),
    };

    env.set_auths(&[build_auth(
        &wallet_client_id,
        1,
        &escrow_id,
        "lock_escrow",
        [
            to_sc_val(wallet_client_id.to_val()),
            to_sc_val(wallet_freelancer_id.to_val()),
            to_sc_val(arbiter_addr.to_val()),
            to_sc_val(token_id.to_val()),
            to_sc_val(amounts.to_val()),
            to_sc_val(false.into_val(&env)),
        ]
        .as_slice()
        .try_into()
        .unwrap(),
        [transfer_sub].as_slice().try_into().unwrap(),
    )]);

    let project_id = escrow_client.lock_escrow(
        &wallet_client_id,
        &wallet_freelancer_id,
        &arbiter_addr,
        &token_id,
        &amounts,
        &false,
    );
    assert_eq!(wallet_client.auth_count(), 1);

    // 2. Custom Account freelancer submits milestone (triggers __check_auth on freelancer wallet)
    let deliverable = String::from_str(&env, "ipfs://custom-account-deliverable");

    env.set_auths(&[build_auth(
        &wallet_freelancer_id,
        1,
        &escrow_id,
        "submit_milestone",
        [
            to_sc_val(project_id.into_val(&env)),
            to_sc_val(0_u32.into_val(&env)),
            to_sc_val(deliverable.to_val()),
        ]
        .as_slice()
        .try_into()
        .unwrap(),
        empty_sub.clone(),
    )]);
    escrow_client.submit_milestone(&project_id, &0, &deliverable);
    assert_eq!(wallet_freelancer.auth_count(), 1);

    // 3. Custom Account client approves milestone & settles payout to Custom Account freelancer
    env.set_auths(&[build_auth(
        &wallet_client_id,
        2,
        &escrow_id,
        "approve_milestone",
        [
            to_sc_val(project_id.into_val(&env)),
            to_sc_val(0_u32.into_val(&env)),
            to_sc_val(Option::<Address>::None.into_val(&env)),
        ]
        .as_slice()
        .try_into()
        .unwrap(),
        empty_sub,
    )]);
    escrow_client.approve_milestone(&project_id, &0, &None);

    assert_eq!(wallet_client.auth_count(), 2);
    assert_eq!(token_client.balance(&wallet_freelancer_id), 400);
    assert_eq!(escrow_client.get_project(&project_id).state, ProjectState::Completed);
}



