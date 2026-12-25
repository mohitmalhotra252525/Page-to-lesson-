import {createHmac,randomBytes} from 'node:crypto';
import {equal} from './auth.js';
const defaults={free:{daily:2,children:3},plus:{daily:8,children:6},premium:{daily:20,children:10}};
export function planConfig(env){
 let options={};if(env.PAGEPAL_PLAN_LIMITS_JSON){options=JSON.parse(env.PAGEPAL_PLAN_LIMITS_JSON);if(!options||typeof options!=='object')throw new Error('Invalid plan limits configuration');}
 return Object.fromEntries(Object.entries(defaults).map(([id,base])=>{const config={...base,...options[id]};
  if(!Number.isInteger(config.daily)||config.daily<1||config.daily>30||!Number.isInteger(config.children)||config.children<1||config.children>20)throw new Error('Invalid plan limits configuration');
  return [id,{id,daily:config.daily,children:config.children}];}));
}
export function entitlement(row,now,plans){
 const paid=row.plan!=='free'&&row.plan_until>now;
 const id=paid?row.plan:'free';
 return {id,status:paid?(row.cancel_at_end?'ending':'active'):row.plan==='free'?'free':'expired',endsAt:paid?row.plan_until:null,daily:plans[id].daily,children:plans[id].children};
}
// Provider adapter interface: create(order), verify({ payload, signature }). The sandbox alone can simulate events.
export function sandboxProvider(secret=randomBytes(32)){
 const mac=payload=>createHmac('sha256',secret).update(JSON.stringify(payload)).digest('hex');
 return {mode:'sandbox',create:order=>({reference:order.id}),simulate(order,outcome){
   const payload={eventId:`sim_${order.id}`,orderId:order.id,account:order.parent_id,plan:order.plan,outcome};return {payload,signature:mac(payload)};
  },verify(receipt){
   if(!receipt?.payload||typeof receipt.signature!=='string'||!equal(mac(receipt.payload),receipt.signature))return null;
   return receipt.payload;
  }};
}
