"use strict";

const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO = "0x0000000000000000000000000000000000000000";
const DEFAULT_RPC = "https://bsc-rpc.publicnode.com";

// Public BscScan labels observed for BSC exchange wallets. This is a partial,
// manually maintained list; never treat an unlisted address as non-exchange.
const EXCHANGE_WALLETS = [
  { address:"0xf977814e90da44bfa03b6295a0616a897441acec", exchange:"Binance", label:"Binance Hot Wallet 20", source:"BscScan" },
  { address:"0x161ba15a5f335c9f06bb5bbb0a9ce14076fbb645", exchange:"Binance", label:"Binance Hot Wallet 11", source:"BscScan" },
  { address:"0x53f78a071d04224b8e254e243fffc6d9f2f3fa23", exchange:"KuCoin", label:"KuCoin Hot Wallet 2", source:"BscScan" },
  { address:"0x97b9d2102a9a65a26e1ee82d59e42d1b73b68689", exchange:"Bitget", label:"Bitget 3", source:"BscScan" },
  { address:"0x0639556f03714a74a5feeaf5736a4a64ff70d206", exchange:"Bitget", label:"Bitget 4", source:"BscScan" },
  { address:"0xffa8db7b38579e6a2d14f9b347a9ace4d044cd54", exchange:"Bitget", label:"Bitget 35", source:"BscScan" }
];
const EXCHANGE_MAP = new Map(EXCHANGE_WALLETS.map(item => [item.address, item]));
const padTopic = address => "0x" + address.slice(2).toLowerCase().padStart(64,"0");

function decodeString(value) {
  if (typeof value !== "string" || !/^0x[0-9a-f]*$/i.test(value) || value.length < 66) return null;
  const body=value.slice(2);
  try {
    const offset=Number(BigInt("0x"+body.slice(0,64)));
    if (Number.isSafeInteger(offset) && offset>=0 && offset*2+128<=body.length) {
      const length=Number(BigInt("0x"+body.slice(offset*2,offset*2+64)));
      const start=offset*2+64, end=start+length*2;
      if (Number.isSafeInteger(length) && length>0 && end<=body.length)
        return Buffer.from(body.slice(start,end),"hex").toString("utf8").replace(/\u0000/g,"").trim() || null;
    }
  } catch(e) {}
  return Buffer.from(body.slice(0,64),"hex").toString("utf8").replace(/\u0000.*$/s,"").trim() || null;
}
function units(raw, decimals) {
  const base=10n**BigInt(decimals), whole=raw/base;
  const fraction=(raw%base).toString().padStart(decimals,"0").replace(/0+$/,"");
  return whole.toString()+(fraction?"."+fraction:"");
}

async function scanOwnerExchangeFlows(tokens, options) {
  const opts=options||{}, fetchFn=opts.fetch||fetch;
  const rpcUrl=opts.rpcUrl||process.env.BSC_LOGS_RPC_URL||DEFAULT_RPC;
  const windowBlocks=Math.max(100,Math.min(Number(opts.windowBlocks)||10000,20000));
  const maxTokens=Math.max(1,Math.min(Number(opts.maxTokens)||30,40));
  const timeoutMs=Number(opts.timeoutMs)||12000;
  async function rpc(method,params) {
    const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),timeoutMs);
    try {
      const response=await fetchFn(rpcUrl,{method:"POST",headers:{"content-type":"application/json",accept:"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),signal:ctl.signal});
      if(!response.ok) throw new Error("BSC RPC HTTP "+response.status);
      const payload=await response.json();
      if(payload.error) throw new Error("BSC RPC "+payload.error.code+": "+payload.error.message);
      if(!Object.prototype.hasOwnProperty.call(payload,"result")) throw new Error("Invalid BSC RPC response");
      return payload.result;
    } catch(error) { if(error.name==="AbortError") throw new Error("BSC RPC timed out"); throw error; }
    finally { clearTimeout(timer); }
  }
  const head=Number.parseInt(await rpc("eth_blockNumber",[]),16);
  if(!Number.isSafeInteger(head)||head<=0) throw new Error("BSC RPC returned invalid block height");
  const fromBlock=Math.max(0,head-windowBlocks+1);
  const selected=(Array.isArray(tokens)?tokens:[]).filter(t=>/^0x[a-f0-9]{40}$/i.test(String(t.contract||""))).slice(0,maxTokens);
  const results=[];
  let cursor=0;
  async function worker() {
    while(cursor<selected.length) {
      const token=selected[cursor++], contract=token.contract.toLowerCase();
      try {
        const ownerRaw=await rpc("eth_call",[{to:contract,data:"0x8da5cb5b"},"latest"]);
        if(typeof ownerRaw!=="string"||!/^0x[0-9a-f]{64}$/i.test(ownerRaw)) {
          results.push({contract,name:token.name||null,symbol:token.symbol||null,owner:null,status:"owner-unavailable",events:[]});
          continue;
        }
        const owner="0x"+ownerRaw.slice(-40).toLowerCase();
        if(owner===ZERO) {
          results.push({contract,name:token.name||null,symbol:token.symbol||null,owner,status:"renounced-or-zero-owner",events:[]});
          continue;
        }
        const walletFlowWindowBlocks=Math.max(100,Math.min(Number(opts.walletFlowWindowBlocks)||1200,2000));
        const walletFlowFromBlock=Math.max(0,head-walletFlowWindowBlocks+1);
        const [ownerLogs,exchangeLogs,symbolRaw,decimalsRaw,walletFlowLogsResult]=await Promise.all([
          rpc("eth_getLogs",[{address:contract,fromBlock:"0x"+fromBlock.toString(16),toBlock:"0x"+head.toString(16),topics:[TRANSFER_TOPIC,padTopic(owner)]}]),
          rpc("eth_getLogs",[{address:contract,fromBlock:"0x"+fromBlock.toString(16),toBlock:"0x"+head.toString(16),topics:[TRANSFER_TOPIC,null,EXCHANGE_WALLETS.map(w=>padTopic(w.address))]}]).catch(()=>[]),
          rpc("eth_call",[{to:contract,data:"0x95d89b41"},"latest"]).catch(()=>null),
          rpc("eth_call",[{to:contract,data:"0x313ce567"},"latest"]).catch(()=>null),
          rpc("eth_getLogs",[{address:contract,fromBlock:"0x"+walletFlowFromBlock.toString(16),toBlock:"0x"+head.toString(16),topics:[TRANSFER_TOPIC]}]).then(logs=>({logs,error:null})).catch(error=>({logs:[],error:error.message}))
        ]);
        const logMap=new Map();
        for(const log of [...(Array.isArray(ownerLogs)?ownerLogs:[]),...(Array.isArray(exchangeLogs)?exchangeLogs:[])]) {
          const key=String(log.transactionHash||"")+":"+String(log.logIndex||"");
          logMap.set(key,log);
        }
        const logs=Array.from(logMap.values());
        if(!Array.isArray(ownerLogs)||!Array.isArray(exchangeLogs)) throw new Error("Invalid Transfer log response");
        const symbol=decodeString(symbolRaw);
        const decimals=typeof decimalsRaw==="string"&&/^0x[0-9a-f]+$/i.test(decimalsRaw)?Number.parseInt(decimalsRaw,16):null;
        const validDecimals=Number.isInteger(decimals)&&decimals>=0&&decimals<=36?decimals:null;
        const walletFlow=walletFlowLogsResult.error
          ? {status:"unavailable",error:walletFlowLogsResult.error,fromBlock:walletFlowFromBlock,toBlock:head,windowBlocks:walletFlowWindowBlocks,transferEvents:0,topNetInflows:[],topNetOutflows:[]}
          : (() => {
            const flows=new Map();
            const excluded=new Set([ZERO,"0x000000000000000000000000000000000000dead",contract,...EXCHANGE_MAP.keys()]);
            for(const log of walletFlowLogsResult.logs) {
              if(!log||!Array.isArray(log.topics)||log.topics.length<3||!/^0x[0-9a-f]{64}$/i.test(String(log.data||""))) continue;
              const from="0x"+String(log.topics[1]).slice(-40).toLowerCase();
              const to="0x"+String(log.topics[2]).slice(-40).toLowerCase();
              if(!/^0x[a-f0-9]{40}$/.test(from)||!/^0x[a-f0-9]{40}$/.test(to)) continue;
              let raw; try { raw=BigInt(log.data); } catch(e) { continue; }
              if(raw<=0n) continue;
              if(!excluded.has(from)) {
                const item=flows.get(from)||{address:from,netRaw:0n,inRaw:0n,outRaw:0n,inEvents:0,outEvents:0};
                item.netRaw-=raw; item.outRaw+=raw; item.outEvents++; flows.set(from,item);
              }
              if(!excluded.has(to)) {
                const item=flows.get(to)||{address:to,netRaw:0n,inRaw:0n,outRaw:0n,inEvents:0,outEvents:0};
                item.netRaw+=raw; item.inRaw+=raw; item.inEvents++; flows.set(to,item);
              }
            }
            const format=item=>({address:item.address,netRaw:item.netRaw.toString(),netAmount:validDecimals===null?null:units(item.netRaw<0n?-item.netRaw:item.netRaw,validDecimals),incomingRaw:item.inRaw.toString(),incomingAmount:validDecimals===null?null:units(item.inRaw,validDecimals),outgoingRaw:item.outRaw.toString(),outgoingAmount:validDecimals===null?null:units(item.outRaw,validDecimals),incomingEvents:item.inEvents,outgoingEvents:item.outEvents});
            const sorted=Array.from(flows.values());
            return {status:"available",fromBlock:walletFlowFromBlock,toBlock:head,windowBlocks:walletFlowWindowBlocks,transferEvents:walletFlowLogsResult.logs.length,
              topNetInflows:sorted.filter(x=>x.netRaw>0n).sort((a,b)=>a.netRaw>b.netRaw?-1:a.netRaw<b.netRaw?1:0).slice(0,5).map(format),
              topNetOutflows:sorted.filter(x=>x.netRaw<0n).sort((a,b)=>a.netRaw<b.netRaw?-1:a.netRaw>b.netRaw?1:0).slice(0,5).map(format)};
          })();
        const events=[];
        for(const log of logs) {
          if(!log||!Array.isArray(log.topics)||log.topics.length<3||!/^0x[0-9a-f]{64}$/i.test(String(log.data||""))) continue;
          const from="0x"+log.topics[1].slice(-40).toLowerCase();
          const to="0x"+log.topics[2].slice(-40).toLowerCase();
          if((from!==owner && !EXCHANGE_MAP.has(to))||to===ZERO) continue;
          let raw; try { raw=BigInt(log.data); } catch(e) { continue; }
          if(raw<=0n) continue;
          const exchange=EXCHANGE_MAP.get(to)||null;
          events.push({
            contract,from,to,rawAmount:raw.toString(),
            amount:validDecimals===null?null:units(raw,validDecimals),
            exchange:exchange?exchange.exchange:null,
            exchangeLabel:exchange?exchange.label:null,
            destinationType:exchange?"known-exchange-wallet":"owner-outgoing-unlabelled",
            signalType:exchange?(from===owner?"OWNER_TO_EXCHANGE":"TOKEN_TO_EXCHANGE"):"OWNER_OUTGOING",
            blockNumber:Number.parseInt(log.blockNumber||"0x0",16)||0,
            txHash:typeof log.transactionHash==="string"?log.transactionHash:null
          });
        }
        events.sort((a,b)=>b.blockNumber-a.blockNumber);
        results.push({
          contract,name:token.name||null,symbol:symbol||token.symbol||null,owner,
          status:"scanned",transferCount:events.length,
          knownExchangeTransfers:events.filter(e=>e.exchange).length,
          walletFlow,
          events:events.slice(0,20)
        });
      } catch(error) {
        results.push({contract,name:token.name||null,symbol:token.symbol||null,owner:null,status:"scan-error",error:error.message,events:[]});
      }
    }
  }
  await Promise.all(Array.from({length:Math.min(2,selected.length)},worker));
  const events=results.flatMap(item=>item.events||[]).sort((a,b)=>b.blockNumber-a.blockNumber);
  return {
    ok:true,network:"BSC",source:"BEP-20 Transfer logs: owner outgoing transfers plus transfers into known public exchange-labelled wallets",
    updatedAt:new Date().toISOString(),fromBlock,toBlock:head,scanWindowBlocks:windowBlocks,
    tokensAvailable:(tokens||[]).length,tokensScanned:selected.length,
    exchangeWallets:EXCHANGE_WALLETS,results,events
  };
}

module.exports={scanOwnerExchangeFlows,EXCHANGE_WALLETS,TRANSFER_TOPIC,decodeString,units};
