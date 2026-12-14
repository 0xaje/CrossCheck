// Simulates a call with harmless args (which succeeds now), then builds the
// same call with the real args, reusing the simulated footprint, auth shape and
// resources (with headroom). Lets a call that will fail be sent and recorded.
// Usage: node build-swap.mjs <source> <contract> <fn> <simArgsJson> <realArgsJson>
import * as S from "@stellar/stellar-sdk";
const [source, contract, fn, simA, realA] = process.argv.slice(2);
const server = new S.rpc.Server("https://soroban-testnet.stellar.org");
const toScVal = (j) => {
  if (j.sym !== undefined) return S.xdr.ScVal.scvSymbol(j.sym);
  if (j.addr !== undefined) return new S.Address(j.addr).toScVal();
  if (j.u32 !== undefined) return S.xdr.ScVal.scvU32(j.u32);
  if (j.i128 !== undefined) return S.nativeToScVal(BigInt(j.i128), { type: "i128" });
  if (j.vec !== undefined) return S.xdr.ScVal.scvVec(j.vec.map(toScVal));
  if (j.map !== undefined) return S.xdr.ScVal.scvMap(j.map.map(([k, v]) => new S.xdr.ScMapEntry({ key: toScVal(k), val: toScVal(v) })));
  throw new Error("arg");
};
const acct = await server.getAccount(source);
const mk = (args, auth = []) => new S.TransactionBuilder(acct, { fee: "100000", networkPassphrase: S.Networks.TESTNET })
  .addOperation(S.Operation.invokeContractFunction({ contract, function: fn, args, auth })).setTimeout(600).build();
const simArgs = JSON.parse(simA).map(toScVal), realArgs = JSON.parse(realA).map(toScVal);
const sim = await server.simulateTransaction(mk(simArgs));
if (!S.rpc.Api.isSimulationSuccess(sim)) { console.error("harmless simulation failed:", sim.error); process.exit(1); }
const g=(o,k)=>typeof o[k]==="function"?o[k]():o[k];
const auth = sim.result.auth.map(a => { a.rootInvocation.function.contractFn.args = realArgs; return a; });
const r = g(sim.transactionData.build(),"resources");
const data = sim.transactionData
  .setResources(Math.ceil(Number(g(r,"instructions")) * 2), Math.ceil(Number(g(r,"diskReadBytes")) * 1.5) + 2000, Math.ceil(Number(g(r,"writeBytes")) * 1.5) + 2000)
  .setResourceFee(BigInt(sim.minResourceFee) * 3n + 1000000n).build();
const acct2 = await server.getAccount(source);
const tx = new S.TransactionBuilder(acct2, { fee: String(Number(sim.minResourceFee) * 3 + 1100000), networkPassphrase: S.Networks.TESTNET })
  .addOperation(S.Operation.invokeContractFunction({ contract, function: fn, args: realArgs, auth }))
  .setSorobanData(data).setTimeout(600).build();
const fp=g(g(data,"resources"),"footprint"); console.error("footprint ro", g(fp,"readOnly").length, "rw", g(fp,"readWrite").length, "instr", g(g(data,"resources"),"instructions"));
console.log(tx.toXDR());
