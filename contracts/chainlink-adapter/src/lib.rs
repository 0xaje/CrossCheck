//! Read-only SEP-40 view over Chainlink Data Feeds on Stellar.
//!
//! Chainlink runs one proxy contract for all feeds on Stellar and selects a
//! feed by a 32-byte feed ID (`data_id`). Its read call is
//! `latest_round(data_id, decimals) -> Round { answer: I256, round_id, timestamp }`,
//! which is not SEP-40, so this adapter lets Crosscheck use it as a source.
//! It is immutable: the proxy, the asset to feed ID mapping and the decimals
//! are fixed at deployment and there is no admin.
//!
//! Only Chainlink's published interface is declared here; no Chainlink code
//! is included. Proxy addresses and feed IDs:
//! https://docs.chain.link/data-feeds/price-feeds/addresses?network=stellar
#![no_std]

use soroban_sdk::{
    contract, contractclient, contractimpl, contracttype, symbol_short, Address, BytesN, Env,
    Map, Symbol, Vec, I256,
};

/// Chainlink's round record (field names must match Chainlink's type).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Round {
    pub answer: I256,
    pub round_id: u64,
    pub timestamp: u64,
}

#[contractclient(name = "DataFeedsProxyClient")]
pub trait DataFeedsProxy {
    fn latest_round(env: Env, data_id: BytesN<32>, decimals: u32) -> Round;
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

#[contracttype]
#[derive(Clone)]
enum Key {
    Proxy,
    Feeds,
    Decimals,
}

const TTL_THRESHOLD: u32 = 518_400;
const TTL_EXTEND: u32 = 1_036_800;

#[contract]
pub struct ChainlinkAdapter;

#[contractimpl]
impl ChainlinkAdapter {
    /// * `proxy` - Chainlink's Data Feeds proxy contract
    /// * `feeds` - SEP-40 asset key to Chainlink feed ID
    /// * `decimals` - decimals to request answers in (0-18)
    pub fn __constructor(env: Env, proxy: Address, feeds: Map<Asset, BytesN<32>>, decimals: u32) {
        assert!(decimals <= 18, "decimals > 18");
        let s = env.storage().instance();
        s.set(&Key::Proxy, &proxy);
        s.set(&Key::Feeds, &feeds);
        s.set(&Key::Decimals, &decimals);
        s.extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
    }

    pub fn base(_env: Env) -> Asset {
        Asset::Other(symbol_short!("USD"))
    }

    pub fn decimals(env: Env) -> u32 {
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
        env.storage().instance().get(&Key::Decimals).unwrap()
    }

    pub fn assets(env: Env) -> Vec<Asset> {
        let feeds: Map<Asset, BytesN<32>> = env.storage().instance().get(&Key::Feeds).unwrap();
        feeds.keys()
    }

    pub fn proxy(env: Env) -> Address {
        env.storage().instance().get(&Key::Proxy).unwrap()
    }

    /// The feed's latest answer and its timestamp (seconds), or `None` if the
    /// asset is unknown, the proxy call fails, or the answer does not fit i128.
    pub fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
        let s = env.storage().instance();
        s.extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
        let feeds: Map<Asset, BytesN<32>> = s.get(&Key::Feeds).unwrap();
        let data_id = feeds.get(asset)?;
        let proxy: Address = s.get(&Key::Proxy).unwrap();
        let decimals: u32 = s.get(&Key::Decimals).unwrap();
        let round = match DataFeedsProxyClient::new(&env, &proxy).try_latest_round(&data_id, &decimals) {
            Ok(Ok(r)) => r,
            _ => return None,
        };
        Some(PriceData {
            price: round.answer.to_i128()?,
            timestamp: round.timestamp,
        })
    }
}

#[cfg(test)]
mod test {
    extern crate std;
    use super::*;
    use soroban_sdk::{contracterror, map, panic_with_error, Env};

    #[contracterror]
    #[derive(Copy, Clone, Debug, Eq, PartialEq)]
    #[repr(u32)]
    pub enum MockError {
        NoDataPresent = 50,
    }

    /// Stands in for Chainlink's proxy, returning the answers it gave on
    /// testnet on 14 Dec 2026 (BTC/USD round 2370, ETH/USD round 2911).
    #[contract]
    pub struct MockProxy;

    #[contractimpl]
    impl MockProxy {
        pub fn latest_round(env: Env, data_id: BytesN<32>, decimals: u32) -> Round {
            assert_eq!(decimals, 8);
            let id = data_id.to_array();
            match id[1] {
                0xa0 => Round {
                    answer: I256::from_i128(&env, 4_623_170_000_000),
                    round_id: 2370,
                    timestamp: 1_797_282_089,
                },
                0xd5 => Round {
                    answer: I256::from_i128(&env, 142_205_813_679),
                    round_id: 2911,
                    timestamp: 1_797_282_554,
                },
                // Larger than i128.
                0xff => Round {
                    answer: I256::from_parts(&env, 0, 1 << 63, 0, 0),
                    round_id: 1,
                    timestamp: 1_797_282_554,
                },
                _ => panic_with_error!(&env, MockError::NoDataPresent),
            }
        }
    }

    fn id(env: &Env, second: u8) -> BytesN<32> {
        let mut b = [0u8; 32];
        b[0] = 0x01;
        b[1] = second;
        BytesN::from_array(env, &b)
    }

    #[test]
    fn reads_rounds_as_sep40_and_fails_soft() {
        let env = Env::default();
        let proxy = env.register(MockProxy, ());
        let btc = Asset::Other(symbol_short!("BTC"));
        let eth = Asset::Other(symbol_short!("ETH"));
        let huge = Asset::Other(symbol_short!("HUGE"));
        let none = Asset::Other(symbol_short!("NONE"));
        let c = ChainlinkAdapterClient::new(
            &env,
            &env.register(
                ChainlinkAdapter,
                (
                    proxy.clone(),
                    map![
                        &env,
                        (btc.clone(), id(&env, 0xa0)),
                        (eth.clone(), id(&env, 0xd5)),
                        (huge.clone(), id(&env, 0xff)),
                        (none.clone(), id(&env, 0x00))
                    ],
                    8u32,
                ),
            ),
        );
        let p = c.lastprice(&btc).unwrap();
        assert_eq!(p.price, 4_623_170_000_000);
        assert_eq!(p.timestamp, 1_797_282_089);
        assert_eq!(c.lastprice(&eth).unwrap().price, 142_205_813_679);
        assert_eq!(c.lastprice(&huge), None);
        assert_eq!(c.lastprice(&none), None); // proxy error -> no price
        assert_eq!(c.lastprice(&Asset::Other(symbol_short!("XLM"))), None); // unmapped
        assert_eq!(c.decimals(), 8);
        assert_eq!(c.proxy(), proxy);
        assert_eq!(c.assets().len(), 4);
    }

    #[test]
    fn constructor_refuses_decimals_over_18() {
        let env = Env::default();
        let proxy = env.register(MockProxy, ());
        let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            env.register(ChainlinkAdapter, (proxy.clone(), Map::<Asset, BytesN<32>>::new(&env), 19u32))
        }));
        assert!(r.is_err());
    }
}
