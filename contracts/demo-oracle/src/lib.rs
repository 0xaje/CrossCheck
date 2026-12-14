//! DEMO ONLY, testnet only. A SEP-40 price feed that anyone can move.
//!
//! It stands in for a thin market that an attacker can push, like the
//! Stellar DEX market behind the 22 Feb 2026 USTRY exploit. By default it
//! passes through an honest reference oracle (e.g. Reflector) unchanged.
//! Any account can sign `move_price` to override one asset's price; the
//! override lasts `window` seconds and then the honest price returns by
//! itself, so one visitor can't break the demo for the next.
//!
//! Never use this as a real price source.
#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    panic_with_error, Address, Env, Map, Symbol, Vec,
};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

#[contractclient(name = "Sep40Client")]
pub trait Sep40 {
    fn decimals(env: Env) -> u32;
    fn lastprice(env: Env, asset: Asset) -> Option<PriceData>;
}

/// A visitor's price override.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Moved {
    pub price: i128,
    pub by: Address,
    pub at: u64,
    pub until: u64,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum DemoError {
    UnknownAsset = 1,
    InvalidPrice = 2,
    InvalidConfig = 3,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceMoved {
    #[topic]
    pub asset: Asset,
    pub by: Address,
    pub price: i128,
    pub until: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceReset {
    #[topic]
    pub asset: Asset,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Reference,
    Decimals,
    Window,
    Assets,
    Moved(Asset),
}

/// Longest an override may last (1 hour).
pub const MAX_WINDOW: u64 = 3_600;
const DAY_LEDGERS: u32 = 17_280;

#[contract]
pub struct DemoOracle;

#[contractimpl]
impl DemoOracle {
    /// * `reference` - honest SEP-40 oracle to pass through (e.g. Reflector)
    /// * `assets` - each asset this feed prices (as a pool asks for it) and
    ///   the key to ask `reference` for, e.g. Stellar(tXLM) -> Other(XLM)
    /// * `window` - seconds an override lasts (1..=3600)
    pub fn __constructor(env: Env, reference: Address, assets: Map<Asset, Asset>, window: u64) {
        if window == 0 || window > MAX_WINDOW || assets.is_empty() || assets.len() > 10 {
            panic_with_error!(&env, DemoError::InvalidConfig);
        }
        let decimals = Sep40Client::new(&env, &reference).decimals();
        let s = env.storage().instance();
        s.set(&Key::Reference, &reference);
        s.set(&Key::Decimals, &decimals);
        s.set(&Key::Window, &window);
        s.set(&Key::Assets, &assets);
        s.extend_ttl(30 * DAY_LEDGERS, 60 * DAY_LEDGERS);
    }

    /// Always true: this contract is a demo and must never price real funds.
    pub fn demo_only(_env: Env) -> bool {
        true
    }

    pub fn base(_env: Env) -> Asset {
        Asset::Other(Symbol::new(&_env, "USD"))
    }

    pub fn decimals(env: Env) -> u32 {
        env.storage().instance().extend_ttl(30 * DAY_LEDGERS, 60 * DAY_LEDGERS);
        env.storage().instance().get(&Key::Decimals).unwrap()
    }

    pub fn assets(env: Env) -> Vec<Asset> {
        let m: Map<Asset, Asset> = env.storage().instance().get(&Key::Assets).unwrap();
        m.keys()
    }

    pub fn reference(env: Env) -> Address {
        env.storage().instance().get(&Key::Reference).unwrap()
    }

    pub fn window(env: Env) -> u64 {
        env.storage().instance().get(&Key::Window).unwrap()
    }

    /// The visitor's override while it lasts, otherwise the reference price.
    pub fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
        env.storage().instance().extend_ttl(30 * DAY_LEDGERS, 60 * DAY_LEDGERS);
        if let Some(m) = active(&env, &asset) {
            return Some(PriceData {
                price: m.price,
                timestamp: m.at,
            });
        }
        let map: Map<Asset, Asset> = env.storage().instance().get(&Key::Assets).unwrap();
        let key = map.get(asset)?;
        let reference: Address = env.storage().instance().get(&Key::Reference).unwrap();
        match Sep40Client::new(&env, &reference).try_lastprice(&key) {
            Ok(Ok(p)) => p,
            _ => None,
        }
    }

    /// The current override, if one is active.
    pub fn moved(env: Env, asset: Asset) -> Option<Moved> {
        active(&env, &asset)
    }

    /// Move `asset`'s price to `price` (in this feed's decimals) for `window`
    /// seconds. Signed by `by`, so every move is on-chain and attributable.
    pub fn move_price(env: Env, by: Address, asset: Asset, price: i128) -> Moved {
        by.require_auth();
        let assets: Map<Asset, Asset> = env.storage().instance().get(&Key::Assets).unwrap();
        if !assets.contains_key(asset.clone()) {
            panic_with_error!(&env, DemoError::UnknownAsset);
        }
        if price <= 0 {
            panic_with_error!(&env, DemoError::InvalidPrice);
        }
        let now = env.ledger().timestamp();
        let window: u64 = env.storage().instance().get(&Key::Window).unwrap();
        let m = Moved {
            price,
            by: by.clone(),
            at: now,
            until: now + window,
        };
        let key = Key::Moved(asset.clone());
        env.storage().temporary().set(&key, &m);
        env.storage().temporary().extend_ttl(&key, DAY_LEDGERS, DAY_LEDGERS);
        PriceMoved {
            asset,
            by,
            price,
            until: m.until,
        }
        .publish(&env);
        m
    }

    /// Anyone may end an override early and restore the honest price.
    pub fn reset(env: Env, asset: Asset) {
        env.storage().temporary().remove(&Key::Moved(asset.clone()));
        PriceReset { asset }.publish(&env);
    }
}

fn active(env: &Env, asset: &Asset) -> Option<Moved> {
    let m: Moved = env.storage().temporary().get(&Key::Moved(asset.clone()))?;
    if env.ledger().timestamp() < m.until {
        Some(m)
    } else {
        None
    }
}

#[cfg(test)]
mod test {
    extern crate std;
    use super::*;
    use soroban_sdk::{map, testutils::{Address as _, Ledger}, Env, Symbol};

    #[contract]
    pub struct Reference;

    #[contractimpl]
    impl Reference {
        pub fn decimals(_env: Env) -> u32 {
            14
        }
        pub fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
            if asset != Asset::Other(Symbol::new(&env, "XLM")) {
                return None;
            }
            Some(PriceData {
                price: 106_000_000_000_000,
                timestamp: env.ledger().timestamp(),
            })
        }
    }

    const NOW: u64 = 1_800_000_000;

    fn setup<'a>(env: &Env) -> (DemoOracleClient<'a>, Asset) {
        env.ledger().with_mut(|l| l.timestamp = NOW);
        let r = env.register(Reference, ());
        // The pool asks by token address; the reference knows "XLM".
        let a = Asset::Stellar(Address::generate(env));
        let id = env.register(
            DemoOracle,
            (r, map![env, (a.clone(), Asset::Other(Symbol::new(env, "XLM")))], 300u64),
        );
        (DemoOracleClient::new(env, &id), a)
    }

    #[test]
    fn passes_through_until_moved_then_expires() {
        let env = Env::default();
        env.mock_all_auths();
        let (d, a) = setup(&env);
        assert!(d.demo_only());
        assert_eq!(d.decimals(), 14);
        assert_eq!(d.lastprice(&a).unwrap().price, 106_000_000_000_000);

        let visitor = Address::generate(&env);
        let m = d.move_price(&visitor, &a, &10_673_000_000_000_000);
        assert_eq!(m.until, NOW + 300);
        assert_eq!(d.lastprice(&a).unwrap().price, 10_673_000_000_000_000);
        assert_eq!(d.moved(&a).unwrap().by, visitor);

        env.ledger().with_mut(|l| l.timestamp = NOW + 299);
        assert_eq!(d.lastprice(&a).unwrap().price, 10_673_000_000_000_000);
        env.ledger().with_mut(|l| l.timestamp = NOW + 300);
        assert_eq!(d.lastprice(&a).unwrap().price, 106_000_000_000_000);
        assert_eq!(d.moved(&a), None);
    }

    #[test]
    fn anyone_can_reset_and_bad_moves_are_refused() {
        let env = Env::default();
        env.mock_all_auths();
        let (d, a) = setup(&env);
        let v = Address::generate(&env);
        d.move_price(&v, &a, &1);
        d.reset(&a);
        assert_eq!(d.lastprice(&a).unwrap().price, 106_000_000_000_000);
        assert!(d.try_move_price(&v, &a, &0).is_err());
        assert!(d.try_move_price(&v, &a, &-5).is_err());
        assert!(d.try_move_price(&v, &Asset::Other(Symbol::new(&env, "BTC")), &1).is_err());
    }

    #[test]
    fn a_move_needs_the_movers_signature() {
        let env = Env::default();
        let (d, a) = setup(&env);
        assert!(d.try_move_price(&Address::generate(&env), &a, &1).is_err());
    }

    #[test]
    fn constructor_limits() {
        let env = Env::default();
        let r = env.register(Reference, ());
        let a = Asset::Other(Symbol::new(&env, "XLM"));
        let one = map![&env, (a.clone(), a.clone())];
        for (assets, window) in [(one.clone(), 0u64), (one.clone(), 3_601), (Map::new(&env), 300)] {
            let res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                env.register(DemoOracle, (r.clone(), assets.clone(), window))
            }));
            assert!(res.is_err());
        }
    }
}
