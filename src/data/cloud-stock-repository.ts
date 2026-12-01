// Current backend implementation. The only stock module allowed to talk to the cloud client.
import { supabase } from '@/integrations/supabase/client';
import type { Item, Sale, StockRepository } from './stock-repository';
const BUCKET='jewellery-photos';
function check<T>(r:{data:T;error:{message:string}|null}):T{if(r.error)throw new Error(r.error.message);return r.data;}
async function all<T>(page:(from:number,to:number)=>PromiseLike<{data:T[]|null;error:{message:string}|null}>):Promise<T[]>{const out:T[]=[];for(let s=0;;s+=1000){const d=check(await page(s,s+999))??[];out.push(...d);if(d.length<1000)return out;}}
export const stockRepository:StockRepository={
  async currentUser(){const {data}=await supabase.auth.getUser();return data.user?{id:data.user.id,email:data.user.email}:null;},
  onUserChange(cb){const {data}=supabase.auth.onAuthStateChange(e=>{if(e==='SIGNED_IN'||e==='SIGNED_OUT')cb();});return()=>data.subscription.unsubscribe();},
  listItems:()=>all<Item>((a,b)=>supabase.from('items').select('*').eq('deleted',false).order('created_at',{ascending:false}).range(a,b)),
  listSales:()=>all<Sale>((a,b)=>supabase.from('sales').select('*').order('date',{ascending:false}).order('created_at',{ascending:false}).range(a,b)),
  async createItem(i){check(await supabase.from('items').insert(i));},
  async updateItem(id,i){check(await supabase.from('items').update(i).eq('id',id));},
  async deleteItem(id){check(await supabase.from('items').update({deleted:true}).eq('id',id));},
  async recordSale(s){check(await supabase.from('sales').insert(s));},
  async updateSale(id,s){check(await supabase.from('sales').update(s).eq('id',id));},
  async deleteSale(id){check(await supabase.from('sales').delete().eq('id',id));},
  async uploadPhoto(userId,file){const ext=file.type==='image/jpeg'?'jpg':file.type==='image/png'?'png':'webp';const path=`${userId}/${crypto.randomUUID()}.${ext}`;const r=await supabase.storage.from(BUCKET).upload(path,file);if(r.error)throw new Error(r.error.message);return path;},
  async photoUrl(path){const {data}=await supabase.storage.from(BUCKET).createSignedUrl(path,3600);return data?.signedUrl??'';},
};
