// Optional macOS lab control. Wait only between test cases, before their Chrome
// page is created. A busy host during the replay remains part of the measurement.
const {execFileSync}=require("node:child_process");
const {appendFileSync}=require("node:fs");
const {join}=require("node:path");
const {setTimeout:delay}=require("node:timers/promises");

module.exports=async function waitForBenchHost(output,scenario){
  if(process.env.RSI_MAC_IDLE_GATE!=="1")return;
  if(process.platform!=="darwin")throw Error("The optional AGX host sampler requires macOS");
  const start=Date.now();
  let quiet=0;
  while(Date.now()-start<300000){
    const stats=execFileSync("ioreg",["-r","-d","1","-c","AGXAccelerator","-w","0"],{encoding:"utf8"});
    const gpu=Number(stats.match(/"Device Utilization %"\s*=\s*(\d+)/)?.[1]);
    const memory=Number(stats.match(/"In use system memory"\s*=\s*(\d+)/)?.[1]);
    if(!Number.isFinite(gpu)||!Number.isFinite(memory))throw Error("Missing AGX device counters");
    const ready=gpu<80 && memory<2.5*1024**3;
    appendFileSync(join(output,"host-windows.jsonl"),JSON.stringify({scenario,time:new Date().toISOString(),gpu,memory,ready})+"\n");
    quiet=ready?quiet+1:0;
    if(quiet===4)return;
    await delay(1000);
  }
  throw Error("Shared GPU did not reach the documented starting conditions for "+scenario);
};
