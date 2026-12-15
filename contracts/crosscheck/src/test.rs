extern crate std;

use crate::*;
use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, Ledger},
    vec, Address, Env, IntoVal,
};

pub const NOW: u64 = 1_800_000_000;

/// A settable SEP-40 oracle used to stand in for Reflector, RedStone, etc.
#[contract]
pub struct MockOracle;

#[contracttype]
#[derive(Clone)]
enum MockKey {
    Decimals,
    Price(Asset),
}

#[contractimpl]
impl MockOracle {
    pub fn __constructor(env: Env, decimals: u32) {
        env.storage().instance().set(&MockKey::Decimals, &decimals);
    }
    pub fn set(env: Env, asset: Asset, price: i128, timestamp: u64) {
        env.storage()
            .instance()
            .set(&MockKey::Price(asset), &PriceData { price, timestamp });
    }
    pub fn clear(env: Env, asset: Asset) {
        env.storage().instance().remove(&MockKey::Price(asset));
    }
    pub fn decimals(env: Env) -> u32 {
        env.storage().instance().get(&MockKey::Decimals).unwrap()
    }
    pub fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
        env.storage().instance().get(&MockKey::Price(asset))
    }
}

/// An oracle whose every price call fails, to prove one broken source cannot
/// break Crosscheck.
#[contract]
pub struct BrokenOracle;

#[contractimpl]
impl BrokenOracle {
    pub fn decimals(_env: Env) -> u32 {
        7
    }
    pub fn lastprice(_env: Env, _asset: Asset) -> Option<PriceData> {
        panic!("oracle down")
    }
}

pub struct Setup<'a> {
    pub env: Env,
    pub admin: Address,
    pub cc: CrosscheckClient<'a>,
    pub a: MockOracleClient<'a>, // 14 decimals, like Reflector
    pub b: MockOracleClient<'a>, // 8 decimals, like RedStone
    pub c: MockOracleClient<'a>, // 7 decimals
    pub xlm: Asset,
}

fn usd() -> Asset {
    Asset::Other(symbol_short!("USD"))
}

/// A Crosscheck with no feeds and the given timelock; all auths mocked.
pub fn setup_with_delay<'a>(delay: u64) -> Setup<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| l.timestamp = NOW);
    let admin = Address::generate(&env);
    let cc_id = env.register(
        Crosscheck,
        (admin.clone(), usd(), 7u32, delay, Vec::<InitialFeed>::new(&env)),
    );
    let a = env.register(MockOracle, (14u32,));
    let b = env.register(MockOracle, (8u32,));
    let c = env.register(MockOracle, (7u32,));
    Setup {
        cc: CrosscheckClient::new(&env, &cc_id),
        a: MockOracleClient::new(&env, &a),
        b: MockOracleClient::new(&env, &b),
        c: MockOracleClient::new(&env, &c),
        admin,
        env,
        xlm: Asset::Other(symbol_short!("XLM")),
    }
}

/// Delay 0, so a queued change can be applied in the same ledger.
pub fn setup<'a>() -> Setup<'a> {
    setup_with_delay(0)
}

pub fn src(oracle: &Address, asset: &Asset, heartbeat: u64) -> SourceConfig {
    SourceConfig {
        oracle: oracle.clone(),
        asset: asset.clone(),
        heartbeat,
    }
}

pub fn cfg(sources: Vec<SourceConfig>, min_sources: u32, max_dev_bps: u32, hold_secs: u64) -> FeedConfig {
    FeedConfig {
        sources,
        min_sources,
        max_dev_bps,
        hold_secs,
    }
}

/// Queue and immediately apply (delay 0).
fn set_feed(s: &Setup, asset: &Asset, config: FeedConfig) {
    s.cc.queue_set_feed(asset, &config);
    s.cc.apply(asset);
}

fn three_sources(s: &Setup, hold: u64) {
    set_feed(
        s,
        &s.xlm,
        cfg(
            vec![
                &s.env,
                src(&s.a.address, &s.xlm, 900),
                src(&s.b.address, &s.xlm, 86_400),
                src(&s.c.address, &s.xlm, 900),
            ],
            2,
            200, // 2%
            hold,
        ),
    );
}

fn two_sources(s: &Setup, hold: u64) {
    set_feed(
        s,
        &s.xlm,
        cfg(
            vec![
                &s.env,
                src(&s.a.address, &s.xlm, 900),
                src(&s.b.address, &s.xlm, 86_400),
            ],
            2,
            200,
            hold,
        ),
    );
}

fn advance(env: &Env, secs: u64) {
    env.ledger().with_mut(|l| {
        l.timestamp += secs;
        l.sequence_number += (secs / 5) as u32;
    });
}

// ---------------- Price logic ----------------

#[test]
fn median_of_three_normalized() {
    let s = setup();
    three_sources(&s, 0);
    s.a.set(&s.xlm, &12_133_176_153_073, &NOW); // 0.12133176 @14dp
    s.b.set(&s.xlm, &12_150_134, &(NOW - 236)); // 0.12150134 @8dp
    s.c.set(&s.xlm, &1_214_000, &NOW); // 0.1214 @7dp
    let p = s.cc.lastprice(&s.xlm).unwrap();
    assert_eq!(p.price, 1_214_000);
    assert_eq!(p.timestamp, NOW - 236); // oldest fresh source
    let c = s.cc.check(&s.xlm);
    assert_eq!(c.verdict, Verdict::Ok);
    assert!(c.spread_bps < 200);
}

#[test]
fn even_count_median_is_midpoint() {
    let env = Env::default();
    let v = vec![&env, 4i128, 1, 3, 2];
    assert_eq!(median(&env, &v), 2); // (2+3)/2 floored
    let v = vec![&env, 10i128, 30];
    assert_eq!(median(&env, &v), 20);
}

#[test]
fn rejects_when_one_source_is_manipulated_100x() {
    let s = setup();
    two_sources(&s, 0);
    // The YieldBlox pattern: the DEX-derived feed reports ~100x.
    s.a.set(&s.xlm, &10_673_000_000_000_000, &NOW); // 106.73 @14dp
    s.b.set(&s.xlm, &106_000_000, &(NOW - 7_000)); // 1.06 @8dp, 2h old but within heartbeat
    assert_eq!(s.cc.lastprice(&s.xlm), None);
    let c = s.cc.check(&s.xlm);
    assert_eq!(c.verdict, Verdict::Disagreement);
    assert!(c.spread_bps > 9_000);
}

#[test]
fn three_sources_outvote_one_bad_source() {
    // A single 100x source among three is outvoted: the two that agree set
    // the price, the bad one is reported as an outlier, and the pool keeps
    // working (liquidations included) instead of pausing.
    let s = setup();
    three_sources(&s, 0);
    s.a.set(&s.xlm, &10_673_000_000_000_000, &NOW); // 106.73 @14dp
    s.b.set(&s.xlm, &106_000_000, &(NOW - 600)); // 1.06 @8dp
    s.c.set(&s.xlm, &10_610_000, &NOW); // 1.061 @7dp
    let c = s.cc.check(&s.xlm);
    assert_eq!(c.verdict, Verdict::Ok);
    assert_eq!(c.median, 10_605_000); // midpoint of 1.06 and 1.061
    assert!(c.spread_bps <= 200);
    assert_eq!(c.timestamp, NOW - 600); // oldest of the sources used
    assert_eq!(c.readings.get(0).unwrap().status, SourceStatus::Outlier);
    assert_eq!(c.readings.get(1).unwrap().status, SourceStatus::Ok);
    assert_eq!(c.readings.get(2).unwrap().status, SourceStatus::Ok);
    assert_eq!(s.cc.lastprice(&s.xlm).unwrap().price, 10_605_000);
}

#[test]
fn an_outlier_does_not_count_towards_the_minimum() {
    // Every source required: one bad source means no price.
    let s = setup();
    set_feed(
        &s,
        &s.xlm,
        cfg(
            vec![
                &s.env,
                src(&s.a.address, &s.xlm, 900),
                src(&s.b.address, &s.xlm, 900),
                src(&s.c.address, &s.xlm, 900),
            ],
            3,
            200,
            0,
        ),
    );
    s.a.set(&s.xlm, &10_673_000_000_000_000, &NOW);
    s.b.set(&s.xlm, &106_000_000, &NOW);
    s.c.set(&s.xlm, &10_600_000, &NOW);
    let c = s.cc.check(&s.xlm);
    assert_eq!(c.verdict, Verdict::Disagreement);
    assert_eq!(c.readings.get(0).unwrap().status, SourceStatus::Outlier);
    assert_eq!(s.cc.lastprice(&s.xlm), None);
}

#[test]
fn one_against_one_is_refused() {
    // Three sources, one stale: the two fresh ones disagree and neither is a
    // majority, so there is no price.
    let s = setup();
    three_sources(&s, 0);
    s.a.set(&s.xlm, &10_673_000_000_000_000, &NOW);
    s.b.set(&s.xlm, &106_000_000, &NOW);
    s.c.set(&s.xlm, &10_600_000, &(NOW - 5_000)); // stale (heartbeat 900)
    let c = s.cc.check(&s.xlm);
    assert_eq!(c.readings.get(2).unwrap().status, SourceStatus::Stale);
    assert_eq!(c.verdict, Verdict::Disagreement);
    assert_eq!(s.cc.lastprice(&s.xlm), None);
}

#[test]
fn an_even_split_is_refused() {
    // Four sources, two at 1.00 and two at 2.00: no strict majority.
    let s = setup();
    let d = s.env.register(MockOracle, (7u32,));
    let d = MockOracleClient::new(&s.env, &d);
    set_feed(
        &s,
        &s.xlm,
        cfg(
            vec![
                &s.env,
                src(&s.a.address, &s.xlm, 900),
                src(&s.b.address, &s.xlm, 900),
                src(&s.c.address, &s.xlm, 900),
                src(&d.address, &s.xlm, 900),
            ],
            2,
            200,
            0,
        ),
    );
    s.a.set(&s.xlm, &100_000_000_000_000, &NOW); // 1.00 @14dp
    s.b.set(&s.xlm, &100_000_000, &NOW); // 1.00 @8dp
    s.c.set(&s.xlm, &20_000_000, &NOW); // 2.00 @7dp
    d.set(&s.xlm, &20_000_000, &NOW);
    assert_eq!(s.cc.check(&s.xlm).verdict, Verdict::Disagreement);
    assert_eq!(s.cc.lastprice(&s.xlm), None);
}

#[test]
fn two_bad_sources_among_five_are_outvoted_three_bad_are_not() {
    let s = setup();
    let extra: std::vec::Vec<MockOracleClient> = (0..2)
        .map(|_| MockOracleClient::new(&s.env, &s.env.register(MockOracle, (7u32,))))
        .collect();
    set_feed(
        &s,
        &s.xlm,
        cfg(
            vec![
                &s.env,
                src(&s.a.address, &s.xlm, 900),
                src(&s.b.address, &s.xlm, 900),
                src(&s.c.address, &s.xlm, 900),
                src(&extra[0].address, &s.xlm, 900),
                src(&extra[1].address, &s.xlm, 900),
            ],
            3,
            200,
            0,
        ),
    );
    // Honest: 1.00, 1.00, 1.01. Bad: 50.00 and 0.02.
    s.a.set(&s.xlm, &5_000_000_000_000_000, &NOW);
    s.b.set(&s.xlm, &100_000_000, &NOW);
    s.c.set(&s.xlm, &10_000_000, &NOW);
    extra[0].set(&s.xlm, &10_100_000, &NOW);
    extra[1].set(&s.xlm, &200_000, &NOW);
    let c = s.cc.check(&s.xlm);
    assert_eq!(c.verdict, Verdict::Ok);
    assert_eq!(c.median, 10_000_000);
    assert_eq!(c.readings.get(0).unwrap().status, SourceStatus::Outlier);
    assert_eq!(c.readings.get(4).unwrap().status, SourceStatus::Outlier);
    // Now three of five are bad and agree with each other. A majority sets
    // the price: Crosscheck protects against a minority, not a majority.
    s.b.set(&s.xlm, &5_000_000_000, &NOW); // 50.00 @8dp
    extra[1].set(&s.xlm, &500_000_000, &NOW); // 50.00 @7dp
    let c = s.cc.check(&s.xlm);
    assert_eq!(c.median, 500_000_000);
}

#[test]
fn heartbeat_is_per_source() {
    let s = setup();
    three_sources(&s, 0);
    // b (heartbeat 24h) is 2h old: fresh. a (heartbeat 15m) is 20m old: stale.
    s.a.set(&s.xlm, &12_100_000_000_000, &(NOW - 1_200));
    s.b.set(&s.xlm, &12_100_000, &(NOW - 7_200));
    s.c.set(&s.xlm, &1_210_000, &NOW);
    let c = s.cc.check(&s.xlm);
    assert_eq!(c.readings.get(0).unwrap().status, SourceStatus::Stale);
    assert_eq!(c.readings.get(1).unwrap().status, SourceStatus::Ok);
    assert_eq!(c.verdict, Verdict::Ok); // 2 fresh >= min 2
    assert_eq!(s.cc.lastprice(&s.xlm).unwrap().price, 1_210_000);
}

#[test]
fn too_few_fresh_sources_returns_none() {
    let s = setup();
    three_sources(&s, 0);
    s.a.set(&s.xlm, &12_100_000_000_000, &(NOW - 5_000)); // stale
    s.b.set(&s.xlm, &12_100_000, &NOW);
    // c has no price at all
    let c = s.cc.check(&s.xlm);
    assert_eq!(c.verdict, Verdict::TooFewFresh);
    assert_eq!(c.readings.get(2).unwrap().status, SourceStatus::Missing);
    assert_eq!(s.cc.lastprice(&s.xlm), None);
}

#[test]
fn future_and_non_positive_prices_are_invalid() {
    let s = setup();
    three_sources(&s, 0);
    s.a.set(&s.xlm, &12_100_000_000_000, &(NOW + 3_600));
    s.b.set(&s.xlm, &0, &NOW);
    s.c.set(&s.xlm, &1_210_000, &NOW);
    let c = s.cc.check(&s.xlm);
    assert_eq!(c.readings.get(0).unwrap().status, SourceStatus::Invalid);
    assert_eq!(c.readings.get(1).unwrap().status, SourceStatus::Invalid);
    assert_eq!(c.verdict, Verdict::TooFewFresh);
    s.b.set(&s.xlm, &-12_100_000, &NOW);
    assert_eq!(s.cc.check(&s.xlm).readings.get(1).unwrap().status, SourceStatus::Invalid);
}

#[test]
fn a_price_that_rounds_to_zero_is_invalid_not_a_division_by_zero() {
    let s = setup();
    // 18-decimal source reporting 1e-18: rescaled to 7 decimals it is 0.
    let tiny = s.env.register(MockOracle, (18u32,));
    let tiny = MockOracleClient::new(&s.env, &tiny);
    set_feed(
        &s,
        &s.xlm,
        cfg(vec![&s.env, src(&tiny.address, &s.xlm, 900), src(&s.c.address, &s.xlm, 900)], 1, 200, 0),
    );
    tiny.set(&s.xlm, &1, &NOW);
    let c = s.cc.check(&s.xlm);
    assert_eq!(c.readings.get(0).unwrap().status, SourceStatus::Invalid);
    assert_eq!(c.verdict, Verdict::TooFewFresh); // c has no price either
}

#[test]
fn a_failing_source_counts_as_missing_not_a_crash() {
    let s = setup();
    let broken = s.env.register(BrokenOracle, ());
    set_feed(
        &s,
        &s.xlm,
        cfg(
            vec![
                &s.env,
                src(&broken, &s.xlm, 900),
                src(&s.b.address, &s.xlm, 900),
                src(&s.c.address, &s.xlm, 900),
            ],
            2,
            200,
            0,
        ),
    );
    s.b.set(&s.xlm, &12_100_000, &NOW);
    s.c.set(&s.xlm, &1_211_000, &NOW);
    let c = s.cc.check(&s.xlm);
    assert_eq!(c.readings.get(0).unwrap().status, SourceStatus::Missing);
    assert_eq!(c.verdict, Verdict::Ok);
}

#[test]
fn deviation_band_edge() {
    let s = setup();
    set_feed(
        &s,
        &s.xlm,
        cfg(vec![&s.env, src(&s.b.address, &s.xlm, 900), src(&s.c.address, &s.xlm, 900)], 2, 200, 0),
    );
    // median of 1.00 and 1.04 is 1.02; each is 196 bps away: inside 2%.
    s.b.set(&s.xlm, &100_000_000, &NOW);
    s.c.set(&s.xlm, &10_400_000, &NOW);
    assert!(s.cc.lastprice(&s.xlm).is_some());
    // 1.00 and 1.05: each ~243 bps from 1.025: outside.
    s.c.set(&s.xlm, &10_500_000, &NOW);
    assert!(s.cc.lastprice(&s.xlm).is_none());
}

#[test]
fn extreme_prices_do_not_overflow() {
    let s = setup();
    set_feed(
        &s,
        &s.xlm,
        cfg(vec![&s.env, src(&s.b.address, &s.xlm, 900), src(&s.c.address, &s.xlm, 900)], 2, 200, 0),
    );
    // Near the top of i128 after rescaling 8dp -> 7dp, against a tiny price.
    s.b.set(&s.xlm, &(i128::MAX / 2), &NOW);
    s.c.set(&s.xlm, &1, &NOW);
    let c = s.cc.check(&s.xlm);
    assert_eq!(c.verdict, Verdict::Disagreement);
    assert_eq!(s.cc.lastprice(&s.xlm), None);
}

#[test]
fn normalize_handles_overflow() {
    assert_eq!(normalize(12_345, 7, 7), Some(12_345));
    assert_eq!(normalize(12_345_678, 8, 7), Some(1_234_567));
    assert_eq!(normalize(1, 0, 18), Some(1_000_000_000_000_000_000));
    assert_eq!(normalize(i128::MAX, 0, 18), None);
}

// ---------------- Configuration and validation ----------------

#[test]
fn invalid_configs_are_refused() {
    let s = setup();
    let one = vec![&s.env, src(&s.a.address, &s.xlm, 900)];
    let q = |c: FeedConfig| s.cc.try_queue_set_feed(&s.xlm, &c).is_err();
    assert!(q(cfg(one.clone(), 2, 200, 0))); // min > n
    assert!(q(cfg(one.clone(), 0, 200, 0))); // min 0
    assert!(q(cfg(one.clone(), 1, 0, 0))); // zero band
    assert!(q(cfg(one.clone(), 1, 9_000, 0))); // band too wide
    assert!(q(cfg(one.clone(), 1, 200, MAX_HOLD + 1))); // hold too long
    assert!(q(cfg(Vec::new(&s.env), 1, 200, 0))); // no sources
    assert!(q(cfg(vec![&s.env, src(&s.a.address, &s.xlm, 0)], 1, 200, 0))); // zero heartbeat
    assert!(q(cfg(vec![&s.env, src(&s.a.address, &s.xlm, MAX_HEARTBEAT + 1)], 1, 200, 0)));
    let dup = vec![&s.env, src(&s.a.address, &s.xlm, 900), src(&s.a.address, &s.xlm, 900)];
    assert!(q(cfg(dup, 1, 200, 0)));
    let not_oracle = Address::generate(&s.env);
    assert!(q(cfg(vec![&s.env, src(&not_oracle, &s.xlm, 900)], 1, 200, 0)));
    // Crosscheck may not list itself as a source.
    assert!(q(cfg(vec![&s.env, src(&s.cc.address, &s.xlm, 900)], 1, 200, 0)));
    let six = vec![
        &s.env,
        src(&s.a.address, &s.xlm, 900),
        src(&s.b.address, &s.xlm, 900),
        src(&s.c.address, &s.xlm, 900),
        src(&s.a.address, &Asset::Other(symbol_short!("X1")), 900),
        src(&s.b.address, &Asset::Other(symbol_short!("X2")), 900),
        src(&s.c.address, &Asset::Other(symbol_short!("X3")), 900),
    ];
    assert!(q(cfg(six, 1, 200, 0))); // more than MAX_SOURCES
    assert_eq!(s.cc.pending(&s.xlm), None);
}

#[test]
fn constructor_rejects_bad_settings() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let none = Vec::<InitialFeed>::new(&env);
    let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        env.register(Crosscheck, (admin.clone(), usd(), 19u32, 0u64, none.clone()))
    }));
    assert!(r.is_err(), "decimals > 18");
    let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        env.register(Crosscheck, (admin.clone(), usd(), 7u32, MAX_DELAY + 1, none.clone()))
    }));
    assert!(r.is_err(), "delay > MAX_DELAY");
}

#[test]
fn constructor_feeds_take_effect_at_deployment() {
    let env = Env::default();
    env.ledger().with_mut(|l| l.timestamp = NOW);
    let admin = Address::generate(&env);
    let o = MockOracleClient::new(&env, &env.register(MockOracle, (7u32,)));
    let xlm = Asset::Other(symbol_short!("XLM"));
    let feeds = vec![
        &env,
        InitialFeed {
            asset: xlm.clone(),
            config: cfg(vec![&env, src(&o.address, &xlm, 900)], 1, 200, 0),
        },
    ];
    let cc = CrosscheckClient::new(
        &env,
        &env.register(Crosscheck, (admin, usd(), 7u32, 86_400u64, feeds.clone())),
    );
    o.set(&xlm, &1_210_000, &NOW);
    assert_eq!(cc.lastprice(&xlm).unwrap().price, 1_210_000);
    assert_eq!(cc.assets(), vec![&env, xlm.clone()]);
    assert_eq!(cc.delay(), 86_400);

    // The same asset twice is refused.
    let twice = vec![&env, feeds.get(0).unwrap(), feeds.get(0).unwrap()];
    let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        env.register(Crosscheck, (Address::generate(&env), usd(), 7u32, 0u64, twice.clone()))
    }));
    assert!(r.is_err());
}

#[test]
fn unknown_asset_panics_and_assets_are_listed() {
    let s = setup();
    assert!(s.cc.try_lastprice(&s.xlm).is_err());
    assert!(s.cc.try_check(&s.xlm).is_err());
    three_sources(&s, 0);
    assert_eq!(s.cc.assets(), vec![&s.env, s.xlm.clone()]);
    s.cc.queue_remove_feed(&s.xlm);
    s.cc.apply(&s.xlm);
    assert_eq!(s.cc.assets().len(), 0);
    assert_eq!(s.cc.feed(&s.xlm), None);
    assert!(s.cc.try_queue_remove_feed(&s.xlm).is_err()); // nothing left to remove
}

// ---------------- Timelock (D2) ----------------

#[test]
fn feed_changes_wait_for_the_timelock() {
    let s = setup_with_delay(3_600);
    let config = cfg(vec![&s.env, src(&s.c.address, &s.xlm, 86_400)], 1, 200, 0);
    let p = s.cc.queue_set_feed(&s.xlm, &config);
    assert_eq!(p.unlock, NOW + 3_600);
    assert_eq!(s.cc.pending(&s.xlm), Some(p));
    assert_eq!(s.cc.feed(&s.xlm), None); // not live yet

    // Too early.
    let r = s.cc.try_apply(&s.xlm);
    assert_eq!(r.err().unwrap().unwrap(), CrosscheckError::StillLocked.into());
    advance(&s.env, 3_599);
    assert!(s.cc.try_apply(&s.xlm).is_err());

    // On time.
    advance(&s.env, 1);
    s.cc.apply(&s.xlm);
    assert!(s.cc.feed(&s.xlm).is_some());
    assert_eq!(s.cc.pending(&s.xlm), None);
    assert!(s.cc.try_apply(&s.xlm).is_err()); // nothing pending any more
}

#[test]
fn replacing_a_live_feed_keeps_the_old_one_until_unlock() {
    let s = setup_with_delay(3_600);
    let feeds_a = cfg(vec![&s.env, src(&s.c.address, &s.xlm, 86_400)], 1, 200, 0);
    s.cc.queue_set_feed(&s.xlm, &feeds_a);
    advance(&s.env, 3_600);
    s.cc.apply(&s.xlm);
    let now = NOW + 3_600;
    s.c.set(&s.xlm, &1_210_000, &now);
    s.a.set(&s.xlm, &99_000_000_000_000, &now); // a would say $0.99

    // Queue a switch to source a; until unlock, c still prices.
    s.cc.queue_set_feed(&s.xlm, &cfg(vec![&s.env, src(&s.a.address, &s.xlm, 86_400)], 1, 200, 0));
    assert_eq!(s.cc.lastprice(&s.xlm).unwrap().price, 1_210_000);
    advance(&s.env, 3_600);
    s.cc.apply(&s.xlm);
    assert_eq!(s.cc.lastprice(&s.xlm).unwrap().price, 9_900_000);
}

#[test]
fn admin_can_cancel_and_anyone_can_apply() {
    let s = setup_with_delay(600);
    let config = cfg(vec![&s.env, src(&s.c.address, &s.xlm, 900)], 1, 200, 0);
    s.cc.queue_set_feed(&s.xlm, &config);
    s.cc.cancel(&s.xlm);
    assert_eq!(s.cc.pending(&s.xlm), None);
    assert!(s.cc.try_cancel(&s.xlm).is_err());

    s.cc.queue_set_feed(&s.xlm, &config);
    advance(&s.env, 600);
    // `apply` requires no signature at all.
    s.env.set_auths(&[]);
    s.cc.apply(&s.xlm);
    assert!(s.cc.feed(&s.xlm).is_some());
}

#[test]
fn only_admin_can_queue_or_cancel() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let cc = CrosscheckClient::new(
        &env,
        &env.register(Crosscheck, (admin, usd(), 7u32, 0u64, Vec::<InitialFeed>::new(&env))),
    );
    let o = env.register(MockOracle, (7u32,));
    let xlm = Asset::Other(symbol_short!("XLM"));
    // No auth mocked: every privileged call must fail.
    assert!(cc
        .try_queue_set_feed(&xlm, &cfg(vec![&env, src(&o, &xlm, 900)], 1, 200, 0))
        .is_err());
    assert!(cc.try_queue_remove_feed(&xlm).is_err());
    assert!(cc.try_cancel(&xlm).is_err());
    assert!(cc.try_propose_admin(&Address::generate(&env)).is_err());
}

// ---------------- Admin hand-over ----------------

#[test]
fn admin_moves_in_two_steps() {
    let s = setup();
    let next = Address::generate(&s.env);
    assert!(s.cc.try_accept_admin().is_err()); // nobody proposed
    s.cc.propose_admin(&next);
    assert_eq!(s.cc.admin(), s.admin); // not yet
    assert_eq!(s.cc.proposed_admin(), Some(next.clone()));
    s.cc.accept_admin();
    assert_eq!(s.cc.admin(), next);
    assert_eq!(s.cc.proposed_admin(), None);
}

#[test]
fn accept_needs_the_proposed_admins_signature() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let cc = CrosscheckClient::new(
        &env,
        &env.register(Crosscheck, (admin.clone(), usd(), 7u32, 0u64, Vec::<InitialFeed>::new(&env))),
    );
    let next = Address::generate(&env);
    env.mock_auths(&[soroban_sdk::testutils::MockAuth {
        address: &admin,
        invoke: &soroban_sdk::testutils::MockAuthInvoke {
            contract: &cc.address,
            fn_name: "propose_admin",
            args: (next.clone(),).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    cc.propose_admin(&next);
    // Only the old admin signs now: accepting must fail.
    env.mock_auths(&[soroban_sdk::testutils::MockAuth {
        address: &admin,
        invoke: &soroban_sdk::testutils::MockAuthInvoke {
            contract: &cc.address,
            fn_name: "accept_admin",
            args: ().into_val(&env),
            sub_invokes: &[],
        },
    }]);
    assert!(cc.try_accept_admin().is_err());
    assert_eq!(cc.admin(), admin);
}

// ---------------- Fallback (D4) ----------------

#[test]
fn fallback_off_fails_closed_at_once() {
    let s = setup();
    two_sources(&s, 0);
    s.a.set(&s.xlm, &12_100_000_000_000, &NOW);
    s.b.set(&s.xlm, &12_100_000, &NOW);
    assert!(s.cc.lastprice(&s.xlm).is_some());
    assert_eq!(s.cc.last_agreed(&s.xlm), None); // nothing recorded when off
    s.a.set(&s.xlm, &1_210_000_000_000_000, &NOW); // 100x
    assert_eq!(s.cc.lastprice(&s.xlm), None);
}

#[test]
fn fallback_holds_the_last_agreed_price_for_a_limited_time() {
    let s = setup();
    two_sources(&s, 600);
    s.a.set(&s.xlm, &12_100_000_000_000, &NOW);
    s.b.set(&s.xlm, &12_100_000, &NOW);
    let agreed = s.cc.lastprice(&s.xlm).unwrap();
    assert_eq!(s.cc.last_agreed(&s.xlm).unwrap().seen_at, NOW);

    // One source is pushed 100x: the verdict is disagreement, but the pool
    // keeps the last agreed price, not the manipulated one.
    advance(&s.env, 300);
    s.a.set(&s.xlm, &1_210_000_000_000_000, &(NOW + 300));
    assert_eq!(s.cc.check(&s.xlm).verdict, Verdict::Disagreement);
    assert_eq!(s.cc.lastprice(&s.xlm), Some(agreed.clone()));

    // Past the hold window: fail closed.
    advance(&s.env, 301);
    assert_eq!(s.cc.lastprice(&s.xlm), None);
}

#[test]
fn fallback_never_serves_a_price_the_sources_did_not_agree_on() {
    let s = setup();
    two_sources(&s, 3_600);
    // Sources disagree from the start: nothing to hold.
    s.a.set(&s.xlm, &1_210_000_000_000_000, &NOW);
    s.b.set(&s.xlm, &12_100_000, &NOW);
    assert_eq!(s.cc.lastprice(&s.xlm), None);
    assert_eq!(s.cc.last_agreed(&s.xlm), None);
}

#[test]
fn refresh_records_and_a_new_config_clears_the_held_price() {
    let s = setup();
    two_sources(&s, 600);
    s.a.set(&s.xlm, &12_100_000_000_000, &NOW);
    s.b.set(&s.xlm, &12_100_000, &NOW);
    let c = s.cc.refresh(&s.xlm);
    assert_eq!(c.verdict, Verdict::Ok);
    assert_eq!(s.cc.last_agreed(&s.xlm).unwrap().price, 1_210_000);
    // Re-configuring the feed drops the held price: it must be earned again.
    two_sources(&s, 600);
    assert_eq!(s.cc.last_agreed(&s.xlm), None);
}

#[test]
fn cost_of_three_source_read() {
    let s = setup();
    three_sources(&s, 0);
    s.a.set(&s.xlm, &12_133_176_153_073, &NOW);
    s.b.set(&s.xlm, &12_150_134, &NOW);
    s.c.set(&s.xlm, &1_214_000, &NOW);
    s.env.cost_estimate().budget().reset_default();
    let _ = s.cc.lastprice(&s.xlm);
    let cpu = s.env.cost_estimate().budget().cpu_instruction_cost();
    let mem = s.env.cost_estimate().budget().memory_bytes_cost();
    std::println!("lastprice with 3 sources (native test build): cpu={cpu} mem={mem}");
    assert!(cpu < 10_000_000);
}
