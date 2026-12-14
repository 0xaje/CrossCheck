//! DEMO ONLY, testnet only. A faucet for Crosscheck's test tokens.
//!
//! It holds a balance of each token (topped up by plain transfers) and gives
//! each wallet a fixed amount of every token, at most once per `cooldown`
//! seconds. It has no admin and no withdraw: the settings are fixed at
//! deployment. The tokens have no value.
//!
//! Classic Stellar assets need a trustline before an account can receive
//! them, so a wallet adds the trustlines first, then claims.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::TokenClient, Address, Env, Vec,
};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Drip {
    pub token: Address,
    pub amount: i128,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum FaucetError {
    InvalidConfig = 1,
    TooSoon = 2,
    Empty = 3,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Claimed {
    #[topic]
    pub to: Address,
    pub next_claim: u64,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Drips,
    Cooldown,
    Last(Address),
}

const DAY_LEDGERS: u32 = 17_280;
const LEDGER_SECS: u64 = 5;

#[contract]
pub struct Faucet;

#[contractimpl]
impl Faucet {
    /// * `drips` - each token and the amount one claim gives (1..=5 tokens)
    /// * `cooldown` - seconds between claims by the same wallet (1 h..=7 days)
    pub fn __constructor(env: Env, drips: Vec<Drip>, cooldown: u64) {
        if drips.is_empty() || drips.len() > 5 || cooldown < 3_600 || cooldown > 7 * 86_400 {
            panic_with_error!(&env, FaucetError::InvalidConfig);
        }
        for d in drips.iter() {
            if d.amount <= 0 {
                panic_with_error!(&env, FaucetError::InvalidConfig);
            }
        }
        let s = env.storage().instance();
        s.set(&Key::Drips, &drips);
        s.set(&Key::Cooldown, &cooldown);
        s.extend_ttl(30 * DAY_LEDGERS, 60 * DAY_LEDGERS);
    }

    pub fn demo_only(_env: Env) -> bool {
        true
    }

    pub fn drips(env: Env) -> Vec<Drip> {
        env.storage().instance().get(&Key::Drips).unwrap()
    }

    pub fn cooldown(env: Env) -> u64 {
        env.storage().instance().get(&Key::Cooldown).unwrap()
    }

    /// Ledger time from which `to` may claim again (0 = now).
    pub fn next_claim(env: Env, to: Address) -> u64 {
        let last: Option<u64> = env.storage().temporary().get(&Key::Last(to));
        match last {
            Some(t) => t + Self::cooldown(env),
            None => 0,
        }
    }

    /// Sends one drip of every token to `to`. Signed by `to`.
    pub fn claim(env: Env, to: Address) -> u64 {
        to.require_auth();
        env.storage().instance().extend_ttl(30 * DAY_LEDGERS, 60 * DAY_LEDGERS);
        let now = env.ledger().timestamp();
        let cooldown = Self::cooldown(env.clone());
        let key = Key::Last(to.clone());
        if let Some(last) = env.storage().temporary().get::<Key, u64>(&key) {
            if now < last + cooldown {
                panic_with_error!(&env, FaucetError::TooSoon);
            }
        }
        let me = env.current_contract_address();
        for d in Self::drips(env.clone()).iter() {
            let t = TokenClient::new(&env, &d.token);
            if t.balance(&me) < d.amount {
                panic_with_error!(&env, FaucetError::Empty);
            }
            t.transfer(&me, &to, &d.amount);
        }
        env.storage().temporary().set(&key, &now);
        let ttl = (cooldown / LEDGER_SECS) as u32 + DAY_LEDGERS;
        env.storage().temporary().extend_ttl(&key, ttl, ttl);
        let next = now + cooldown;
        Claimed { to, next_claim: next }.publish(&env);
        next
    }
}

#[cfg(test)]
mod test {
    extern crate std;
    use super::*;
    use soroban_sdk::{testutils::{Address as _, Ledger}, token::StellarAssetClient, vec, Env};

    const NOW: u64 = 1_800_000_000;

    #[test]
    fn claims_once_per_cooldown_and_refuses_when_empty() {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().with_mut(|l| l.timestamp = NOW);
        let issuer = Address::generate(&env);
        let usdc = env.register_stellar_asset_contract_v2(issuer.clone()).address();
        let btc = env.register_stellar_asset_contract_v2(issuer.clone()).address();
        let f = FaucetClient::new(
            &env,
            &env.register(
                Faucet,
                (
                    vec![
                        &env,
                        Drip { token: usdc.clone(), amount: 10_000_0000000 },
                        Drip { token: btc.clone(), amount: 1_0000000 },
                    ],
                    86_400u64,
                ),
            ),
        );
        StellarAssetClient::new(&env, &usdc).mint(&f.address, &20_000_0000000);
        StellarAssetClient::new(&env, &btc).mint(&f.address, &2_0000000);

        let a = Address::generate(&env);
        assert_eq!(f.next_claim(&a), 0);
        assert_eq!(f.claim(&a), NOW + 86_400);
        assert_eq!(TokenClient::new(&env, &usdc).balance(&a), 10_000_0000000);
        assert_eq!(TokenClient::new(&env, &btc).balance(&a), 1_0000000);
        assert_eq!(
            f.try_claim(&a).err().unwrap().unwrap(),
            FaucetError::TooSoon.into()
        );

        let b = Address::generate(&env);
        f.claim(&b); // second wallet empties the faucet
        let c = Address::generate(&env);
        assert_eq!(f.try_claim(&c).err().unwrap().unwrap(), FaucetError::Empty.into());

        // After the cooldown, the first wallet may claim again (if refilled).
        env.ledger().with_mut(|l| l.timestamp = NOW + 86_400);
        StellarAssetClient::new(&env, &usdc).mint(&f.address, &10_000_0000000);
        StellarAssetClient::new(&env, &btc).mint(&f.address, &1_0000000);
        f.claim(&a);
        assert_eq!(TokenClient::new(&env, &usdc).balance(&a), 20_000_0000000);
    }

    #[test]
    fn claim_needs_the_wallets_signature() {
        let env = Env::default();
        let issuer = Address::generate(&env);
        let usdc = env.register_stellar_asset_contract_v2(issuer).address();
        let f = FaucetClient::new(
            &env,
            &env.register(Faucet, (vec![&env, Drip { token: usdc, amount: 1 }], 3_600u64)),
        );
        assert!(f.try_claim(&Address::generate(&env)).is_err());
    }

    #[test]
    fn constructor_limits() {
        let env = Env::default();
        let usdc = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
        let ok = vec![&env, Drip { token: usdc.clone(), amount: 1 }];
        let bad_amount = vec![&env, Drip { token: usdc, amount: 0 }];
        for (d, cd) in [(ok.clone(), 60u64), (ok.clone(), 8 * 86_400), (Vec::new(&env), 3_600), (bad_amount, 3_600)] {
            let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| env.register(Faucet, (d.clone(), cd))));
            assert!(r.is_err());
        }
    }
}
