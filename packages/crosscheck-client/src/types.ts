import {Address} from '@stellar/stellar-sdk';

    /**
 * Struct: Feed
 */
export interface Feed {
  hold_secs: bigint;
  max_dev_bps: number;
  min_sources: number;
  sources: Array<Source>;
}

/**
 * SEP-40 asset identifier.
 */
 export type Asset =
  { tag: "Stellar"; values: readonly [string] } |
  { tag: "Other"; values: readonly [string] };

/**
 * Full diagnostics for one asset, as the sources stand right now.
 */
export interface Check {
  /**
   * The price: median of the sources used; on `Disagreement` or
   * `TooFewFresh`, the median of all fresh sources (0 when none).
   */
  median: bigint;
  readings: Array<Reading>;
  /**
   * Largest distance of a used source from the price, in basis points.
   * On `Disagreement`, the largest distance of any fresh source from the
   * median of all fresh sources.
   */
  spread_bps: bigint;
  /**
   * The oldest timestamp among the sources used; 0 when none are fresh.
   */
  timestamp: bigint;
  verdict: Verdict;
}

/**
 * The last price the sources agreed on.
 */
export interface Agreed {
  price: bigint;
  /**
   * Ledger time when Crosscheck saw the sources agree.
   */
  seen_at: bigint;
  /**
   * The price's own timestamp (oldest fresh source at the time).
   */
  timestamp: bigint;
}

/**
 * A queued change to one asset's feed.
 */
 export type Change =
  { tag: "Set"; values: readonly [Feed] } |
  { tag: "Remove"; values: void };

/**
 * A source as stored, with the decimals read from the oracle when it was added.
 */
export interface Source {
  asset: Asset;
  decimals: number;
  heartbeat: bigint;
  oracle: string;
}

/**
 * Struct: Pending
 */
export interface Pending {
  change: Change;
  /**
   * Ledger time (seconds) from which anyone may apply the change.
   */
  unlock: bigint;
}

/**
 * Struct: Reading
 */
export interface Reading {
  oracle: string;
  /**
   * Price normalized to Crosscheck's decimals; 0 when there is none.
   */
  price: bigint;
  status: SourceStatus;
  timestamp: bigint;
}

/**
 * Enum: Verdict
 */
export enum Verdict {
  /**
   * Enum Case: Ok
   */
  Ok = 0,
  /**
   * Enum Case: TooFewFresh
   */
  TooFewFresh = 1,
  /**
   * Enum Case: Disagreement
   */
  Disagreement = 2
}

/**
 * SEP-40 price record.
 */
export interface PriceData {
  price: bigint;
  timestamp: bigint;
}

/**
 * A feed as the admin supplies it.
 */
export interface FeedConfig {
  /**
   * Seconds to keep serving the last agreed price when sources stop
   * agreeing. 0 turns the fallback off (fail closed at once).
   */
  hold_secs: bigint;
  /**
   * Largest allowed distance of a source from the price, in bps.
   */
  max_dev_bps: number;
  /**
   * Fresh sources that must agree for a price (they must also be a strict
   * majority of the fresh sources).
   */
  min_sources: number;
  sources: Array<SourceConfig>;
}

/**
 * Event: FeedQueued
 */
export interface FeedQueuedEvent {
  name: "FeedQueued";
  data: {
    asset: Asset;
    change?: Change;
    unlock?: bigint;
  };
}

/**
 * A feed's asset and settings, for the constructor.
 */
export interface InitialFeed {
  asset: Asset;
  config: FeedConfig;
}

/**
 * Event: FeedApplied
 */
export interface FeedAppliedEvent {
  name: "FeedApplied";
  data: {
    asset: Asset;
    change?: Change;
  };
}

/**
 * A source as the admin supplies it.
 */
export interface SourceConfig {
  /**
   * The asset key to ask that oracle for.
   */
  asset: Asset;
  /**
   * Seconds after which this source's price counts as stale.
   */
  heartbeat: bigint;
  /**
   * SEP-40 oracle contract.
   */
  oracle: string;
}

/**
 * Why a source did or did not count.
 */
export enum SourceStatus {
  /**
   * Enum Case: Ok
   */
  Ok = 0,
  /**
   * The oracle returned no price, or the call failed.
   */
  Missing = 1,
  /**
   * Older than the source's heartbeat.
   */
  Stale = 2,
  /**
   * Non-positive price, a timestamp in the future, or a decimals overflow.
   */
  Invalid = 3,
  /**
   * Fresh, but outside the band around the price; not used.
   */
  Outlier = 4
}

/**
 * Event: AdminChanged
 */
export interface AdminChangedEvent {
  name: "AdminChanged";
  data: {
    admin?: string;
  };
}

/**
 * Event: AdminProposed
 */
export interface AdminProposedEvent {
  name: "AdminProposed";
  data: {
    admin?: string;
    proposed?: string;
  };
}

/**
 * Event: FeedCancelled
 */
export interface FeedCancelledEvent {
  name: "FeedCancelled";
  data: {
    asset: Asset;
  };
}

/**
 * Error Enum: CrosscheckError
 */
export const CrosscheckError = {
  1 : { message: "AssetNotFound" },
  2 : { message: "InvalidConfig" },
  3 : { message: "InvalidSource" },
  4 : { message: "TooManyAssets" },
  5 : { message: "NothingPending" },
  6 : { message: "StillLocked" },
  7 : { message: "NoProposedAdmin" }
}
    export type ContractEvent = FeedQueuedEvent | FeedAppliedEvent | AdminChangedEvent | AdminProposedEvent | FeedCancelledEvent;
    