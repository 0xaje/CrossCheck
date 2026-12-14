// Builds an unsigned Soroban transaction WITHOUT simulation, with an explicit
// footprint and resource budget, so that a call that will fail can still be
// submitted and recorded on the ledger as a failed transaction.
// Usage: node build-raw.mjs <spec.json>  -> prints base64 XDR
import fs from "node:fs";
import * as S from "@stellar/stellar-sdk";
const spec = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const server = new S.rpc.Server("https://soroban-testnet.stellar.org");
const sv = (v) => S.xdr.ScVal.fromXDR(v, "base64");
const toScVal = (j) => {           // tiny JSON -> ScVal for our arg shapes
  if (j.sym !== undefined) return S.xdr.ScVal.scvSymbol(j.sym);
  if (j.addr !== undefined) return new S.Address(j.addr).toScVal();
  if (j.u32 !== undefined) return S.xdr.ScVal.scvU32(j.u32);
  if (j.i128 !== undefined) return S.nativeToScVal(BigInt(j.i128), { type: "i128" });
  if (j.vec !== undefined) return S.xdr.ScVal.scvVec(j.vec.map(toScVal));
  if (j.map !== undefined) return S.xdr.ScVal.scvMap(j.map.map(([k, v]) => new S.xdr.ScMapEntry({ key: toScVal(k), val: toScVal(v) })));
  throw new Error("unknown arg " + JSON.stringify(j));
};
const key = (k) => {
  if (k.instance) return S.xdr.LedgerKey.contractData(new S.xdr.LedgerKeyContractData({
    contract: new S.Address(k.instance).toScAddress(), key: S.xdr.ScVal.scvLedgerKeyContractInstance(),
    durability: S.xdr.ContractDataDurability.persistent }));
  if (k.code) return S.xdr.LedgerKey.contractCode(new S.xdr.LedgerKeyContractCode({ hash: Buffer.from(k.code, "hex") }));
  if (k.data) return S.xdr.LedgerKey.contractData(new S.xdr.LedgerKeyContractData({
    contract: new S.Address(k.data).toScAddress(), key: toScVal(k.key),
    durability: k.temporary ? S.xdr.ContractDataDurability.temporary : S.xdr.ContractDataDurability.persistent }));
  if (k.account) return S.xdr.LedgerKey.account(new S.xdr.LedgerKeyAccount({ accountId: S.Keypair.fromPublicKey(k.account).xdrPublicKey() }));
  if (k.trustline) return S.xdr.LedgerKey.trustline(new S.xdr.LedgerKeyTrustLine({ accountId: S.Keypair.fromPublicKey(k.trustline).xdrPublicKey(), asset: new S.Asset(k.code4, k.issuer).toTrustLineXDRObject() }));
  throw new Error("unknown key");
};
const account = await server.getAccount(spec.source);
const args = spec.args.map(toScVal);
let auth = [];
if (spec.authFromSim) {   // reuse auth shape from a simulation, with the real args
  auth = spec.authFromSim.map(a => S.xdr.SorobanAuthorizationEntry.fromXDR(a, "base64"));
  for (const a of auth) a.rootInvocation.function.contractFn.args = args;
}
if (spec.sourceAuth) {     // the tx source authorizes this call (no sub-invocations)
  auth = [new S.xdr.SorobanAuthorizationEntry({
    credentials: S.xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new S.xdr.SorobanAuthorizedInvocation({
      function: S.xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new S.xdr.InvokeContractArgs({
        contractAddress: new S.Address(spec.contract).toScAddress(), functionName: spec.fn, args })),
      subInvocations: [] }) })];
}
const data = new S.SorobanDataBuilder()
  .setReadOnly((spec.readOnly || []).map(key))
  .setReadWrite((spec.readWrite || []).map(key))
  .setResources(spec.instructions, spec.readBytes, spec.writeBytes)
  .setResourceFee(BigInt(spec.resourceFee))
  .build();
const tx = new S.TransactionBuilder(account, { fee: String(spec.resourceFee + 100000), networkPassphrase: S.Networks.TESTNET })
  .addOperation(S.Operation.invokeContractFunction({ contract: spec.contract, function: spec.fn, args, auth }))
  .setSorobanData(data).setTimeout(300).build();
console.log(tx.toXDR());
