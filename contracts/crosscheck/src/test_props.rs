//! Property tests: thousands of random cases checking rules that must always
//! hold, per Stellar's "Fuzzing and property testing" guide. Coverage-guided
//! fuzzing (cargo-fuzz) needs nightly Rust and is planned for Linux CI.
extern crate std;

use crate::test::{MockOracle, MockOracleClient, NOW};
use crate::*;
use proptest::prelude::*;
use soroban_sdk::{symbol_short, testutils::{Address as _, Ledger}, Address, Env};

const BAND: u32 = 200; // 2%

struct P<'a> {
    env: Env,
    cc: CrosscheckClient<'a>,
    oracles: std::vec::Vec<MockOracleClient<'a>>,
    xlm: Asset,
}

/// Crosscheck at 7 decimals with one feed over `decimals.len()` mock sources.
fn build<'a>(decimals: &[u32], min_sources: u32, hold: u64) -> P<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| l.timestamp = NOW);
    let xlm = Asset::Other(symbol_short!("XLM"));
    let oracles: std::vec::Vec<MockOracleClient> = decimals
        .iter()
        .map(|d| MockOracleClient::new(&env, &env.register(MockOracle, (*d,))))
        .collect();
    let mut sources = Vec::new(&env);
    for o in &oracles {
        sources.push_back(SourceConfig {
            oracle: o.address.clone(),
            asset: xlm.clone(),
            heartbeat: 900,
        });
    }
    let feeds = soroban_sdk::vec![
        &env,
        InitialFeed {
            asset: xlm.clone(),
            config: FeedConfig { sources, min_sources, max_dev_bps: BAND, hold_secs: hold },
        }
    ];
    let cc = CrosscheckClient::new(
        &env,
        &env.register(
            Crosscheck,
            (Address::generate(&env), Asset::Other(symbol_short!("USD")), 7u32, 0u64, feeds),
        ),
    );
    P { env, cc, oracles, xlm }
}

/// `base` (7 decimals) moved by `bps` basis points, expressed at `decimals`.
fn at(base: i128, bps: i64, decimals: u32) -> i128 {
    let p7 = base + base * bps as i128 / 10_000;
    if decimals >= 7 {
        p7 * 10i128.pow(decimals - 7)
    } else {
        p7 / 10i128.pow(7 - decimals)
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(300))]

    /// Sources within ±0.9% of one price (so within 1.8% of each other) always
    /// agree, and the answer is a median: never outside the sources' range.
    #[test]
    fn close_sources_agree_and_the_answer_is_within_their_range(
        base in 1_000_000i128..1_000_000_000_000_000,
        offsets in prop::collection::vec(-90i64..=90, 2..=5),
        decs in prop::collection::vec(prop::sample::select(std::vec![7u32, 8, 12, 14, 18]), 5),
    ) {
        let n = offsets.len();
        let p = build(&decs[..n], n as u32, 0);
        let mut lo = i128::MAX;
        let mut hi = i128::MIN;
        for (i, o) in p.oracles.iter().enumerate() {
            o.set(&p.xlm, &at(base, offsets[i], decs[i]), &NOW);
            let as7 = normalize(at(base, offsets[i], decs[i]), decs[i], 7).unwrap();
            lo = lo.min(as7);
            hi = hi.max(as7);
        }
        let c = p.cc.check(&p.xlm);
        prop_assert_eq!(c.verdict, Verdict::Ok);
        prop_assert!(c.median >= lo && c.median <= hi);
        prop_assert_eq!(p.cc.lastprice(&p.xlm).unwrap().price, c.median);
    }

    /// One source moved 10% or more (5x the band), up or down, can never get
    /// a price through, whatever the others say, when every source is required.
    #[test]
    fn one_manipulated_source_is_always_refused(
        base in 1_000_000i128..1_000_000_000_000_000,
        offsets in prop::collection::vec(-50i64..=50, 2..=5),
        bad in 0usize..5,
        jump in prop_oneof![1_000i64..=1_000_000, -9_000i64..=-1_000],
    ) {
        let n = offsets.len();
        let bad = bad % n;
        let p = build(&std::vec![7u32; n], n as u32, 0);
        for (i, o) in p.oracles.iter().enumerate() {
            let bps = if i == bad { jump } else { offsets[i] };
            o.set(&p.xlm, &at(base, bps, 7), &NOW);
        }
        prop_assert_ne!(p.cc.check(&p.xlm).verdict, Verdict::Ok);
        prop_assert_eq!(p.cc.lastprice(&p.xlm), None);
    }

    /// Fewer than half the sources manipulated (by 10% or more, either way)
    /// can never set the price: the honest majority does, and the answer
    /// stays inside the honest sources' range.
    #[test]
    fn a_manipulated_minority_never_sets_the_price(
        base in 1_000_000i128..1_000_000_000_000_000,
        n in 3usize..=5,
        offsets in prop::collection::vec(-50i64..=50, 5),
        jumps in prop::collection::vec(prop_oneof![1_000i64..=1_000_000, -9_000i64..=-1_000], 2),
        first_bad in 0usize..5,
    ) {
        let bad_count = (n - 1) / 2; // strictly fewer than half
        let honest = n - bad_count;
        let p = build(&std::vec![7u32; n], 2.min(honest as u32), 0);
        let mut lo = i128::MAX;
        let mut hi = i128::MIN;
        for (i, o) in p.oracles.iter().enumerate() {
            let slot = (i + n - first_bad % n) % n; // which sources are bad varies
            if slot < bad_count {
                o.set(&p.xlm, &at(base, jumps[slot], 7), &NOW);
            } else {
                let v = at(base, offsets[i], 7);
                lo = lo.min(v);
                hi = hi.max(v);
                o.set(&p.xlm, &v, &NOW);
            }
        }
        let got = p.cc.lastprice(&p.xlm).unwrap();
        prop_assert!(got.price >= lo && got.price <= hi);
    }

    /// With the fallback on, a manipulated source can never make lastprice
    /// return anything but the earlier agreed price or nothing.
    #[test]
    fn fallback_only_ever_serves_the_agreed_price(
        base in 1_000_000i128..1_000_000_000_000,
        jump in 1_000i64..=1_000_000,
        wait in 0u64..1_200,
    ) {
        let p = build(&[7, 7], 2, 600);
        for o in &p.oracles {
            o.set(&p.xlm, &base, &NOW);
        }
        let agreed = p.cc.lastprice(&p.xlm).unwrap();
        p.env.ledger().with_mut(|l| l.timestamp = NOW + wait);
        p.oracles[0].set(&p.xlm, &at(base, jump, 7), &(NOW + wait));
        p.oracles[1].set(&p.xlm, &base, &(NOW + wait));
        let got = p.cc.lastprice(&p.xlm);
        if wait <= 600 {
            prop_assert_eq!(got, Some(agreed));
        } else {
            prop_assert_eq!(got, None);
        }
    }

    /// Any garbage a source can return (negative, zero, huge, future or
    /// ancient timestamps, wild decimals) yields a verdict, never a crash.
    #[test]
    fn arbitrary_source_data_never_crashes(
        prices in prop::collection::vec(any::<i128>(), 3),
        ages in prop::collection::vec(-100_000i64..=1_000_000, 3),
        decs in prop::collection::vec(0u32..=18, 3),
    ) {
        let p = build(&decs, 2, 0);
        for (i, o) in p.oracles.iter().enumerate() {
            let ts = (NOW as i64 - ages[i]) as u64;
            o.set(&p.xlm, &prices[i], &ts);
        }
        let c = p.cc.check(&p.xlm);
        if c.verdict == Verdict::Ok {
            prop_assert!(c.median > 0);
            prop_assert!(c.spread_bps <= BAND as i128);
        }
    }

    /// Rescaling never loses more than truncation and never wraps around.
    #[test]
    fn normalize_is_exact_or_none(price in 0i128..i128::MAX, from in 0u32..=18, to in 0u32..=18) {
        match normalize(price, from, to) {
            Some(v) if to >= from => prop_assert_eq!(v / 10i128.pow(to - from), price),
            Some(v) => prop_assert_eq!(v, price / 10i128.pow(from - to)),
            None => prop_assert!(to > from),
        }
    }
}
