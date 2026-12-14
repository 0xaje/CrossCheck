//! Read-only SEP-40 view over RedStone's price feed contracts.
//!
//! On mainnet RedStone also runs a SEP-40 contract. On testnet it only runs
//! per-asset feeds (`read_price_and_timestamp() -> (U256, u64 ms)`) and a
//! multi-feed adapter (`read_price_data_for_feed(id)`), so this adapter lets
//! Crosscheck use them as a source. It is immutable: the asset to feed mapping
//! is fixed at deployment and there is no admin.
#![no_std]

use soroban_sdk::{
    contract, contractclient, contractimpl, contracttype, symbol_short, Address, Env, Map,
    String, Symbol, Vec, U256,
};

/// Where one asset's RedStone price comes from.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum FeedRef {
    /// A per-asset feed contract.
    Single(Address),
    /// A multi-feed adapter contract and the feed id within it.
    Multi(Address, String),
}

/// RedStone's multi-feed record (field names must match RedStone's type).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RedStonePriceData {
    pub package_timestamp: u64,
    pub price: U256,
    pub write_timestamp: u64,
}

#[contractclient(name = "RedStoneMultiClient")]
pub trait RedStoneMulti {
    fn read_price_data_for_feed(env: Env, feed_id: String) -> RedStonePriceData;
}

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

#[contractclient(name = "RedStoneFeedClient")]
pub trait RedStoneFeed {
    fn read_price_and_timestamp(env: Env) -> (U256, u64);
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Feeds,
    Decimals,
}

#[contract]
pub struct RedStoneAdapter;

#[contractimpl]
impl RedStoneAdapter {
    /// * `feeds` - SEP-40 asset key to RedStone feed
    /// * `decimals` - the decimals the feeds report in (8 for RedStone USD feeds)
    pub fn __constructor(env: Env, feeds: Map<Asset, FeedRef>, decimals: u32) {
        env.storage().instance().set(&Key::Feeds, &feeds);
        env.storage().instance().set(&Key::Decimals, &decimals);
        env.storage().instance().extend_ttl(518_400, 1_036_800);
    }

    pub fn base(_env: Env) -> Asset {
        Asset::Other(symbol_short!("USD"))
    }

    pub fn decimals(env: Env) -> u32 {
        env.storage().instance().extend_ttl(518_400, 1_036_800);
        env.storage().instance().get(&Key::Decimals).unwrap()
    }

    pub fn assets(env: Env) -> Vec<Asset> {
        let feeds: Map<Asset, FeedRef> = env.storage().instance().get(&Key::Feeds).unwrap();
        feeds.keys()
    }

    /// The feed's latest price and its timestamp in seconds, or `None` if the
    /// asset is unknown, the feed call fails, or the price does not fit i128.
    pub fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
        env.storage().instance().extend_ttl(518_400, 1_036_800);
        let feeds: Map<Asset, FeedRef> = env.storage().instance().get(&Key::Feeds).unwrap();
        let (price, ts_ms) = match feeds.get(asset)? {
            FeedRef::Single(feed) => {
                match RedStoneFeedClient::new(&env, &feed).try_read_price_and_timestamp() {
                    Ok(Ok(v)) => v,
                    _ => return None,
                }
            }
            FeedRef::Multi(adapter, id) => {
                match RedStoneMultiClient::new(&env, &adapter).try_read_price_data_for_feed(&id) {
                    Ok(Ok(d)) => (d.price, d.package_timestamp),
                    _ => return None,
                }
            }
        };
        let p = price.to_u128()?;
        if p > i128::MAX as u128 {
            return None;
        }
        Some(PriceData {
            price: p as i128,
            timestamp: ts_ms / 1000,
        })
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{map, Env};

    #[contract]
    pub struct MockFeed;

    #[contractimpl]
    impl MockFeed {
        pub fn read_price_and_timestamp(env: Env) -> (U256, u64) {
            (U256::from_u128(&env, 4_698_160_209_600), 1_797_263_510_000)
        }
    }

    #[contract]
    pub struct MockMulti;

    #[contractimpl]
    impl MockMulti {
        pub fn read_price_data_for_feed(env: Env, feed_id: String) -> RedStonePriceData {
            assert_eq!(feed_id, String::from_str(&env, "USDC"));
            RedStonePriceData {
                package_timestamp: 1_797_265_940_000,
                price: U256::from_u128(&env, 99_985_979),
                write_timestamp: 1_797_265_948_000,
            }
        }
    }

    #[test]
    fn converts_ms_and_u256() {
        let env = Env::default();
        let feed = env.register(MockFeed, ());
        let multi = env.register(MockMulti, ());
        let btc = Asset::Other(symbol_short!("BTC"));
        let usdc = Asset::Other(symbol_short!("USDC"));
        let id = env.register(
            RedStoneAdapter,
            (
                map![
                    &env,
                    (btc.clone(), FeedRef::Single(feed)),
                    (
                        usdc.clone(),
                        FeedRef::Multi(multi, String::from_str(&env, "USDC"))
                    )
                ],
                8u32,
            ),
        );
        let c = RedStoneAdapterClient::new(&env, &id);
        let p = c.lastprice(&btc).unwrap();
        assert_eq!(p.price, 4_698_160_209_600);
        assert_eq!(p.timestamp, 1_797_263_510);
        let u = c.lastprice(&usdc).unwrap();
        assert_eq!(u.price, 99_985_979);
        assert_eq!(u.timestamp, 1_797_265_940);
        assert_eq!(c.decimals(), 8);
        assert_eq!(c.lastprice(&Asset::Other(symbol_short!("ETH"))), None);
    }

    #[contract]
    pub struct HugeFeed;

    #[contractimpl]
    impl HugeFeed {
        pub fn read_price_and_timestamp(env: Env) -> (U256, u64) {
            // 2^128: does not fit in i128 (or u128).
            (U256::from_parts(&env, 0, 1, 0, 0), 1_797_263_510_000)
        }
    }

    #[contract]
    pub struct DownFeed;

    #[contractimpl]
    impl DownFeed {
        pub fn read_price_and_timestamp(_env: Env) -> (U256, u64) {
            panic!("feed down")
        }
    }

    /// Bad upstream data becomes "no price", never a wrong price or a crash,
    /// so Crosscheck counts this source as Missing.
    #[test]
    fn oversized_or_failing_feeds_give_no_price() {
        let env = Env::default();
        let huge = Asset::Other(symbol_short!("HUGE"));
        let down = Asset::Other(symbol_short!("DOWN"));
        let id = env.register(
            RedStoneAdapter,
            (
                map![
                    &env,
                    (huge.clone(), FeedRef::Single(env.register(HugeFeed, ()))),
                    (down.clone(), FeedRef::Single(env.register(DownFeed, ())))
                ],
                8u32,
            ),
        );
        let c = RedStoneAdapterClient::new(&env, &id);
        assert_eq!(c.lastprice(&huge), None);
        assert_eq!(c.lastprice(&down), None);
        assert_eq!(c.assets().len(), 2);
        assert_eq!(c.base(), Asset::Other(symbol_short!("USD")));
    }
}
