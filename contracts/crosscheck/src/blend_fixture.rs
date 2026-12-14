//! Deploys the real Blend v2 contracts in a test environment.
//!
//! Adapted from `blend-contract-sdk` 2.25.0 `testutils.rs` (MIT, (c) 2025 Blend).
//! The WASM files are Blend's release builds; see `testdata/blend/NOTICE.md`.
//! Loading the WASMs directly lets these tests run on the same soroban-sdk
//! version as the contracts themselves.

pub mod pool {
    soroban_sdk::contractimport!(file = "testdata/blend/pool.wasm");
}
pub mod backstop {
    soroban_sdk::contractimport!(file = "testdata/blend/backstop.wasm");
}
pub mod pool_factory {
    soroban_sdk::contractimport!(file = "testdata/blend/pool_factory.wasm");
}
pub mod emitter {
    soroban_sdk::contractimport!(file = "testdata/blend/emitter.wasm");
}
pub mod comet {
    soroban_sdk::contractimport!(file = "testdata/blend/comet.wasm");
}

use soroban_sdk::{testutils::Address as _, token::StellarAssetClient, vec, Address, Env, Vec};

/// A reserve configuration suitable for tests (Blend's own test default).
pub fn default_reserve_config() -> pool::ReserveConfig {
    pool::ReserveConfig {
        decimals: 7,
        c_factor: 0_7500000,
        l_factor: 0_7500000,
        util: 0_7500000,
        max_util: 0_9500000,
        r_base: 0_0100000,
        r_one: 0_0500000,
        r_two: 0_5000000,
        r_three: 1_5000000,
        reactivity: 0_0000020,
        index: 0,
        supply_cap: 100_000_000_0000000,
        enabled: true,
    }
}

pub struct BlendFixture<'a> {
    pub backstop: backstop::Client<'a>,
    pub pool_factory: pool_factory::Client<'a>,
}

impl<'a> BlendFixture<'a> {
    /// Deploys emitter, comet (BLND:USDC 80:20), backstop and pool factory.
    /// Mints the deployer 200k backstop tokens (enough for 4 pools).
    /// Requires `env.mock_all_auths()`.
    pub fn deploy(env: &Env, deployer: &Address, blnd: &Address, usdc: &Address) -> Self {
        let emitter = env.register(emitter::WASM, ());
        let backstop = Address::generate(env);
        let pool_factory = Address::generate(env);
        let comet = env.register(comet::WASM, ());

        StellarAssetClient::new(env, blnd).mint(deployer, &(1_000_0000000 * 2001));
        StellarAssetClient::new(env, usdc).mint(deployer, &(25_0000000 * 2001));

        let comet_client = comet::Client::new(env, &comet);
        comet_client.init(
            deployer,
            &vec![env, blnd.clone(), usdc.clone()],
            &vec![env, 0_8000000, 0_2000000],
            &vec![env, 1_000_0000000, 25_0000000],
            &0_0030000,
        );
        comet_client.join_pool(
            &199_900_0000000,
            &vec![env, 1_000_0000000 * 2000, 25_0000000 * 2000],
            deployer,
        );

        StellarAssetClient::new(env, blnd).set_admin(&emitter);
        emitter::Client::new(env, &emitter).initialize(blnd, &backstop, &comet);

        env.register_at(
            &backstop,
            backstop::WASM,
            (
                comet,
                emitter,
                blnd.clone(),
                usdc.clone(),
                pool_factory.clone(),
                Vec::<(Address, i128)>::new(env),
            ),
        );
        let pool_hash = env.deployer().upload_contract_wasm(pool::WASM);
        env.register_at(
            &pool_factory,
            pool_factory::WASM,
            (pool_factory::PoolInitMeta {
                backstop: backstop.clone(),
                blnd_id: blnd.clone(),
                pool_hash,
            },),
        );

        BlendFixture {
            backstop: backstop::Client::new(env, &backstop),
            pool_factory: pool_factory::Client::new(env, &pool_factory),
        }
    }
}
