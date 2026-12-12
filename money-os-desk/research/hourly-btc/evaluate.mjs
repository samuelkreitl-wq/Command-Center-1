// Read-only hourly BTC archive evaluator. See README.md in this directory.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const [root, auditStart, auditEnd, testStart, testEnd, snapshot] = process.argv.slice(2);
const H = 3600000;
const ms = Date.parse;
const [a, b, t, u, asOf] = [auditStart, auditEnd, testStart, testEnd, snapshot].map(ms);
if (![a,b,t,u,asOf].every(Number.isFinite) || [a,b,t,u].some(x => x % H) ||
    !(a < b && b <= t && t < u)) throw Error('Supply root and five offset-bearing timestamps as documented.');
function read(table) {
  return readFileSync(join(root, table, 'BTC.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean).map(JSON.parse);
}
function index(rows, key) {
  const map = new Map();
  for (const row of rows) {
    const h = ms(row[key]);
    if (!Number.isFinite(h) || map.has(h) || row.asset !== 'BTC') throw Error('Invalid or duplicate BTC archive hour: ' + row[key]);
    map.set(h, row);
  }
  return map;
}
const forecasts = index(read('forecasts'), 'forecast_hour_et');
const actuals = index(read('actuals'), 'hour_et');
const scores = index(read('scores'), 'forecast_hour_et');
const positive = x => Number.isFinite(x) && x > 0;
const mean = xs => xs.length ? xs.reduce((x,y) => x+y,0)/xs.length : null;
const direction = (r,band) => r > band ? 'UP' : r < -band ? 'DOWN' : 'SIDEWAYS';
function row(h, audit) {
  const f = forecasts.get(h), c = actuals.get(h), s = scores.get(h);
  const base = {hour:new Date(h).toISOString(), cohort:audit?'audit':'holdout'};
  if (h > asOf) return {...base,status:'pending'};
  if (!f) return {...base,status:'missing_forecast'};
  const made = ms(f.created_at_et), quote = ms(f.spot_last_trade_et);
  Object.assign(base,{id:f.forecast_id,model:f.model_version,issued:f.created_at_et,quote_time:f.spot_last_trade_et,start:f.start_price,prediction:f.predicted_price,call:f.direction});
  if (!(made >= h && made < h+H && quote <= made && ms(f.target_time_et) === h+H &&
        ms(f.last_completed_candle?.hour_et)+H <= made && positive(f.start_price) && positive(f.predicted_price) &&
        Number.isFinite(f.sideways_band_pct) && f.sideways_band_pct >= 0)) return {...base,status:'invalid_timing_or_input'};
  base.late = made-h > 60000;
  if (!audit && (base.late || made-quote > 60000)) return {...base,status:base.late?'late':'stale_quote'};
  if (h+H > asOf) return {...base,status:'pending'};
  if (!c || ms(c.fetched_at_et)>asOf) return {...base,status:'missing_final_close'};
  if (!positive(c.close) || !(ms(c.fetched_at_et)>=h+H) || c.pair !== 'XBTUSD' || f.pair !== c.pair) return {...base,status:'invalid_close'};
  if (audit && (!s || s.forecast_id!==f.forecast_id || s.actual_close!==c.close || !(ms(s.scored_at_et)<=asOf))) return {...base,status:'missing_or_unmatched_score'};
  const move=100*(c.close/f.start_price-1);
  return {...base,status:'scored',close:c.close,close_observed:c.fetched_at_et,band:f.sideways_band_pct,move,
    realized:direction(move,f.sideways_band_pct),price_error:100*Math.abs(f.predicted_price-c.close)/c.close,
    baseline_error:100*Math.abs(f.start_price-c.close)/c.close,event:Math.abs(move)>=1};
}
const rows=[];
for(const [start,end,audit] of [[a,b,true],[t,u,false]]) for(let h=start;h<end;h+=H) rows.push(row(h,audit));
// Historical features use only candles whose archived receipt preceded issuance.
function feature(h) {
  const f=forecasts.get(h);
  if(!f) return null;
  const closes=[];
  for(let i=7;i>=1;i--) {
    const c=actuals.get(h-i*H);
    if(!c || !positive(c.close) || c.pair!=='XBTUSD' || !(ms(c.fetched_at_et)>=h-(i-1)*H && ms(c.fetched_at_et)<=ms(f.created_at_et))) return null;
    closes.push(c.close);
  }
  return Math.sqrt(mean(closes.slice(1).map((v,i)=>Math.log(v/closes[i])**2)));
}
for(const r of rows.filter(v=>v.cohort==='holdout' && v.status==='scored')) {
  const h=ms(r.hour), history=[];
  for(let i=168;i>=1;i--) {
    const k=h-i*H;
    if(k>=a && k<b) continue;
    const prior=row(k,false), vol=feature(k);
    if(prior.status==='scored' && ms(prior.close_observed)<=ms(r.issued) && vol!==null) history.push({...prior,vol});
  }
  r.history_n=history.length;
  if(history.length<48) continue;
  const counts=Object.fromEntries(['UP','DOWN','SIDEWAYS'].map(d=>[d,history.filter(x=>x.realized===d).length]));
  r.base_call=['SIDEWAYS','UP','DOWN'].sort((x,y)=>counts[y]-counts[x])[0];
  const vol=feature(h);
  if(vol===null) continue;
  const median=history.map(x=>x.vol).sort((x,y)=>x-y)[Math.floor(history.length/2)];
  r.regime=vol>median?'volatile':'quiet';
  const peers=history.filter(x=>(x.vol>median)===(vol>median));
  const prob=xs=>(1+xs.filter(x=>x.event).length)/(2+xs.length);
  r.probability=prob(peers); r.base_probability=prob(history); r.alert=r.probability>=0.5;
}
function summarize(rs) {
  const scored=rs.filter(x=>x.status==='scored'), calls=scored.filter(x=>['UP','DOWN'].includes(x.call));
  const p=scored.filter(x=>Number.isFinite(x.probability)), d=scored.filter(x=>x.base_call);
  return {scheduled:rs.length,scored:scored.length,price_error:mean(scored.map(x=>x.price_error)),baseline_error:mean(scored.map(x=>x.baseline_error)),
    explicit_calls:calls.length,correct_explicit:calls.filter(x=>x.call===x.realized).length,
    direction_pairs:d.length,accuracy:mean(d.map(x=>Number(x.call===x.realized))),base_accuracy:mean(d.map(x=>Number(x.base_call===x.realized))),
    event_pairs:p.length,misses:p.filter(x=>x.event&&!x.alert).length,false_alarms:p.filter(x=>!x.event&&x.alert).length,
    brier:mean(p.map(x=>(x.probability-Number(x.event))**2)),base_brier:mean(p.map(x=>(x.base_probability-Number(x.event))**2)),
    calibration:[0,.2,.4,.6,.8].map(lo=>{const bin=p.filter(x=>x.probability>=lo&&x.probability<lo+.2);return {lo,n:bin.length,predicted:mean(bin.map(x=>x.probability)),observed:mean(bin.map(x=>Number(x.event)))};})};
}
const holdout=rows.filter(x=>x.cohort==='holdout');
console.log(JSON.stringify({protocol:'btc-hourly-shadow-v1',auditStart,auditEnd,testStart,testEnd,snapshot,rows,
  audit:summarize(rows.filter(x=>x.cohort==='audit')),holdout:summarize(holdout),
  regimes:Object.fromEntries(['quiet','volatile'].map(k=>[k,summarize(holdout.filter(x=>x.regime===k))]))},null,2));
