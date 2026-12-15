import {Asset, Feed, Check, Pending, PriceData, Agreed, FeedConfig, InitialFeed, ContractEvent} from './types.js';
import {Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  base(options?: MethodOptions): Promise<AssembledTransaction<Asset>>;
  feed(args: { asset: Asset }, options?: MethodOptions): Promise<AssembledTransaction<Feed | null>>;
  admin(options?: MethodOptions): Promise<AssembledTransaction<string>>;
  /**
   * Applies a queued change once its timelock has passed.
   */
  apply(args: { asset: Asset }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Everything the sources say right now and the verdict on it. Does not
   * consider the fallback; see `last_agreed`.
   */
  check(args: { asset: Asset }, options?: MethodOptions): Promise<AssembledTransaction<Check>>;
  delay(options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  assets(options?: MethodOptions): Promise<AssembledTransaction<Array<Asset>>>;
  /**
   * Cancels the queued change for `asset`.
   */
  cancel(args: { asset: Asset }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  pending(args: { asset: Asset }, options?: MethodOptions): Promise<AssembledTransaction<Pending | null>>;
  /**
   * Evaluates the feed and, if the sources agree and the fallback is on,
   * records the agreed price. Lets anyone keep the fallback current.
   */
  refresh(args: { asset: Asset }, options?: MethodOptions): Promise<AssembledTransaction<Check>>;
  decimals(options?: MethodOptions): Promise<AssembledTransaction<number>>;
  /**
   * The median of the fresh sources when they agree. Otherwise `None`,
   * unless the feed's fallback is on and the sources agreed within the
   * last `hold_secs` seconds, in which case that agreed price is returned.
   */
  lastprice(args: { asset: Asset }, options?: MethodOptions): Promise<AssembledTransaction<PriceData | null>>;
  /**
   * The last price the sources agreed on, if the feed's fallback is on and
   * one has been recorded recently.
   */
  last_agreed(args: { asset: Asset }, options?: MethodOptions): Promise<AssembledTransaction<Agreed | null>>;
  /**
   * Step 2 of 2: the proposed admin accepts.
   */
  accept_admin(options?: MethodOptions): Promise<AssembledTransaction<void>>;
  /**
   * Step 1 of 2: the current admin proposes a successor.
   */
  propose_admin(args: { new_admin: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<void>>;
  proposed_admin(options?: MethodOptions): Promise<AssembledTransaction<string | null>>;
  /**
   * Queues a new or replacement feed for `asset`. Reads each source's
   * decimals now, so every source must answer `decimals()`.
   */
  queue_set_feed(args: { asset: Asset; config: FeedConfig }, options?: MethodOptions): Promise<AssembledTransaction<Pending>>;
  /**
   * Queues removal of the feed for `asset`.
   */
  queue_remove_feed(args: { asset: Asset }, options?: MethodOptions): Promise<AssembledTransaction<Pending>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAQAAAAAAAAAAAAAABEZlZWQAAAAEAAAAAAAAAAlob2xkX3NlY3MAAAAAAAAGAAAAAAAAAAttYXhfZGV2X2JwcwAAAAAEAAAAAAAAAAttaW5fc291cmNlcwAAAAAEAAAAAAAAAAdzb3VyY2VzAAAAA+oAAAfQAAAABlNvdXJjZQAA", "AAAAAgAAABhTRVAtNDAgYXNzZXQgaWRlbnRpZmllci4AAAAAAAAABUFzc2V0AAAAAAAAAgAAAAEAAAAAAAAAB1N0ZWxsYXIAAAAAAQAAABMAAAABAAAAAAAAAAVPdGhlcgAAAAAAAAEAAAAR", "AAAAAQAAAD9GdWxsIGRpYWdub3N0aWNzIGZvciBvbmUgYXNzZXQsIGFzIHRoZSBzb3VyY2VzIHN0YW5kIHJpZ2h0IG5vdy4AAAAAAAAAAAVDaGVjawAAAAAAAAUAAAB5VGhlIHByaWNlOiBtZWRpYW4gb2YgdGhlIHNvdXJjZXMgdXNlZDsgb24gYERpc2FncmVlbWVudGAgb3IKYFRvb0Zld0ZyZXNoYCwgdGhlIG1lZGlhbiBvZiBhbGwgZnJlc2ggc291cmNlcyAoMCB3aGVuIG5vbmUpLgAAAAAAAAZtZWRpYW4AAAAAAAsAAAAAAAAACHJlYWRpbmdzAAAD6gAAB9AAAAAHUmVhZGluZwAAAACkTGFyZ2VzdCBkaXN0YW5jZSBvZiBhIHVzZWQgc291cmNlIGZyb20gdGhlIHByaWNlLCBpbiBiYXNpcyBwb2ludHMuCk9uIGBEaXNhZ3JlZW1lbnRgLCB0aGUgbGFyZ2VzdCBkaXN0YW5jZSBvZiBhbnkgZnJlc2ggc291cmNlIGZyb20gdGhlCm1lZGlhbiBvZiBhbGwgZnJlc2ggc291cmNlcy4AAAAKc3ByZWFkX2JwcwAAAAAACwAAAENUaGUgb2xkZXN0IHRpbWVzdGFtcCBhbW9uZyB0aGUgc291cmNlcyB1c2VkOyAwIHdoZW4gbm9uZSBhcmUgZnJlc2guAAAAAAl0aW1lc3RhbXAAAAAAAAAGAAAAAAAAAAd2ZXJkaWN0AAAAB9AAAAAHVmVyZGljdAA=", "AAAAAQAAACVUaGUgbGFzdCBwcmljZSB0aGUgc291cmNlcyBhZ3JlZWQgb24uAAAAAAAAAAAAAAZBZ3JlZWQAAAAAAAMAAAAAAAAABXByaWNlAAAAAAAACwAAADJMZWRnZXIgdGltZSB3aGVuIENyb3NzY2hlY2sgc2F3IHRoZSBzb3VyY2VzIGFncmVlLgAAAAAAB3NlZW5fYXQAAAAABgAAADxUaGUgcHJpY2UncyBvd24gdGltZXN0YW1wIChvbGRlc3QgZnJlc2ggc291cmNlIGF0IHRoZSB0aW1lKS4AAAAJdGltZXN0YW1wAAAAAAAABg==", "AAAAAgAAACRBIHF1ZXVlZCBjaGFuZ2UgdG8gb25lIGFzc2V0J3MgZmVlZC4AAAAAAAAABkNoYW5nZQAAAAAAAgAAAAEAAAAAAAAAA1NldAAAAAABAAAH0AAAAARGZWVkAAAAAAAAAAAAAAAGUmVtb3ZlAAA=", "AAAAAQAAAE1BIHNvdXJjZSBhcyBzdG9yZWQsIHdpdGggdGhlIGRlY2ltYWxzIHJlYWQgZnJvbSB0aGUgb3JhY2xlIHdoZW4gaXQgd2FzIGFkZGVkLgAAAAAAAAAAAAAGU291cmNlAAAAAAAEAAAAAAAAAAVhc3NldAAAAAAAB9AAAAAFQXNzZXQAAAAAAAAAAAAACGRlY2ltYWxzAAAABAAAAAAAAAAJaGVhcnRiZWF0AAAAAAAABgAAAAAAAAAGb3JhY2xlAAAAAAAT", "AAAAAQAAAAAAAAAAAAAAB1BlbmRpbmcAAAAAAgAAAAAAAAAGY2hhbmdlAAAAAAfQAAAABkNoYW5nZQAAAAAAPUxlZGdlciB0aW1lIChzZWNvbmRzKSBmcm9tIHdoaWNoIGFueW9uZSBtYXkgYXBwbHkgdGhlIGNoYW5nZS4AAAAAAAAGdW5sb2NrAAAAAAAG", "AAAAAQAAAAAAAAAAAAAAB1JlYWRpbmcAAAAABAAAAAAAAAAGb3JhY2xlAAAAAAATAAAAQFByaWNlIG5vcm1hbGl6ZWQgdG8gQ3Jvc3NjaGVjaydzIGRlY2ltYWxzOyAwIHdoZW4gdGhlcmUgaXMgbm9uZS4AAAAFcHJpY2UAAAAAAAALAAAAAAAAAAZzdGF0dXMAAAAAB9AAAAAMU291cmNlU3RhdHVzAAAAAAAAAAl0aW1lc3RhbXAAAAAAAAAG", "AAAAAwAAAAAAAAAAAAAAB1ZlcmRpY3QAAAAAAwAAAAAAAAACT2sAAAAAAAAAAAAAAAAAC1Rvb0Zld0ZyZXNoAAAAAAEAAAAAAAAADERpc2FncmVlbWVudAAAAAI=", "AAAAAQAAABRTRVAtNDAgcHJpY2UgcmVjb3JkLgAAAAAAAAAJUHJpY2VEYXRhAAAAAAAAAgAAAAAAAAAFcHJpY2UAAAAAAAALAAAAAAAAAAl0aW1lc3RhbXAAAAAAAAAG", "AAAAAQAAACBBIGZlZWQgYXMgdGhlIGFkbWluIHN1cHBsaWVzIGl0LgAAAAAAAAAKRmVlZENvbmZpZwAAAAAABAAAAHlTZWNvbmRzIHRvIGtlZXAgc2VydmluZyB0aGUgbGFzdCBhZ3JlZWQgcHJpY2Ugd2hlbiBzb3VyY2VzIHN0b3AKYWdyZWVpbmcuIDAgdHVybnMgdGhlIGZhbGxiYWNrIG9mZiAoZmFpbCBjbG9zZWQgYXQgb25jZSkuAAAAAAAACWhvbGRfc2VjcwAAAAAAAAYAAAA8TGFyZ2VzdCBhbGxvd2VkIGRpc3RhbmNlIG9mIGEgc291cmNlIGZyb20gdGhlIHByaWNlLCBpbiBicHMuAAAAC21heF9kZXZfYnBzAAAAAAQAAABlRnJlc2ggc291cmNlcyB0aGF0IG11c3QgYWdyZWUgZm9yIGEgcHJpY2UgKHRoZXkgbXVzdCBhbHNvIGJlIGEgc3RyaWN0Cm1ham9yaXR5IG9mIHRoZSBmcmVzaCBzb3VyY2VzKS4AAAAAAAALbWluX3NvdXJjZXMAAAAABAAAAAAAAAAHc291cmNlcwAAAAPqAAAH0AAAAAxTb3VyY2VDb25maWc=", "AAAABQAAAAAAAAAAAAAACkZlZWRRdWV1ZWQAAAAAAAEAAAALZmVlZF9xdWV1ZWQAAAAAAwAAAAAAAAAFYXNzZXQAAAAAAAfQAAAABUFzc2V0AAAAAAAAAQAAAAAAAAAGY2hhbmdlAAAAAAfQAAAABkNoYW5nZQAAAAAAAAAAAAAAAAAGdW5sb2NrAAAAAAAGAAAAAAAAAAI=", "AAAAAQAAADFBIGZlZWQncyBhc3NldCBhbmQgc2V0dGluZ3MsIGZvciB0aGUgY29uc3RydWN0b3IuAAAAAAAAAAAAAAtJbml0aWFsRmVlZAAAAAACAAAAAAAAAAVhc3NldAAAAAAAB9AAAAAFQXNzZXQAAAAAAAAAAAAABmNvbmZpZwAAAAAH0AAAAApGZWVkQ29uZmlnAAA=", "AAAABQAAAAAAAAAAAAAAC0ZlZWRBcHBsaWVkAAAAAAEAAAAMZmVlZF9hcHBsaWVkAAAAAgAAAAAAAAAFYXNzZXQAAAAAAAfQAAAABUFzc2V0AAAAAAAAAQAAAAAAAAAGY2hhbmdlAAAAAAfQAAAABkNoYW5nZQAAAAAAAAAAAAI=", "AAAAAQAAACJBIHNvdXJjZSBhcyB0aGUgYWRtaW4gc3VwcGxpZXMgaXQuAAAAAAAAAAAADFNvdXJjZUNvbmZpZwAAAAMAAAAlVGhlIGFzc2V0IGtleSB0byBhc2sgdGhhdCBvcmFjbGUgZm9yLgAAAAAAAAVhc3NldAAAAAAAB9AAAAAFQXNzZXQAAAAAAAA4U2Vjb25kcyBhZnRlciB3aGljaCB0aGlzIHNvdXJjZSdzIHByaWNlIGNvdW50cyBhcyBzdGFsZS4AAAAJaGVhcnRiZWF0AAAAAAAABgAAABdTRVAtNDAgb3JhY2xlIGNvbnRyYWN0LgAAAAAGb3JhY2xlAAAAAAAT", "AAAAAwAAACJXaHkgYSBzb3VyY2UgZGlkIG9yIGRpZCBub3QgY291bnQuAAAAAAAAAAAADFNvdXJjZVN0YXR1cwAAAAUAAAAAAAAAAk9rAAAAAAAAAAAAMVRoZSBvcmFjbGUgcmV0dXJuZWQgbm8gcHJpY2UsIG9yIHRoZSBjYWxsIGZhaWxlZC4AAAAAAAAHTWlzc2luZwAAAAABAAAAIk9sZGVyIHRoYW4gdGhlIHNvdXJjZSdzIGhlYXJ0YmVhdC4AAAAAAAVTdGFsZQAAAAAAAAIAAABGTm9uLXBvc2l0aXZlIHByaWNlLCBhIHRpbWVzdGFtcCBpbiB0aGUgZnV0dXJlLCBvciBhIGRlY2ltYWxzIG92ZXJmbG93LgAAAAAAB0ludmFsaWQAAAAAAwAAADdGcmVzaCwgYnV0IG91dHNpZGUgdGhlIGJhbmQgYXJvdW5kIHRoZSBwcmljZTsgbm90IHVzZWQuAAAAAAdPdXRsaWVyAAAAAAQ=", "AAAABQAAAAAAAAAAAAAADEFkbWluQ2hhbmdlZAAAAAEAAAANYWRtaW5fY2hhbmdlZAAAAAAAAAEAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAC", "AAAABQAAAAAAAAAAAAAADUFkbWluUHJvcG9zZWQAAAAAAAABAAAADmFkbWluX3Byb3Bvc2VkAAAAAAACAAAAAAAAAAVhZG1pbgAAAAAAABMAAAAAAAAAAAAAAAhwcm9wb3NlZAAAABMAAAAAAAAAAg==", "AAAABQAAAAAAAAAAAAAADUZlZWRDYW5jZWxsZWQAAAAAAAABAAAADmZlZWRfY2FuY2VsbGVkAAAAAAABAAAAAAAAAAVhc3NldAAAAAAAB9AAAAAFQXNzZXQAAAAAAAABAAAAAg==", "AAAABAAAAAAAAAAAAAAAD0Nyb3NzY2hlY2tFcnJvcgAAAAAHAAAAAAAAAA1Bc3NldE5vdEZvdW5kAAAAAAAAAQAAAAAAAAANSW52YWxpZENvbmZpZwAAAAAAAAIAAAAAAAAADUludmFsaWRTb3VyY2UAAAAAAAADAAAAAAAAAA1Ub29NYW55QXNzZXRzAAAAAAAABAAAAAAAAAAOTm90aGluZ1BlbmRpbmcAAAAAAAUAAAAAAAAAC1N0aWxsTG9ja2VkAAAAAAYAAAAAAAAAD05vUHJvcG9zZWRBZG1pbgAAAAAH", "AAAAAAAAAAAAAAAEYmFzZQAAAAAAAAABAAAH0AAAAAVBc3NldAAAAA==", "AAAAAAAAAAAAAAAEZmVlZAAAAAEAAAAAAAAABWFzc2V0AAAAAAAH0AAAAAVBc3NldAAAAAAAAAEAAAPoAAAH0AAAAARGZWVk", "AAAAAAAAAAAAAAAFYWRtaW4AAAAAAAAAAAAAAQAAABM=", "AAAAAAAAADVBcHBsaWVzIGEgcXVldWVkIGNoYW5nZSBvbmNlIGl0cyB0aW1lbG9jayBoYXMgcGFzc2VkLgAAAAAAAAVhcHBseQAAAAAAAAEAAAAAAAAABWFzc2V0AAAAAAAH0AAAAAVBc3NldAAAAAAAAAA=", "AAAAAAAAAG5FdmVyeXRoaW5nIHRoZSBzb3VyY2VzIHNheSByaWdodCBub3cgYW5kIHRoZSB2ZXJkaWN0IG9uIGl0LiBEb2VzIG5vdApjb25zaWRlciB0aGUgZmFsbGJhY2s7IHNlZSBgbGFzdF9hZ3JlZWRgLgAAAAAABWNoZWNrAAAAAAAAAQAAAAAAAAAFYXNzZXQAAAAAAAfQAAAABUFzc2V0AAAAAAAAAQAAB9AAAAAFQ2hlY2sAAAA=", "AAAAAAAAAAAAAAAFZGVsYXkAAAAAAAAAAAAAAQAAAAY=", "AAAAAAAAAAAAAAAGYXNzZXRzAAAAAAAAAAAAAQAAA+oAAAfQAAAABUFzc2V0AAAA", "AAAAAAAAACZDYW5jZWxzIHRoZSBxdWV1ZWQgY2hhbmdlIGZvciBgYXNzZXRgLgAAAAAABmNhbmNlbAAAAAAAAQAAAAAAAAAFYXNzZXQAAAAAAAfQAAAABUFzc2V0AAAAAAAAAA==", "AAAAAAAAAAAAAAAHcGVuZGluZwAAAAABAAAAAAAAAAVhc3NldAAAAAAAB9AAAAAFQXNzZXQAAAAAAAABAAAD6AAAB9AAAAAHUGVuZGluZwA=", "AAAAAAAAAIVFdmFsdWF0ZXMgdGhlIGZlZWQgYW5kLCBpZiB0aGUgc291cmNlcyBhZ3JlZSBhbmQgdGhlIGZhbGxiYWNrIGlzIG9uLApyZWNvcmRzIHRoZSBhZ3JlZWQgcHJpY2UuIExldHMgYW55b25lIGtlZXAgdGhlIGZhbGxiYWNrIGN1cnJlbnQuAAAAAAAAB3JlZnJlc2gAAAAAAQAAAAAAAAAFYXNzZXQAAAAAAAfQAAAABUFzc2V0AAAAAAAAAQAAB9AAAAAFQ2hlY2sAAAA=", "AAAAAAAAAAAAAAAIZGVjaW1hbHMAAAAAAAAAAQAAAAQ=", "AAAAAAAAAMxUaGUgbWVkaWFuIG9mIHRoZSBmcmVzaCBzb3VyY2VzIHdoZW4gdGhleSBhZ3JlZS4gT3RoZXJ3aXNlIGBOb25lYCwKdW5sZXNzIHRoZSBmZWVkJ3MgZmFsbGJhY2sgaXMgb24gYW5kIHRoZSBzb3VyY2VzIGFncmVlZCB3aXRoaW4gdGhlCmxhc3QgYGhvbGRfc2Vjc2Agc2Vjb25kcywgaW4gd2hpY2ggY2FzZSB0aGF0IGFncmVlZCBwcmljZSBpcyByZXR1cm5lZC4AAAAJbGFzdHByaWNlAAAAAAAAAQAAAAAAAAAFYXNzZXQAAAAAAAfQAAAABUFzc2V0AAAAAAAAAQAAA+gAAAfQAAAACVByaWNlRGF0YQAAAA==", "AAAAAAAAAGZUaGUgbGFzdCBwcmljZSB0aGUgc291cmNlcyBhZ3JlZWQgb24sIGlmIHRoZSBmZWVkJ3MgZmFsbGJhY2sgaXMgb24gYW5kCm9uZSBoYXMgYmVlbiByZWNvcmRlZCByZWNlbnRseS4AAAAAAAtsYXN0X2FncmVlZAAAAAABAAAAAAAAAAVhc3NldAAAAAAAB9AAAAAFQXNzZXQAAAAAAAABAAAD6AAAB9AAAAAGQWdyZWVkAAA=", "AAAAAAAAAChTdGVwIDIgb2YgMjogdGhlIHByb3Bvc2VkIGFkbWluIGFjY2VwdHMuAAAADGFjY2VwdF9hZG1pbgAAAAAAAAAA", "AAAAAAAAAR4qIGBhZG1pbmAgLSBtYXkgcXVldWUgYW5kIGNhbmNlbCBmZWVkIGNoYW5nZXMKKiBgYmFzZWAgLSB0aGUgYXNzZXQgcHJpY2VzIGFyZSBxdW90ZWQgaW4gKHJlcG9ydGVkIGJ5IGBiYXNlYCkKKiBgZGVjaW1hbHNgIC0gdGhlIGRlY2ltYWxzIG9mIGV2ZXJ5IHByaWNlIENyb3NzY2hlY2sgcmV0dXJucwoqIGBkZWxheWAgLSBzZWNvbmRzIGEgcXVldWVkIGZlZWQgY2hhbmdlIHdhaXRzIGJlZm9yZSBpdCBjYW4gYXBwbHkKKiBgZmVlZHNgIC0gZmVlZHMgdGhhdCB0YWtlIGVmZmVjdCBhdCBkZXBsb3ltZW50AAAAAAANX19jb25zdHJ1Y3RvcgAAAAAAAAUAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAEYmFzZQAAB9AAAAAFQXNzZXQAAAAAAAAAAAAACGRlY2ltYWxzAAAABAAAAAAAAAAFZGVsYXkAAAAAAAAGAAAAAAAAAAVmZWVkcwAAAAAAA+oAAAfQAAAAC0luaXRpYWxGZWVkAAAAAAA=", "AAAAAAAAADRTdGVwIDEgb2YgMjogdGhlIGN1cnJlbnQgYWRtaW4gcHJvcG9zZXMgYSBzdWNjZXNzb3IuAAAADXByb3Bvc2VfYWRtaW4AAAAAAAABAAAAAAAAAAluZXdfYWRtaW4AAAAAAAATAAAAAA==", "AAAAAAAAAAAAAAAOcHJvcG9zZWRfYWRtaW4AAAAAAAAAAAABAAAD6AAAABM=", "AAAAAAAAAHlRdWV1ZXMgYSBuZXcgb3IgcmVwbGFjZW1lbnQgZmVlZCBmb3IgYGFzc2V0YC4gUmVhZHMgZWFjaCBzb3VyY2UncwpkZWNpbWFscyBub3csIHNvIGV2ZXJ5IHNvdXJjZSBtdXN0IGFuc3dlciBgZGVjaW1hbHMoKWAuAAAAAAAADnF1ZXVlX3NldF9mZWVkAAAAAAACAAAAAAAAAAVhc3NldAAAAAAAB9AAAAAFQXNzZXQAAAAAAAAAAAAABmNvbmZpZwAAAAAH0AAAAApGZWVkQ29uZmlnAAAAAAABAAAH0AAAAAdQZW5kaW5nAA==", "AAAAAAAAACdRdWV1ZXMgcmVtb3ZhbCBvZiB0aGUgZmVlZCBmb3IgYGFzc2V0YC4AAAAAEXF1ZXVlX3JlbW92ZV9mZWVkAAAAAAAAAQAAAAAAAAAFYXNzZXQAAAAAAAfQAAAABUFzc2V0AAAAAAAAAQAAB9AAAAAHUGVuZGluZwA="]),
      options
    );
  }

   static deploy<T = Client>(args: { admin: string | Address; base: Asset; decimals: number; delay: bigint; feeds: Array<InitialFeed> }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    base : this.txFromJson<Asset>,  feed : this.txFromJson<Feed | null>,  admin : this.txFromJson<string>,  apply : this.txFromJson<void>,  check : this.txFromJson<Check>,  delay : this.txFromJson<bigint>,  assets : this.txFromJson<Array<Asset>>,  cancel : this.txFromJson<void>,  pending : this.txFromJson<Pending | null>,  refresh : this.txFromJson<Check>,  decimals : this.txFromJson<number>,  lastprice : this.txFromJson<PriceData | null>,  last_agreed : this.txFromJson<Agreed | null>,  accept_admin : this.txFromJson<void>,  propose_admin : this.txFromJson<void>,  proposed_admin : this.txFromJson<string | null>,  queue_set_feed : this.txFromJson<Pending>,  queue_remove_feed : this.txFromJson<Pending>
  };

  /** @deprecated Use fromJson instead. */
  public readonly fromJSON = this.fromJson;

  /**
   * Parse a raw contract event (topics + data) into a typed {@link ContractEvent}.
   */
  parseEvent(topics: xdr.ScVal[] | string[], data: xdr.ScVal | string): ContractEvent | undefined {
    return this.spec.parseEvent(topics, data) as ContractEvent | undefined;
  }
  /**
   * Build a topics filter row for the "FeedQueued" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  feedQueuedEventFilter(topicValues?: { asset?: Asset }): string[] {
    return this.spec.eventTopicFilter("FeedQueued", topicValues);
  }
  /**
   * Build a topics filter row for the "FeedApplied" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  feedAppliedEventFilter(topicValues?: { asset?: Asset }): string[] {
    return this.spec.eventTopicFilter("FeedApplied", topicValues);
  }
  /**
   * Build a topics filter row for the "AdminChanged" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  adminChangedEventFilter(): string[] {
    return this.spec.eventTopicFilter("AdminChanged");
  }
  /**
   * Build a topics filter row for the "AdminProposed" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  adminProposedEventFilter(): string[] {
    return this.spec.eventTopicFilter("AdminProposed");
  }
  /**
   * Build a topics filter row for the "FeedCancelled" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  feedCancelledEventFilter(topicValues?: { asset?: Asset }): string[] {
    return this.spec.eventTopicFilter("FeedCancelled", topicValues);
  }
}