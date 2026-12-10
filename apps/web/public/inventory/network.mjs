// Reproducible simulated facility records. History runs oldest to newest.
export const snapshot = '2026-12-10';
export const sites = ['Salem PHC','Erode District Hospital','Namakkal CHC'];
export const medicines = ['Amoxicillin 500 mg capsules','Metformin 500 mg tablets','ORS sachets','Iron–folic acid tablets'];
const lanes = [[0,1,2,100],[1,0,2,100],[0,2,1,70],[2,0,1,70],[1,2,3,80],[2,1,3,80]];
export const routes=lanes.map(([a,b,days,capacity])=>({from:sites[a],to:sites[b],days,capacity}));
// Facility, item, base daily use, recent daily trend, supplier lead time,
// expiring lot size, days to expiry, long-dated lot size, confirmed inbound.
const inputs=[
  [0,0,6,.20,8,0,15,30,[]],[1,0,4,0,6,94,10,90,[]],[2,0,3,0,7,8,9,65,[]],
  [0,1,5,0,7,70,8,150,[]],[1,1,8,.12,9,0,20,29,[[18,4]]],[2,1,4,0,5,10,18,90,[]],
  [0,2,6,.40,8,10,10,24,[]],[1,2,6,.24,7,8,12,33,[]],[2,2,4,0,6,80,9,105,[]],
  [0,3,4,0,5,10,18,108,[]],[1,3,6,0,8,14,20,95,[[40,6]]],[2,3,5,.16,9,0,10,46,[]]
];
export function initialRows() {
  return inputs.map(([s,m,rate,trend,lead,short,expiry,long,shipments])=>{
    const id='S'+(s+1)+'M'+(m+1);
    const history=Array.from({length:28},(_,i)=>Math.max(0,Math.round(rate+trend*Math.max(0,i-10)+[0,1,0,-1,1,0,-1][(i+s+m)%7])));
    return {site:sites[s],sku:medicines[m],history,lead,
      lots:[{id:id+'A',qty:short,expiry},{id:id+'B',qty:long,expiry:120}],
      inbound:shipments.map(([qty,eta])=>({id:id+'IN',qty,eta,expiry:150}))};
  });
}
