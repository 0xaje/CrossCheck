//! Coverage-guided fuzzing of Crosscheck's verdict, per Stellar's
//! "Fuzzing and property testing" guide. libFuzzer chooses up to five
//! sources (price, age, decimals, present or not) and the feed settings;
//! the target checks the rules every verdict must obey:
//!
//! * a price is returned only with verdict Ok, and it equals `check`'s median;
//! * the sources used (status Ok) are at least `min_sources`, a strict
//!   majority of the fresh sources, and each within the band of the price;
//! * the price lies between the lowest and highest source used;
//! * nothing panics, whatever the sources return.
//!
//! Run: cd contracts/crosscheck/fuzz && cargo +nightly fuzz run verdict
#![no_main]

use arbitrary::Arbitrary;
use crosscheck::{
    Asset, Crosscheck, CrosscheckClient, FeedConfig, InitialFeed, PriceData, SourceConfig,
    SourceStatus, Verdict,
};
use libfuzzer_sys::fuzz_target;
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short,
    testutils::{Address as _, Ledger},
    Address, Env, Vec,
};

const NOW: u64 = 1_800_000_000;
const HEARTBEAT: u64 = 900;

/// A source that returns one fixed reading.
#[contract]
pub struct Source;

#[contracttype]
#[derive(Clone)]
enum K {
    Decimals,
    Price,
}

#[contractimpl]
impl Source {
    pub fn __constructor(env: Env, decimals: u32, price: Option<PriceData>) {
        env.storage().instance().set(&K::Decimals, &decimals);
        if let Some(p) = price {
            env.storage().instance().set(&K::Price, &p);
        }
    }
    pub fn decimals(env: Env) -> u32 {
        env.storage().instance().get(&K::Decimals).unwrap()
    }
    pub fn lastprice(env: Env, _asset: Asset) -> Option<PriceData> {
        env.storage().instance().get(&K::Price)
    }
}

#[derive(Arbitrary, Debug)]
struct Src {
    /// Offset from the shared base price, in bps, when `near` is set.
    offset_bps: i16,
    /// Any price at all, when `near` is not set.
    raw: i128,
    near: bool,
    /// Seconds old; negative means in the future.
    age: i32,
    decimals: u8,
    present: bool,
}

#[derive(Arbitrary, Debug)]
struct Input {
    sources: [Src; 5],
    n: u8,
    min: u8,
    band: u16,
    base: u64,
}

fn dev_bps(price: i128, median: i128) -> i128 {
    let diff = (price - median).abs();
    diff.checked_mul(10_000).map(|x| x / median).unwrap_or(i128::MAX)
}

fuzz_target!(|input: Input| {
    let n = 1 + (input.n % 5) as usize;
    let min = 1 + (input.min as u32 % n as u32);
    let band = 1 + (input.band as u32 % 5_000);
    let base = (input.base % 1_000_000_000_000) as i128 + 1;

    let env = Env::default();
    env.mock_all_auths();
    env.cost_estimate().budget().reset_unlimited();
    env.ledger().with_mut(|l| l.timestamp = NOW);
    let asset = Asset::Other(symbol_short!("XLM"));

    let mut sources = Vec::new(&env);
    for s in input.sources.iter().take(n) {
        let decimals = (s.decimals % 19) as u32;
        let price = if s.near {
            // base at 7 decimals, moved by offset_bps, expressed at `decimals`.
            let p7 = base + base * s.offset_bps as i128 / 10_000;
            if decimals >= 7 { p7.saturating_mul(10i128.pow(decimals - 7)) } else { p7 / 10i128.pow(7 - decimals) }
        } else {
            s.raw
        };
        let ts = (NOW as i64 - s.age as i64) as u64;
        let reading = if s.present { Some(PriceData { price, timestamp: ts }) } else { None };
        let id = env.register(Source, (decimals, reading));
        sources.push_back(SourceConfig { oracle: id, asset: asset.clone(), heartbeat: HEARTBEAT });
    }
    let feeds = soroban_sdk::vec![
        &env,
        InitialFeed {
            asset: asset.clone(),
            config: FeedConfig { sources, min_sources: min, max_dev_bps: band, hold_secs: 0 },
        }
    ];
    let cc = CrosscheckClient::new(
        &env,
        &env.register(
            Crosscheck,
            (Address::generate(&env), Asset::Other(symbol_short!("USD")), 7u32, 0u64, feeds),
        ),
    );

    let check = cc.check(&asset);
    let price = cc.lastprice(&asset);
    let fresh = check
        .readings
        .iter()
        .filter(|r| r.status == SourceStatus::Ok || r.status == SourceStatus::Outlier)
        .count() as u32;
    let used: std::vec::Vec<i128> = check
        .readings
        .iter()
        .filter(|r| r.status == SourceStatus::Ok)
        .map(|r| r.price)
        .collect();

    if check.verdict == Verdict::Ok {
        let p = price.expect("verdict Ok must give a price");
        assert_eq!(p.price, check.median);
        assert!(check.median > 0);
        assert!(used.len() as u32 >= min, "fewer agreeing sources than the minimum");
        assert!(2 * used.len() as u32 > fresh, "the sources used are not a strict majority");
        assert!(check.spread_bps <= band as i128);
        for v in &used {
            assert!(dev_bps(*v, check.median) <= band as i128, "a used source is outside the band");
        }
        let lo = *used.iter().min().unwrap();
        let hi = *used.iter().max().unwrap();
        assert!(check.median >= lo && check.median <= hi, "price outside the sources used");
    } else {
        assert!(price.is_none(), "no price may be returned without an Ok verdict");
    }
});
