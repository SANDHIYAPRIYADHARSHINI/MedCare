import test from 'node:test';
import assert from 'node:assert/strict';
import {forecast, project, plan, applyProposal} from '../public/inventory/model.mjs';
import {initialRows,routes} from '../public/inventory/network.mjs';
const lot=(id,qty,expiry)=>({id,qty,expiry});
test('constant demand forecasts exactly and rising demand selects a learned trend',()=>{
  assert.deepEqual(forecast(Array(28).fill(4)).demand,Array(30).fill(4));
  const trend=forecast(Array.from({length:28},(_,i)=>i+1));
  assert.equal(trend.method,'14-day linear trend');assert.equal(trend.mae,0);assert.equal(trend.demand[0],29);
  assert.throws(()=>forecast([1,-2]));
});
test('a stockout is a dated unmet request; later deliveries cannot backfill it',()=>{
  const p=project([lot('A',3,10)],[{...lot('B',10,20),eta:3}],[2,2,2,2]);
  assert.equal(p.firstShortage,2);assert.equal(p.missed,1);
});
test('first-expiry-first-out excludes stock on its expiry day',()=>{
  const p=project([lot('late',4,30),lot('early',8,2)],[],[3,2,2]);
  assert.deepEqual(p.waste,{early:5});assert.equal(p.missed,0);
});
test('no demand produces no shortage or procurement',()=>{
  const rows=initialRows().map(r=>({...r,history:Array(28).fill(0)}));
  assert.equal(plan(rows,routes).decisions.length,0);
});
test('lane capacity is shared across medicines, and unusable routes cannot generate transfers',()=>{
  const rows=initialRows(), p=plan(rows,routes);
  for(const route of routes){
    const units=p.decisions.filter(d=>d.from===route.from&&d.to===route.to).reduce((n,d)=>n+d.qty,0);
    assert.ok(units<=route.capacity);
  }
  assert.ok(plan(rows,[]).decisions.every(d=>d.type==='Purchase'));
  assert.ok(plan(rows,routes.map(r=>({...r,days:150}))).decisions.every(d=>d.type==='Purchase'));
});
test('approvals conserve units in transit and reduce shortage without exhausting the donor',()=>{
  const rows=initialRows(), {records,decisions}=plan(rows,routes);
  const d=decisions.find(d=>d.type==='Transfer');
  const updated=applyProposal(rows,d);
  const units=rs=>rs.flatMap(r=>[...r.lots,...r.inbound]).reduce((n,l)=>n+l.qty,0);
  assert.equal(units(rows),units(updated));
  const donor=updated.find(r=>r.site===d.from&&r.sku===d.sku);
  assert.equal(project(donor.lots,donor.inbound,forecast(donor.history).demand,donor.lead+7).missed,0);
  const shortage=rs=>rs.find(r=>r.site===d.to&&r.sku===d.sku).projection.missed;
  assert.ok(shortage(plan(updated,routes).records)<shortage(records));
  assert.throws(()=>applyProposal(rows,{...d,qty:999999}));
});
test('only procure stock that can still help after delivery; do not count orders as on hand',()=>{
  const row={site:'Clinic',sku:'ORS',history:Array(28).fill(2),lead:4,lots:[],inbound:[]};
  const [order]=plan([row],[]).decisions;
  assert.equal(order.qty,16); assert.equal(order.eta,4);
  const updated=applyProposal([row],order);
  assert.deepEqual(updated[0].lots,[]);assert.equal(plan(updated,[]).decisions.length,0);
});
