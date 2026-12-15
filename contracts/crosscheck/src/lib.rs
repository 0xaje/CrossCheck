//! Crosscheck: a SEP-40 price oracle that answers only when independent
//! sources agree.
//!
//! For each asset a feed lists 1-5 source oracles (each a SEP-40 contract),
//! how long each source may go without updating (its own heartbeat), how many
//! fresh sources are required, and how far any fresh source may sit from the
//! median. `lastprice` returns the median of the fresh sources when they all
//! sit inside the band. When one or more fresh sources are outside it, a
//! strict majority of the fresh sources (and at least the minimum) that agree
//! with each other still sets the price, and the others are reported as
//! outliers; a single bad source among three cannot pause the pool. With no
//! such majority (for example 1 against 1), or too few fresh sources, it
//! returns `None`. A lending pool that reads `None` cannot price the asset,
//! so the transaction fails closed.
//!
//! Admin powers are limited and visible:
//! * Feeds given to the constructor take effect at deployment.
//! * Every later change (add, replace or remove a feed) is queued and only
//!   takes effect after `delay` seconds, so users can see it coming.
//!   Anyone may apply a change once it is unlocked; the admin may cancel it.
//! * The admin role moves in two steps (propose, then accept).
//!
//! Optional fallback (`hold_secs`, off when 0): when sources stop agreeing,
//! `lastprice` keeps returning the last price they agreed on for at most
//! `hold_secs` seconds, so liquidations need not stop the instant a source
//! misbehaves. A manipulated source cannot move the held price.
#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    panic_with_error, Address, Env, Symbol, Vec,
};

pub const MAX_SOURCES: u32 = 5;
pub const MAX_ASSETS: u32 = 50;
pub const MAX_DEV_BPS: u32 = 5_000;
pub const MAX_HEARTBEAT: u64 = 2 * 24 * 60 * 60;
/// Longest allowed timelock on feed changes (30 days).
pub const MAX_DELAY: u64 = 30 * 24 * 60 * 60;
/// Longest a last agreed price may be held when sources disagree (1 hour).
pub const MAX_HOLD: u64 = 60 * 60;
/// A source timestamp further than this in the future is treated as invalid.
pub const FUTURE_TOLERANCE: u64 = 60;

const DAY_LEDGERS: u32 = 17_280;
const TTL_THRESHOLD: u32 = 30 * DAY_LEDGERS;
const TTL_EXTEND: u32 = 60 * DAY_LEDGERS;
/// Temporary storage lifetime for a held price: 1 day, well past MAX_HOLD.
const HOLD_TTL: u32 = DAY_LEDGERS;

/// SEP-40 asset identifier.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

/// SEP-40 price record.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

/// The subset of SEP-40 Crosscheck reads from its sources.
#[contractclient(name = "Sep40Client")]
pub trait Sep40 {
    fn decimals(env: Env) -> u32;
    fn lastprice(env: Env, asset: Asset) -> Option<PriceData>;
}

/// A source as the admin supplies it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SourceConfig {
    /// SEP-40 oracle contract.
    pub oracle: Address,
    /// The asset key to ask that oracle for.
    pub asset: Asset,
    /// Seconds after which this source's price counts as stale.
    pub heartbeat: u64,
}

/// A feed as the admin supplies it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FeedConfig {
    pub sources: Vec<SourceConfig>,
    /// Fresh sources that must agree for a price (they must also be a strict
    /// majority of the fresh sources).
    pub min_sources: u32,
    /// Largest allowed distance of a source from the price, in bps.
    pub max_dev_bps: u32,
    /// Seconds to keep serving the last agreed price when sources stop
    /// agreeing. 0 turns the fallback off (fail closed at once).
    pub hold_secs: u64,
}

/// A feed's asset and settings, for the constructor.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InitialFeed {
    pub asset: Asset,
    pub config: FeedConfig,
}

/// A source as stored, with the decimals read from the oracle when it was added.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Source {
    pub oracle: Address,
    pub asset: Asset,
    pub heartbeat: u64,
    pub decimals: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Feed {
    pub sources: Vec<Source>,
    pub min_sources: u32,
    pub max_dev_bps: u32,
    pub hold_secs: u64,
}

/// A queued change to one asset's feed.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Change {
    Set(Feed),
    Remove,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Pending {
    pub change: Change,
    /// Ledger time (seconds) from which anyone may apply the change.
    pub unlock: u64,
}

/// The last price the sources agreed on.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Agreed {
    pub price: i128,
    /// The price's own timestamp (oldest fresh source at the time).
    pub timestamp: u64,
    /// Ledger time when Crosscheck saw the sources agree.
    pub seen_at: u64,
}

/// Why a source did or did not count.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum SourceStatus {
    Ok = 0,
    /// The oracle returned no price, or the call failed.
    Missing = 1,
    /// Older than the source's heartbeat.
    Stale = 2,
    /// Non-positive price, a timestamp in the future, or a decimals overflow.
    Invalid = 3,
    /// Fresh, but outside the band around the price; not used.
    Outlier = 4,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Reading {
    pub oracle: Address,
    /// Price normalized to Crosscheck's decimals; 0 when there is none.
    pub price: i128,
    pub timestamp: u64,
    pub status: SourceStatus,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Verdict {
    Ok = 0,
    TooFewFresh = 1,
    Disagreement = 2,
}

/// Full diagnostics for one asset, as the sources stand right now.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Check {
    pub verdict: Verdict,
    /// The price: median of the sources used; on `Disagreement` or
    /// `TooFewFresh`, the median of all fresh sources (0 when none).
    pub median: i128,
    /// Largest distance of a used source from the price, in basis points.
    /// On `Disagreement`, the largest distance of any fresh source from the
    /// median of all fresh sources.
    pub spread_bps: i128,
    /// The oldest timestamp among the sources used; 0 when none are fresh.
    pub timestamp: u64,
    pub readings: Vec<Reading>,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum CrosscheckError {
    AssetNotFound = 1,
    InvalidConfig = 2,
    InvalidSource = 3,
    TooManyAssets = 4,
    NothingPending = 5,
    StillLocked = 6,
    NoProposedAdmin = 7,
}

// ---------- Events ----------

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FeedQueued {
    #[topic]
    pub asset: Asset,
    pub change: Change,
    pub unlock: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FeedApplied {
    #[topic]
    pub asset: Asset,
    pub change: Change,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FeedCancelled {
    #[topic]
    pub asset: Asset,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AdminProposed {
    pub admin: Address,
    pub proposed: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AdminChanged {
    pub admin: Address,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Admin,
    ProposedAdmin,
    Base,
    Decimals,
    Delay,
    Assets,
    Feed(Asset),
    Pending(Asset),
    Agreed(Asset),
}

#[contract]
pub struct Crosscheck;

#[contractimpl]
impl Crosscheck {
    /// * `admin` - may queue and cancel feed changes
    /// * `base` - the asset prices are quoted in (reported by `base`)
    /// * `decimals` - the decimals of every price Crosscheck returns
    /// * `delay` - seconds a queued feed change waits before it can apply
    /// * `feeds` - feeds that take effect at deployment
    pub fn __constructor(
        env: Env,
        admin: Address,
        base: Asset,
        decimals: u32,
        delay: u64,
        feeds: Vec<InitialFeed>,
    ) {
        if decimals > 18 || delay > MAX_DELAY || feeds.len() > MAX_ASSETS {
            panic_with_error!(&env, CrosscheckError::InvalidConfig);
        }
        let s = env.storage().instance();
        s.set(&Key::Admin, &admin);
        s.set(&Key::Base, &base);
        s.set(&Key::Decimals, &decimals);
        s.set(&Key::Delay, &delay);
        s.set(&Key::Assets, &Vec::<Asset>::new(&env));
        for f in feeds.iter() {
            let feed = build_feed(&env, &f.config);
            if env.storage().persistent().has(&Key::Feed(f.asset.clone())) {
                panic_with_error!(&env, CrosscheckError::InvalidConfig);
            }
            store_feed(&env, &f.asset, &feed);
        }
        extend_instance(&env);
    }

    // ---------- SEP-40 (read) ----------

    pub fn base(env: Env) -> Asset {
        extend_instance(&env);
        env.storage().instance().get(&Key::Base).unwrap()
    }

    pub fn decimals(env: Env) -> u32 {
        extend_instance(&env);
        env.storage().instance().get(&Key::Decimals).unwrap()
    }

    pub fn assets(env: Env) -> Vec<Asset> {
        extend_instance(&env);
        env.storage().instance().get(&Key::Assets).unwrap()
    }

    /// The median of the fresh sources when they agree. Otherwise `None`,
    /// unless the feed's fallback is on and the sources agreed within the
    /// last `hold_secs` seconds, in which case that agreed price is returned.
    pub fn lastprice(env: Env, asset: Asset) -> Option<PriceData> {
        let feed = load_feed(&env, &asset);
        let check = evaluate(&env, &feed, Self::decimals(env.clone()));
        let now = env.ledger().timestamp();
        if check.verdict == Verdict::Ok {
            if feed.hold_secs > 0 {
                record_agreed(&env, &asset, &check, now);
            }
            return Some(PriceData {
                price: check.median,
                timestamp: check.timestamp,
            });
        }
        if feed.hold_secs > 0 {
            if let Some(a) = env
                .storage()
                .temporary()
                .get::<Key, Agreed>(&Key::Agreed(asset))
            {
                if now.saturating_sub(a.seen_at) <= feed.hold_secs {
                    return Some(PriceData {
                        price: a.price,
                        timestamp: a.timestamp,
                    });
                }
            }
        }
        None
    }

    // ---------- Diagnostics (read-only) ----------

    /// Everything the sources say right now and the verdict on it. Does not
    /// consider the fallback; see `last_agreed`.
    pub fn check(env: Env, asset: Asset) -> Check {
        let feed = load_feed(&env, &asset);
        evaluate(&env, &feed, Self::decimals(env.clone()))
    }

    /// The last price the sources agreed on, if the feed's fallback is on and
    /// one has been recorded recently.
    pub fn last_agreed(env: Env, asset: Asset) -> Option<Agreed> {
        env.storage().temporary().get(&Key::Agreed(asset))
    }

    pub fn feed(env: Env, asset: Asset) -> Option<Feed> {
        extend_instance(&env);
        env.storage().persistent().get(&Key::Feed(asset))
    }

    pub fn pending(env: Env, asset: Asset) -> Option<Pending> {
        env.storage().persistent().get(&Key::Pending(asset))
    }

    pub fn delay(env: Env) -> u64 {
        env.storage().instance().get(&Key::Delay).unwrap()
    }

    pub fn admin(env: Env) -> Address {
        extend_instance(&env);
        env.storage().instance().get(&Key::Admin).unwrap()
    }

    pub fn proposed_admin(env: Env) -> Option<Address> {
        env.storage().instance().get(&Key::ProposedAdmin)
    }

    // ---------- Keepers (anyone) ----------

    /// Evaluates the feed and, if the sources agree and the fallback is on,
    /// records the agreed price. Lets anyone keep the fallback current.
    pub fn refresh(env: Env, asset: Asset) -> Check {
        let feed = load_feed(&env, &asset);
        let check = evaluate(&env, &feed, Self::decimals(env.clone()));
        if check.verdict == Verdict::Ok && feed.hold_secs > 0 {
            record_agreed(&env, &asset, &check, env.ledger().timestamp());
        }
        check
    }

    /// Applies a queued change once its timelock has passed.
    pub fn apply(env: Env, asset: Asset) {
        let pkey = Key::Pending(asset.clone());
        let pending: Pending = match env.storage().persistent().get(&pkey) {
            Some(p) => p,
            None => panic_with_error!(&env, CrosscheckError::NothingPending),
        };
        if env.ledger().timestamp() < pending.unlock {
            panic_with_error!(&env, CrosscheckError::StillLocked);
        }
        env.storage().persistent().remove(&pkey);
        match &pending.change {
            Change::Set(feed) => store_feed(&env, &asset, feed),
            Change::Remove => {
                env.storage().persistent().remove(&Key::Feed(asset.clone()));
                env.storage().temporary().remove(&Key::Agreed(asset.clone()));
                let mut assets: Vec<Asset> = env.storage().instance().get(&Key::Assets).unwrap();
                if let Some(i) = assets.first_index_of(&asset) {
                    assets.remove(i);
                }
                env.storage().instance().set(&Key::Assets, &assets);
            }
        }
        extend_instance(&env);
        FeedApplied {
            asset,
            change: pending.change,
        }
        .publish(&env);
    }

    // ---------- Admin ----------

    /// Queues a new or replacement feed for `asset`. Reads each source's
    /// decimals now, so every source must answer `decimals()`.
    pub fn queue_set_feed(env: Env, asset: Asset, config: FeedConfig) -> Pending {
        require_admin(&env);
        let feed = build_feed(&env, &config);
        let assets: Vec<Asset> = env.storage().instance().get(&Key::Assets).unwrap();
        if !assets.contains(&asset) && assets.len() >= MAX_ASSETS {
            panic_with_error!(&env, CrosscheckError::TooManyAssets);
        }
        queue(&env, asset, Change::Set(feed))
    }

    /// Queues removal of the feed for `asset`.
    pub fn queue_remove_feed(env: Env, asset: Asset) -> Pending {
        require_admin(&env);
        if !env.storage().persistent().has(&Key::Feed(asset.clone())) {
            panic_with_error!(&env, CrosscheckError::AssetNotFound);
        }
        queue(&env, asset, Change::Remove)
    }

    /// Cancels the queued change for `asset`.
    pub fn cancel(env: Env, asset: Asset) {
        require_admin(&env);
        let pkey = Key::Pending(asset.clone());
        if !env.storage().persistent().has(&pkey) {
            panic_with_error!(&env, CrosscheckError::NothingPending);
        }
        env.storage().persistent().remove(&pkey);
        FeedCancelled { asset }.publish(&env);
    }

    /// Step 1 of 2: the current admin proposes a successor.
    pub fn propose_admin(env: Env, new_admin: Address) {
        let admin = require_admin(&env);
        env.storage().instance().set(&Key::ProposedAdmin, &new_admin);
        extend_instance(&env);
        AdminProposed {
            admin,
            proposed: new_admin,
        }
        .publish(&env);
    }

    /// Step 2 of 2: the proposed admin accepts.
    pub fn accept_admin(env: Env) {
        let proposed: Address = match env.storage().instance().get(&Key::ProposedAdmin) {
            Some(a) => a,
            None => panic_with_error!(&env, CrosscheckError::NoProposedAdmin),
        };
        proposed.require_auth();
        env.storage().instance().set(&Key::Admin, &proposed);
        env.storage().instance().remove(&Key::ProposedAdmin);
        extend_instance(&env);
        AdminChanged { admin: proposed }.publish(&env);
    }
}

fn require_admin(env: &Env) -> Address {
    let admin: Address = env.storage().instance().get(&Key::Admin).unwrap();
    admin.require_auth();
    admin
}

fn extend_instance(env: &Env) {
    env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}

fn load_feed(env: &Env, asset: &Asset) -> Feed {
    extend_instance(env);
    let key = Key::Feed(asset.clone());
    let feed: Feed = match env.storage().persistent().get(&key) {
        Some(f) => f,
        None => panic_with_error!(env, CrosscheckError::AssetNotFound),
    };
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
    feed
}

fn queue(env: &Env, asset: Asset, change: Change) -> Pending {
    let delay: u64 = env.storage().instance().get(&Key::Delay).unwrap();
    let pending = Pending {
        change,
        unlock: env.ledger().timestamp() + delay,
    };
    let pkey = Key::Pending(asset.clone());
    env.storage().persistent().set(&pkey, &pending);
    env.storage()
        .persistent()
        .extend_ttl(&pkey, TTL_THRESHOLD, TTL_EXTEND);
    extend_instance(env);
    FeedQueued {
        asset,
        change: pending.change.clone(),
        unlock: pending.unlock,
    }
    .publish(env);
    pending
}

fn store_feed(env: &Env, asset: &Asset, feed: &Feed) {
    let key = Key::Feed(asset.clone());
    env.storage().persistent().set(&key, feed);
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND);
    // A new configuration must earn its own agreed price.
    env.storage().temporary().remove(&Key::Agreed(asset.clone()));
    let mut assets: Vec<Asset> = env.storage().instance().get(&Key::Assets).unwrap();
    if !assets.contains(asset) {
        if assets.len() >= MAX_ASSETS {
            panic_with_error!(env, CrosscheckError::TooManyAssets);
        }
        assets.push_back(asset.clone());
        env.storage().instance().set(&Key::Assets, &assets);
    }
}

fn record_agreed(env: &Env, asset: &Asset, check: &Check, now: u64) {
    let key = Key::Agreed(asset.clone());
    env.storage().temporary().set(
        &key,
        &Agreed {
            price: check.median,
            timestamp: check.timestamp,
            seen_at: now,
        },
    );
    env.storage().temporary().extend_ttl(&key, HOLD_TTL, HOLD_TTL);
}

/// Validates a feed configuration and reads each source's decimals.
fn build_feed(env: &Env, cfg: &FeedConfig) -> Feed {
    let n = cfg.sources.len();
    if n == 0
        || n > MAX_SOURCES
        || cfg.min_sources == 0
        || cfg.min_sources > n
        || cfg.max_dev_bps == 0
        || cfg.max_dev_bps > MAX_DEV_BPS
        || cfg.hold_secs > MAX_HOLD
    {
        panic_with_error!(env, CrosscheckError::InvalidConfig);
    }
    let mut stored = Vec::<Source>::new(env);
    for (i, src) in cfg.sources.iter().enumerate() {
        if src.heartbeat == 0 || src.heartbeat > MAX_HEARTBEAT {
            panic_with_error!(env, CrosscheckError::InvalidConfig);
        }
        if src.oracle == env.current_contract_address() {
            panic_with_error!(env, CrosscheckError::InvalidSource);
        }
        for prev in cfg.sources.iter().take(i) {
            if prev.oracle == src.oracle && prev.asset == src.asset {
                panic_with_error!(env, CrosscheckError::InvalidConfig);
            }
        }
        let decimals = match Sep40Client::new(env, &src.oracle).try_decimals() {
            Ok(Ok(d)) if d <= 18 => d,
            _ => panic_with_error!(env, CrosscheckError::InvalidSource),
        };
        stored.push_back(Source {
            oracle: src.oracle,
            asset: src.asset,
            heartbeat: src.heartbeat,
            decimals,
        });
    }
    Feed {
        sources: stored,
        min_sources: cfg.min_sources,
        max_dev_bps: cfg.max_dev_bps,
        hold_secs: cfg.hold_secs,
    }
}

fn pow10(exp: u32) -> Option<i128> {
    10i128.checked_pow(exp)
}

/// Rescale `price` from `from` decimals to `to` decimals.
pub fn normalize(price: i128, from: u32, to: u32) -> Option<i128> {
    if from == to {
        Some(price)
    } else if from > to {
        Some(price / pow10(from - to)?)
    } else {
        price.checked_mul(pow10(to - from)?)
    }
}

/// Median of a small list (sorted in place by insertion sort). Even lengths
/// take the floor of the mean of the two middle values.
pub fn median(env: &Env, values: &Vec<i128>) -> i128 {
    let mut sorted = Vec::<i128>::new(env);
    for v in values.iter() {
        let mut i = sorted.len();
        while i > 0 && sorted.get_unchecked(i - 1) > v {
            i -= 1;
        }
        sorted.insert(i, v);
    }
    let n = sorted.len();
    let mid = n / 2;
    if n % 2 == 1 {
        sorted.get_unchecked(mid)
    } else {
        let a = sorted.get_unchecked(mid - 1);
        let b = sorted.get_unchecked(mid);
        a + (b - a) / 2
    }
}

/// Distance of `price` from `median`, in basis points of the median.
fn dev_bps(price: i128, median: i128) -> i128 {
    let diff = (price - median).abs();
    match diff.checked_mul(10_000) {
        Some(x) => x / median,
        None => i128::MAX,
    }
}

fn evaluate(env: &Env, feed: &Feed, decimals: u32) -> Check {
    let now = env.ledger().timestamp();
    let mut readings = Vec::<Reading>::new(env);
    let mut fresh = Vec::<i128>::new(env);
    let mut oldest: u64 = u64::MAX;

    for src in feed.sources.iter() {
        let client = Sep40Client::new(env, &src.oracle);
        let (status, price, ts) = match client.try_lastprice(&src.asset) {
            Ok(Ok(Some(pd))) => {
                let normalized = normalize(pd.price, src.decimals, decimals);
                if pd.price <= 0
                    || pd.timestamp > now.saturating_add(FUTURE_TOLERANCE)
                    || normalized.is_none()
                    || normalized == Some(0)
                {
                    (SourceStatus::Invalid, 0, pd.timestamp)
                } else if now.saturating_sub(pd.timestamp) > src.heartbeat {
                    (SourceStatus::Stale, normalized.unwrap(), pd.timestamp)
                } else {
                    (SourceStatus::Ok, normalized.unwrap(), pd.timestamp)
                }
            }
            _ => (SourceStatus::Missing, 0, 0),
        };
        if status == SourceStatus::Ok {
            fresh.push_back(price);
            if ts < oldest {
                oldest = ts;
            }
        }
        readings.push_back(Reading {
            oracle: src.oracle.clone(),
            price,
            timestamp: ts,
            status,
        });
    }

    if fresh.is_empty() || fresh.len() < feed.min_sources {
        let med = if fresh.is_empty() { 0 } else { median(env, &fresh) };
        return Check {
            verdict: Verdict::TooFewFresh,
            median: med,
            spread_bps: 0,
            timestamp: if fresh.is_empty() { 0 } else { oldest },
            readings,
        };
    }

    let med = median(env, &fresh);
    let spread = max_dev(&fresh, med);
    if spread <= feed.max_dev_bps as i128 {
        return Check {
            verdict: Verdict::Ok,
            median: med,
            spread_bps: spread,
            timestamp: oldest,
            readings,
        };
    }

    // The fresh sources do not all agree. A strict majority of them that
    // agree with each other may still price the asset: their median is used
    // and the rest are marked as outliers. A minority can never set the price.
    if let Some((price, used_spread)) = majority(env, &fresh, med, feed) {
        let mut marked = Vec::<Reading>::new(env);
        let mut used_oldest = u64::MAX;
        for mut r in readings.iter() {
            if r.status == SourceStatus::Ok {
                if dev_bps(r.price, price) > feed.max_dev_bps as i128 {
                    r.status = SourceStatus::Outlier;
                } else if r.timestamp < used_oldest {
                    used_oldest = r.timestamp;
                }
            }
            marked.push_back(r);
        }
        return Check {
            verdict: Verdict::Ok,
            median: price,
            spread_bps: used_spread,
            timestamp: used_oldest,
            readings: marked,
        };
    }

    let mut marked = Vec::<Reading>::new(env);
    for mut r in readings.iter() {
        if r.status == SourceStatus::Ok && dev_bps(r.price, med) > feed.max_dev_bps as i128 {
            r.status = SourceStatus::Outlier;
        }
        marked.push_back(r);
    }
    Check {
        verdict: Verdict::Disagreement,
        median: med,
        spread_bps: spread,
        timestamp: oldest,
        readings: marked,
    }
}

/// Largest distance of any value from `med`, in basis points.
fn max_dev(values: &Vec<i128>, med: i128) -> i128 {
    let mut spread: i128 = 0;
    for v in values.iter() {
        let d = dev_bps(v, med);
        if d > spread {
            spread = d;
        }
    }
    spread
}

/// When the fresh sources disagree: the price a strict majority of them
/// agrees on, and the spread among that majority. `None` when no strict
/// majority of at least `min_sources` sits inside the band.
///
/// The sources within the band of the overall median are taken, and their
/// own median is the candidate price. Every fresh source is then measured
/// against the candidate; the ones inside the band must be a strict majority
/// of all fresh sources and at least `min_sources`.
fn majority(env: &Env, fresh: &Vec<i128>, med: i128, feed: &Feed) -> Option<(i128, i128)> {
    let band = feed.max_dev_bps as i128;
    let mut near = Vec::<i128>::new(env);
    for v in fresh.iter() {
        if dev_bps(v, med) <= band {
            near.push_back(v);
        }
    }
    if near.is_empty() {
        return None;
    }
    let price = median(env, &near);
    let mut agreeing = Vec::<i128>::new(env);
    for v in fresh.iter() {
        if dev_bps(v, price) <= band {
            agreeing.push_back(v);
        }
    }
    let n = agreeing.len();
    if n < feed.min_sources || n * 2 <= fresh.len() {
        return None;
    }
    Some((price, max_dev(&agreeing, price)))
}

#[cfg(test)]
mod test;
#[cfg(test)]
mod blend_fixture;
#[cfg(test)]
mod test_blend;
#[cfg(test)]
mod test_props;
