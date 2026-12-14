"use strict";
const assert=require("node:assert/strict");
const {scanOwnerExchangeFlows,EXCHANGE_WALLETS,TRANSFER_TOPIC,decodeString,units}=require("../owner-exchange-flow");
const token="0x"+"a".repeat(40), owner="0x"+"b".repeat(40);
const exchange=EXCHANGE_WALLETS.find(x=>x.exchange==="Binance").address, other="0x"+"d".repeat(40);
const topic=a=>"0x"+a.slice(2).padStart(64,"0");
const encodeString=value=>{const bytes=Buffer.from(value).toString("hex"),len=(bytes.length/2).toString(16).padStart(64,"0");return "0x"+"20".padStart(64,"0")+len+bytes.padEnd(Math.ceil(bytes.length/64)*64,"0");};
const mockFetch=async(_url,options)=>{
 const req=JSON.parse(options.body);
 if(req.method==="eth_blockNumber") return new Response(JSON.stringify({result:"0x3000"}));
 if(req.method==="eth_call"){
  const selector=req.params[0].data;
  const result=selector==="0x8da5cb5b"?"0x"+owner.slice(2).padStart(64,"0"):selector==="0x95d89b41"?encodeString("TST"):"0x"+BigInt(8).toString(16).padStart(64,"0");
  return new Response(JSON.stringify({result}));
 }
 if(req.method==="eth_getLogs"){
  assert.equal(req.params[0].address,token);
  assert.equal(req.params[0].topics[0],TRANSFER_TOPIC);
  return new Response(JSON.stringify({result:[
   {topics:[TRANSFER_TOPIC,topic(owner),topic(exchange)],logIndex:"0x1",data:"0x"+BigInt(1250000000).toString(16).padStart(64,"0"),blockNumber:"0x2fff",transactionHash:"0x"+"1".repeat(64)},
   {topics:[TRANSFER_TOPIC,topic(owner),topic("0x"+"c".repeat(40))],logIndex:"0x2",data:"0x"+BigInt(250000000).toString(16).padStart(64,"0"),blockNumber:"0x2ffe",transactionHash:"0x"+"2".repeat(64)},
   {topics:[TRANSFER_TOPIC,topic(other),topic(exchange)],logIndex:"0x3",data:"0x"+BigInt(500000000).toString(16).padStart(64,"0"),blockNumber:"0x3000",transactionHash:"0x"+"3".repeat(64)}
  ]}));
 }
 throw new Error("Unexpected RPC method "+req.method);
};
(async()=>{
 assert.equal(decodeString(encodeString("TST")),"TST");
 assert.equal(units(1250000000n,8),"12.5");
 const out=await scanOwnerExchangeFlows([{contract:token,name:"Test",symbol:"TST"}],{fetch:mockFetch});
 assert.equal(out.tokensScanned,1);
 assert.equal(out.results[0].owner,owner);
 assert.equal(out.results[0].transferCount,3);
 assert.equal(out.results[0].knownExchangeTransfers,2);
 assert.equal(out.events[0].exchange,"Binance");
 assert.equal(out.events.find(e=>e.txHash==="0x"+"1".repeat(64)).amount,"12.5");
 assert.equal(out.events.find(e=>e.to==="0x"+"c".repeat(40)).destinationType,"owner-outgoing-unlabelled");
 assert.equal(out.events.find(e=>e.from===other).signalType,"TOKEN_TO_EXCHANGE");
 assert.equal(out.results[0].walletFlow.status,"available");
 assert.equal(out.results[0].walletFlow.transferEvents,3);
 assert.equal(out.results[0].walletFlow.topNetInflows[0].address,"0x"+"c".repeat(40));
 assert.equal(out.results[0].walletFlow.topNetInflows[0].netAmount,"2.5");
 assert.equal(out.results[0].walletFlow.topNetOutflows[0].address,owner);
 console.log("Owner-to-exchange and net wallet flow tests passed.");
})().catch(error=>{console.error(error);process.exit(1);});
