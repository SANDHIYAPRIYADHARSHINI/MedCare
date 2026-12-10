import {initialRows,sites,routes,snapshot} from './network.mjs';
import {plan,applyProposal} from './model.mjs';
const $=id=>document.getElementById(id);
const key='medcare.supply.2026-12-10.v1';
const date=day=>new Date(Date.parse(snapshot+'T00:00:00Z')+day*86400000).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
const total=values=>values.reduce((sum,n)=>sum+n,0);
const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
const signature=d=>JSON.stringify([d.type,d.sku,d.from,d.to,d.lot,d.qty,d.eta]);
const label=d=>d.type==='Transfer'?d.from+' → '+d.to:'Supplier → '+d.to;
let rows=initialRows(), log=[], selected=null;
// Replay only proposals that the planner could generate from the original snapshot.
try {
  const saved=JSON.parse(localStorage.getItem(key)||'[]');
  if(Array.isArray(saved)) for(const id of saved.slice(0,100)){
    const decision=plan(rows,routes).decisions.find(d=>signature(d)===id);
    if(!decision)break;
    rows=applyProposal(rows,decision);log.push(decision);
  }
} catch { /* An unavailable store still permits in-session planning. */ }
function persist(){
  try {localStorage.setItem(key,JSON.stringify(log.map(signature)));}catch{$('notice').textContent+=' Changes are available for this session only.';}
}
function review(d,records){
  selected=d;
  const dest=records.find(r=>r.site===d.to&&r.sku===d.sku);
  const body=$('reviewBody');body.replaceChildren();
  body.append(node('h3',d.sku),node('p',label(d)),node('p',d.qty+' units · expected '+date(d.eta)+'.'));
  if(dest.projection.firstShortage)body.append(node('p','Without a new action, '+dest.site+' first falls short on '+date(dest.projection.firstShortage)+'.'));
  const preview=plan(applyProposal(rows,d),routes).records.find(r=>r.site===d.to&&r.sku===d.sku);
  body.append(node('p','Projected unmet demand over 30 days: '+dest.projection.missed+' units before approval, '+preview.projection.missed+' after.'));
  body.append(node('p',d.type==='Transfer'
    ? 'Lot '+d.lot+' expires '+date(d.expiry)+'. This shipment fits the route capacity, arrives before expiry and preserves donor coverage through its supplier lead time plus seven days.'
    : 'After feasible transfers and confirmed receipts, these units are needed within the supplier lead time plus seven days of safety coverage.'));
  if(dest.projection.firstShortage<d.eta && dest.projection.firstShortage!==null)body.append(node('p','This delivery arrives after the first projected shortage. Contact the facility to expedite an earlier supply.','warn'));
  $('review').showModal();
}
function render(){
  const {records,decisions}=plan(rows,routes);
  const site=$('site').value;
  const visible=records.filter(r=>!site||r.site===site);
  const actions=decisions.filter(d=>!site||d.to===site||d.from===site);
  const stats=$('stats');stats.replaceChildren();
  for(const [n,title] of [[visible.filter(r=>r.projection.firstShortage).length,'Facility–medicine shortages'],[total(visible.map(r=>total(Object.values(r.projection.waste)))),'Units at expiry risk'],[actions.length,'Open proposals']]){
    const box=node('div');box.append(node('strong',String(n)),node('span',title));stats.append(box);
  }
  const area=$('actions');area.replaceChildren();
  if(!actions.length)area.append(node('p','No additional transfer or purchase is projected to help in the replenishment window.','empty'));
  const more=node('details');more.append(node('summary','Show '+Math.max(0,actions.length-3)+' more proposals'));
  for(const [index,d] of actions.entries()){
    const card=node('article',undefined,'card'),info=node('div');
    info.append(node('small',d.type+' · arrival '+date(d.eta),'tag'),node('p',d.sku+' · '+d.qty+' units'),node('small',label(d)));
    const button=node('button','Review '+d.type.toLowerCase());button.setAttribute('aria-label',button.textContent+' of '+d.sku+' to '+d.to);
    button.onclick=()=>review(d,records);card.append(info,button);(index<3?area:more).append(card);
  }
  if(actions.length>3)area.append(more);
  const list=$('records');list.replaceChildren();
  visible.sort((a,b)=>(a.projection.firstShortage??Infinity)-(b.projection.firstShortage??Infinity));
  for(const r of visible){
    const item=node('details'),head=node('summary'),short=r.projection.firstShortage;
    head.append(node('b',r.sku),document.createTextNode(r.site+' · '+(short?'Short by '+date(short):'Covered for 30 days')));
    const current=total(r.lots.map(l=>l.qty));
    item.append(head,node('p',current+' units on hand. Forecast '+total(r.fit.demand.slice(0,7))+' units needed over the next week. Supplier lead time '+r.lead+' days.'));
    item.append(node('p','Demand model: '+r.fit.method+'. Prior seven-day walk-forward mean absolute error: '+r.fit.mae.toFixed(1)+' units/day.'));
    const chart=node('div',undefined,'trend');chart.setAttribute('aria-hidden','true');
    const peak=Math.max(1,...r.history);
    for(const n of r.history){const bar=node('i');bar.style.height=(100*n/peak)+'%';chart.append(bar);}
    item.append(chart,node('p','Daily units dispensed, oldest first: '+r.history.join(', ')+'.'));
    for(const lot of r.lots.filter(l=>l.qty)){
      const waste=r.projection.waste[lot.id]||0;
      item.append(node('p','Lot '+lot.id+' · '+lot.qty+' units · expires '+date(lot.expiry)+(waste?' · '+waste+' units predicted unused. Prioritize this lot for transfer or first-expiry-first-out dispensing.':'.'),waste?'warn':''));
    }
    for(const inbound of r.inbound)item.append(node('p','Incoming: '+inbound.qty+' units on '+date(inbound.eta)+'.'));
    list.append(item);
  }
  $('log').replaceChildren(...(log.length?log.map(d=>node('p',d.type+' approved in simulation · '+d.qty+' units of '+d.sku+' · '+label(d)+' · arrival '+date(d.eta),'empty')):[node('p','No proposals approved in this simulation.')]));
  $('reset').hidden=!log.length;
}
$('site').append(new Option('All facilities',''),...sites.map(s=>new Option(s,s)));
$('site').onchange=render;
$('cancel').onclick=()=>$('review').close();
$('confirm').onclick=()=>{
  if(!selected)return;
  rows=applyProposal(rows,selected);log.push(selected);selected=null;
  $('review').close();render();$('notice').textContent='Approved in simulation. Inventory projections have been recalculated.';persist();
  $('log').setAttribute('tabindex','-1');$('log').focus({preventScroll:true});
};
$('reset').onclick=()=>{rows=initialRows();log=[];render();$('notice').textContent='Original inventory restored.';persist();$('site').focus();};
render();
