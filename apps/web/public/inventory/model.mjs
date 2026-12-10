// All quantities are dispensing units of the same medicine, strength and form.
// Day 0 is the snapshot. An expiry day is the first day a lot is unusable.
export const horizon = 30;
const mean = values => values.reduce((a, b) => a + b, 0) / values.length;

function estimate(history, method, day) {
  const recent = history.slice(-14);
  if (method === '7-day mean') return mean(recent.slice(-7));
  const center = (recent.length - 1) / 2;
  const avg = mean(recent);
  let covariance = 0, variance = 0;
  recent.forEach((value, i) => {
    covariance += (i - center) * (value - avg);
    variance += (i - center) ** 2;
  });
  // Extrapolate one week, then hold steady to limit long-horizon drift.
  return Math.max(0, avg + covariance / (variance || 1) * (center + Math.min(day, 7)));
}

export function forecast(history) {
  if (!Array.isArray(history) || history.length < 21 ||
      history.some(n => !Number.isFinite(n) || n < 0)) throw Error('Expected at least 21 daily consumption observations.');
  const fits = ['7-day mean', '14-day linear trend'].map(method => {
    let error = 0;
    for (let i = history.length - 7; i < history.length; i++) {
      error += Math.abs(estimate(history.slice(0, i), method, 1) - history[i]);
    }
    return {method, mae: error / 7};
  });
  const best = fits.sort((a,b) => a.mae - b.mae)[0];
  let cumulative = 0;
  const demand = Array.from({length:horizon}, (_, i) => {
    const before = Math.round(cumulative);
    cumulative += estimate(history, best.method, i + 1);
    return Math.round(cumulative) - before;
  });
  return {...best, demand};
}

export function project(lots, inbound, demand, days = demand.length) {
  const shelf = lots.map(lot => ({...lot}));
  let missed = 0, firstShortage = null;
  const waste = {};
  for (let day = 1; day <= days; day++) {
    for (const shipment of inbound) if (shipment.eta === day) shelf.push({...shipment});
    shelf.sort((a,b) => a.expiry - b.expiry);
    let need = demand[day-1];
    for (const lot of shelf) {
      if (lot.expiry <= day) {
        if (lot.qty) waste[lot.id] = (waste[lot.id] || 0) + lot.qty;
        lot.qty = 0;
      } else {
        const used = Math.min(lot.qty, need);
        lot.qty -= used;
        need -= used;
      }
    }
    if (need && firstShortage === null) firstShortage = day;
    missed += need;
  }
  return {missed, firstShortage, waste};
}

function derived(rows) {
  return rows.map(row => {
    const fit = forecast(row.history);
    return {...row, fit, projection:project(row.lots,row.inbound,fit.demand)};
  });
}

export function plan(rows, routes) {
  const records = derived(rows);
  const decisions = [];
  const capacity = new Map(routes.map(r=>[r, Math.max(0,r.capacity -
    rows.filter(row=>row.site===r.to).flatMap(row=>row.inbound)
      .filter(ship=>ship.from===r.from).reduce((sum,ship)=>sum+ship.qty,0))]));
  // Reserve each proposed lot once across the network, earliest shortage first.
  const working = records.map(r => ({...r,lots:r.lots.map(l => ({...l})),inbound:[...r.inbound]}));
  working.sort((a,b) => (a.projection.firstShortage ?? Infinity) - (b.projection.firstShortage ?? Infinity));
  for (const dest of working) {
    const window = Math.min(horizon, dest.lead + 7);
    const simulate = (row, days, lots=row.lots, inbound=row.inbound) => project(lots,inbound,row.fit.demand,days);
    let gap = simulate(dest,window).missed;
    const options = [];
    for (const src of working) {
      if (src.site === dest.site || src.sku !== dest.sku) continue;
      const route = routes.find(r => r.from === src.site && r.to === dest.site);
      if (!route || route.days > dest.lead) continue;
      for (const lot of src.lots) if (lot.qty && lot.expiry > route.days) options.push({src,lot,route});
    }
    options.sort((a,b) => a.lot.expiry-b.lot.expiry || a.route.days-b.route.days);
    for (const {src,lot,route} of options) {
      if (!gap) break;
      // Preserve donor demand through replenishment plus seven days of safety stock.
      const donorWindow = Math.min(horizon,src.lead+7);
      if (simulate(src, donorWindow).missed) continue;
      let low=0, high=Math.min(lot.qty,gap,capacity.get(route));
      const afterRemoval = qty => src.lots.map(l => l === lot ? {...l,qty:l.qty-qty} : l);
      while (low < high) {
        const mid = Math.ceil((low + high)/2);
        if (simulate(src,donorWindow,afterRemoval(mid)).missed) high=mid-1;
        else low=mid;
      }
      const shipment = {id:lot.id,qty:low,expiry:lot.expiry,eta:route.days};
      const benefit = gap - simulate(dest,window,dest.lots,[...dest.inbound,shipment]).missed;
      if (benefit <= 0) continue;
      shipment.qty = benefit;
      lot.qty -= benefit;
      capacity.set(route,capacity.get(route)-benefit);
      dest.inbound.push(shipment);
      decisions.push({type:'Transfer',sku:dest.sku,from:src.site,to:dest.site,lot:lot.id,qty:benefit,eta:route.days,expiry:lot.expiry});
      gap = simulate(dest,window).missed;
    }
    if (gap) {
      const due = {id:'purchase',qty:gap,expiry:999,eta:dest.lead};
      const useful = gap - simulate(dest,window,dest.lots,[...dest.inbound,due]).missed;
      if (useful > 0) decisions.push({type:'Purchase',sku:dest.sku,to:dest.site,qty:useful,eta:dest.lead,expiry:999});
    }
  }
  return {records,decisions};
}

export function applyProposal(rows, decision) {
  const copy = structuredClone(rows);
  const dest = copy.find(r => r.site===decision.to && r.sku===decision.sku);
  if (!dest || !Number.isInteger(decision.qty) || decision.qty<=0) throw Error('Invalid proposal');
  if (decision.type==='Transfer') {
    const lot=copy.find(r=>r.site===decision.from && r.sku===decision.sku)?.lots.find(l=>l.id===decision.lot);
    if (!lot || lot.qty<decision.qty || lot.expiry<=decision.eta) throw Error('Lot unavailable');
    lot.qty-=decision.qty;
  }
  dest.inbound.push({id:decision.lot || 'purchase',from:decision.from,qty:decision.qty,eta:decision.eta,expiry:decision.expiry});
  return copy;
}
