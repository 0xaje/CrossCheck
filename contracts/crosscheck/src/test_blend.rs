//! Runs the real Blend v2 contracts (Blend's release WASMs: pool, backstop,
//! pool factory, emitter, comet; see testdata/blend/NOTICE.md) against Crosscheck.
//!
//! Two pools share the same assets and price sources. Pool S reads the
//! DEX-derived feed directly, as the YieldBlox pool effectively did
//! (single source; its 10% max_dev compared the feed only with itself).
//! Pool G reads Crosscheck, which needs the DEX feed and a slow-moving
//! reference feed to agree within 2%.
extern crate std;

use crate::test::{MockOracle, MockOracleClient, NOW};
use crate::*;
use crate::blend_fixture::{default_reserve_config, pool, BlendFixture};
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, BytesN as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec, Address, BytesN, Env, String, Vec,
};

const SUPPLY: i128 = 100_000_0000000; // 100k USDC per pool
const REF_HEARTBEAT: u64 = 86_400;
const DEX_HEARTBEAT: u64 = 900;

struct World<'a> {
    env: Env,
    usdc: Address,
    ustry: Address,
    dex: MockOracleClient<'a>, // 14 dp, base USD
    reference: MockOracleClient<'a>, // 8 dp, base USD
    third: MockOracleClient<'a>, // 7 dp, base USD; a source only in world_three
    cc: CrosscheckClient<'a>,
    pool_s: pool::Client<'a>,
    pool_g: pool::Client<'a>,
}

fn req(request_type: u32, address: &Address, amount: i128) -> pool::Request {
    pool::Request {
        request_type,
        address: address.clone(),
        amount,
    }
}

fn deploy_pool<'a>(
    env: &Env,
    blend: &BlendFixture<'a>,
    admin: &Address,
    oracle: &Address,
    assets: &[&Address],
) -> pool::Client<'a> {
    let id = blend.pool_factory.deploy(
        admin,
        &String::from_str(env, "test"),
        &BytesN::<32>::random(env),
        oracle,
        &0_1000000,
        &4,
        &1_0000000,
    );
    let p = pool::Client::new(env, &id);
    for a in assets {
        p.queue_set_reserve(a, &default_reserve_config());
        p.set_reserve(a);
    }
    blend.backstop.deposit(admin, &id, &50_000_0000000);
    p.set_status(&3);
    p.update_status();
    p
}

fn world<'a>() -> World<'a> {
    world_with(0, false)
}

fn world_with_hold<'a>(hold_secs: u64) -> World<'a> {
    world_with(hold_secs, false)
}

/// Like `world`, with a third independent source in every feed.
fn world_three<'a>() -> World<'a> {
    world_with(0, true)
}

fn world_with<'a>(hold_secs: u64, three: bool) -> World<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| {
        l.timestamp = NOW;
        l.sequence_number = 100;
        l.min_persistent_entry_ttl = 500_000;
        l.min_temp_entry_ttl = 500_000;
        l.max_entry_ttl = 3_110_400;
    });
    env.cost_estimate().budget().reset_unlimited();

    let admin = Address::generate(&env);
    let blnd = env.register_stellar_asset_contract_v2(admin.clone()).address();
    let usdc = env.register_stellar_asset_contract_v2(admin.clone()).address();
    let ustry = env.register_stellar_asset_contract_v2(admin.clone()).address();
    let blend = BlendFixture::deploy(&env, &admin, &blnd, &usdc);
    env.cost_estimate().budget().reset_unlimited();

    let dex = MockOracleClient::new(&env, &env.register(MockOracle, (14u32,)));
    let reference = MockOracleClient::new(&env, &env.register(MockOracle, (8u32,)));
    let a_usdc = Asset::Stellar(usdc.clone());
    let a_ustry = Asset::Stellar(ustry.clone());
    dex.set(&a_usdc, &100_000_000_000_000, &NOW);
    dex.set(&a_ustry, &106_000_000_000_000, &NOW); // $1.06
    reference.set(&a_usdc, &100_000_000, &NOW);
    reference.set(&a_ustry, &106_000_000, &(NOW - 7_000)); // $1.06, ~2h old
    let third = MockOracleClient::new(&env, &env.register(MockOracle, (7u32,)));
    third.set(&a_usdc, &10_000_000, &NOW);
    third.set(&a_ustry, &10_610_000, &NOW); // $1.061

    // Both assets priced from the DEX feed plus a slow reference feed, set at
    // deployment; later changes would wait for the 1-hour timelock.
    let feeds = Vec::from_array(
        &env,
        [&a_usdc, &a_ustry].map(|a| InitialFeed {
            asset: a.clone(),
            config: FeedConfig {
                sources: {
                    let mut v = vec![
                        &env,
                        SourceConfig {
                            oracle: dex.address.clone(),
                            asset: a.clone(),
                            heartbeat: DEX_HEARTBEAT,
                        },
                        SourceConfig {
                            oracle: reference.address.clone(),
                            asset: a.clone(),
                            heartbeat: REF_HEARTBEAT,
                        },
                    ];
                    if three {
                        v.push_back(SourceConfig {
                            oracle: third.address.clone(),
                            asset: a.clone(),
                            heartbeat: DEX_HEARTBEAT,
                        });
                    }
                    v
                },
                min_sources: 2,
                max_dev_bps: 200,
                hold_secs,
            },
        }),
    );
    let cc = CrosscheckClient::new(
        &env,
        &env.register(
            Crosscheck,
            (admin.clone(), Asset::Other(symbol_short!("USD")), 7u32, 3_600u64, feeds),
        ),
    );

    let pool_s = deploy_pool(&env, &blend, &admin, &dex.address, &[&usdc, &ustry]);
    let pool_g = deploy_pool(&env, &blend, &admin, &cc.address, &[&usdc, &ustry]);

    // A lender supplies 100k USDC to each pool.
    let lender = Address::generate(&env);
    StellarAssetClient::new(&env, &usdc).mint(&lender, &(2 * SUPPLY));
    for p in [&pool_s, &pool_g] {
        p.submit(&lender, &lender, &lender, &vec![&env, req(0, &usdc, SUPPLY)]);
    }

    World {
        env,
        usdc,
        ustry,
        dex,
        reference,
        third,
        cc,
        pool_s,
        pool_g,
    }
}

fn borrower<'a>(w: &World<'a>, ustry_amount: i128) -> Address {
    let u = Address::generate(&w.env);
    StellarAssetClient::new(&w.env, &w.ustry).mint(&u, &(2 * ustry_amount));
    u
}

/// Experiment question 1: does a Blend v2 pool accept Crosscheck as its oracle
/// and run deposits and borrows through it?
#[test]
fn blend_pool_runs_on_crosscheck() {
    let w = world();
    let u = borrower(&w, 1_000_0000000);
    let usdc = TokenClient::new(&w.env, &w.usdc);
    // 1,000 USTRY ($1,060) as collateral, borrow 500 USDC (c_factor 0.75 * l_factor 0.75 limit ~ $596).
    let reqs = vec![
        &w.env,
        req(2, &w.ustry, 1_000_0000000),
        req(4, &w.usdc, 500_0000000),
    ];
    w.pool_g.submit(&u, &u, &u, &reqs);
    assert_eq!(usdc.balance(&u), 500_0000000);
    let pos = w.pool_g.get_positions(&u);
    assert_eq!(pos.collateral.len(), 1);
    assert_eq!(pos.liabilities.len(), 1);

    // Repay and withdraw, also priced through Crosscheck.
    w.pool_g.submit(
        &u,
        &u,
        &u,
        &vec![
            &w.env,
            req(5, &w.usdc, 500_0000000), // same ledger, so no interest has accrued
            req(3, &w.ustry, 1_000_0000000),
        ],
    );
    assert_eq!(w.pool_g.get_positions(&u).liabilities.len(), 0);
}

/// The attack replay: the DEX-derived feed is pushed ~100x and stays there
/// across windows. The single-source pool lends against it; the crosschecked pool
/// refuses.
#[test]
fn attack_replay_single_source_drained_crosscheck_refuses() {
    let w = world();
    let usdc = TokenClient::new(&w.env, &w.usdc);
    let a_ustry = Asset::Stellar(w.ustry.clone());

    // Manipulation: $1.06 -> $106.73 on the DEX-derived feed, now and in the next window.
    w.dex.set(&a_ustry, &10_673_000_000_000_000, &NOW);

    let attacker = borrower(&w, 1_500_0000000);
    let attack = vec![
        &w.env,
        req(2, &w.ustry, 1_500_0000000), // ~$1,590 of real value
        req(4, &w.usdc, 85_000_0000000), // borrow 85k USDC
    ];

    // Single-source pool: succeeds. 1,500 USTRY at $106.73 * 0.75 * 0.75 ~= $90k borrow limit.
    w.pool_s.submit(&attacker, &attacker, &attacker, &attack);
    assert_eq!(usdc.balance(&attacker), 85_000_0000000);

    // Crosschecked pool: the same request fails because Crosscheck returns no price.
    let r = w
        .pool_g
        .try_submit(&attacker, &attacker, &attacker, &attack);
    assert!(r.is_err());
    assert_eq!(w.cc.check(&a_ustry).verdict, Verdict::Disagreement);
    assert_eq!(usdc.balance(&attacker), 85_000_0000000); // nothing more from pool G
    std::println!(
        "attack replay: single-source pool lent 85,000 USDC against ~$1,590 of USTRY; crosschecked pool refused"
    );
}

/// The cost side, stated openly: while sources disagree, the crosschecked pool
/// cannot price USTRY for anyone. Once the feed recovers, it works again.
#[test]
fn crosschecked_pool_pauses_then_recovers() {
    let w = world();
    let a_ustry = Asset::Stellar(w.ustry.clone());
    let u = borrower(&w, 1_000_0000000);
    let reqs = vec![
        &w.env,
        req(2, &w.ustry, 1_000_0000000),
        req(4, &w.usdc, 500_0000000),
    ];

    w.dex.set(&a_ustry, &10_673_000_000_000_000, &NOW);
    assert!(w.pool_g.try_submit(&u, &u, &u, &reqs).is_err());

    // Five minutes later the DEX feed is back near fair value.
    w.env.ledger().with_mut(|l| {
        l.timestamp = NOW + 300;
        l.sequence_number += 60;
    });
    w.dex.set(&a_ustry, &106_100_000_000_000, &(NOW + 300));
    w.pool_g.submit(&u, &u, &u, &reqs);
    assert_eq!(TokenClient::new(&w.env, &w.usdc).balance(&u), 500_0000000);
}

/// A stale reference feed alone does not stop the pool when the reference's
/// own heartbeat allows it, which is the RedStone-style case.
#[test]
fn slow_reference_within_heartbeat_is_accepted() {
    let w = world();
    let a_ustry = Asset::Stellar(w.ustry.clone());
    w.reference.set(&a_ustry, &105_900_000, &(NOW - 20 * 3_600)); // 20h old
    let p = w.cc.lastprice(&a_ustry).unwrap();
    assert_eq!(p.timestamp, NOW - 20 * 3_600);
    let u = borrower(&w, 1_000_0000000);
    w.pool_g.submit(
        &u,
        &u,
        &u,
        &vec![&w.env, req(2, &w.ustry, 1_000_0000000), req(4, &w.usdc, 400_0000000)],
    );
}

/// D4, the opt-in fallback, on a real Blend pool: during the attack the pool
/// keeps pricing USTRY at the last agreed price ($1.06), so ordinary users
/// and liquidators can still act, while the attacker's 85k borrow is still
/// refused because $1.06 collateral cannot support it.
#[test]
fn fallback_keeps_the_pool_usable_at_the_honest_price_during_an_attack() {
    let w = world_with_hold(600);
    let a_ustry = Asset::Stellar(w.ustry.clone());
    // Sources agree; this read records the agreed price.
    assert_eq!(w.cc.lastprice(&a_ustry).unwrap().price, 1_0600000);

    w.env.ledger().with_mut(|l| {
        l.timestamp = NOW + 120;
        l.sequence_number += 24;
    });
    w.dex.set(&a_ustry, &10_673_000_000_000_000, &(NOW + 120));
    assert_eq!(w.cc.check(&a_ustry).verdict, Verdict::Disagreement);

    let attacker = borrower(&w, 1_500_0000000);
    let attack = vec![
        &w.env,
        req(2, &w.ustry, 1_500_0000000),
        req(4, &w.usdc, 85_000_0000000),
    ];
    assert!(w.pool_g.try_submit(&attacker, &attacker, &attacker, &attack).is_err());

    let u = borrower(&w, 1_000_0000000);
    w.pool_g.submit(
        &u,
        &u,
        &u,
        &vec![&w.env, req(2, &w.ustry, 1_000_0000000), req(4, &w.usdc, 500_0000000)],
    );
    assert_eq!(TokenClient::new(&w.env, &w.usdc).balance(&u), 500_0000000);
}

/// Three sources on a real Blend pool: one source is pushed 100x. The two
/// that agree outvote it, so the pool keeps pricing USTRY at about $1.06.
/// The attacker's 85k borrow is refused (its collateral is worth ~$1,590),
/// while an honest borrow, and so liquidations, still work.
#[test]
fn three_sources_keep_the_pool_running_and_still_stop_the_attack() {
    let w = world_three();
    let a_ustry = Asset::Stellar(w.ustry.clone());
    w.dex.set(&a_ustry, &10_673_000_000_000_000, &NOW);
    let c = w.cc.check(&a_ustry);
    assert_eq!(c.verdict, Verdict::Ok);
    assert_eq!(c.readings.get(0).unwrap().status, SourceStatus::Outlier);
    assert_eq!(c.median, 1_0605000);

    let attacker = borrower(&w, 1_500_0000000);
    let attack = vec![
        &w.env,
        req(2, &w.ustry, 1_500_0000000),
        req(4, &w.usdc, 85_000_0000000),
    ];
    assert!(w.pool_g.try_submit(&attacker, &attacker, &attacker, &attack).is_err());
    // The single-source pool, reading only the manipulated feed, lends.
    w.pool_s.submit(&attacker, &attacker, &attacker, &attack);

    let u = borrower(&w, 1_000_0000000);
    w.pool_g.submit(
        &u,
        &u,
        &u,
        &vec![&w.env, req(2, &w.ustry, 1_000_0000000), req(4, &w.usdc, 500_0000000)],
    );
    assert_eq!(TokenClient::new(&w.env, &w.usdc).balance(&u), 500_0000000);
    let _ = &w.third;
}

/// Blend v2 refuses any price older than 24 hours. Crosscheck reports the
/// oldest timestamp among the sources it used, so a source's heartbeat must
/// be at most 24 hours (86,400 s) for a Blend pool; our testnet feeds use
/// 86,400 s at most. This pins the limit against Blend's own contract.
#[test]
fn blend_refuses_prices_older_than_24_hours() {
    let w = world();
    let a_ustry = Asset::Stellar(w.ustry.clone());
    let u = borrower(&w, 1_000_0000000);
    let reqs = vec![&w.env, req(2, &w.ustry, 1_000_0000000), req(4, &w.usdc, 100_0000000)];
    // The single-source pool reads the DEX mock directly.
    w.dex.set(&a_ustry, &106_000_000_000_000, &(NOW - 86_400 - 1));
    assert!(w.pool_s.try_submit(&u, &u, &u, &reqs).is_err());
    w.dex.set(&a_ustry, &106_000_000_000_000, &(NOW - 86_400));
    w.pool_s.submit(&u, &u, &u, &reqs);
}
