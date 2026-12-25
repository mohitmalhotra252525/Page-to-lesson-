import {randomBytes,scrypt,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
const derive=promisify(scrypt);
const settings={N:32768,r:8,p:1,maxmem:64*1024*1024};
export const token=()=>randomBytes(32).toString('hex');
export const makeRecovery=()=>randomBytes(16).toString('hex');
export const digest=value=>createHash('sha256').update(value).digest('hex');
export const equal=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
export async function hashPassword(password){const salt=randomBytes(16).toString('hex');return `scrypt-v1:${salt}:${(await derive(password,salt,32,settings)).toString('hex')}`;}
export async function verifyPassword(password,stored){
 const [,salt,value]=(stored??'scrypt-v1:413ea89c5c11d83d0b7b294ed2be8fb1:124daedf6c0134727ff18b2604cf6e735a658b6d782068071975f3309ba26c003').split(':');
 const computed=(await derive(password,salt,32,settings)).toString('hex');
 return !!stored&&equal(computed,value);
}
export function parsedCookie(req,key){
 for(const field of (req.headers.cookie??'').split(';')){
  const [name,value]=field.trim().split('=');if(name===key&&/^[a-f0-9]{64}$/.test(value??''))return value;
 }return null;
}
export function limiter(clock){
 const buckets=new Map();
 return (key,max,window)=>{
  const t=clock();if(buckets.size>2000)for(const [k,b] of buckets)if(b.until<=t)buckets.delete(k);
  if(!buckets.has(key)&&buckets.size>=4000)return false;
  let b=buckets.get(key);if(!b||b.until<=t){b={until:t+window,count:0};buckets.set(key,b);}
  return ++b.count<=max;
 };
}
