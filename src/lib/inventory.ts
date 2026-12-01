import { z } from 'zod';
export const categories = ['Necklaces','Chain','Ring','Earrings Jumka','Earrings Hangi','Bangles','Earrings Studs','Bracelets','Other'] as const;
export const money = (n: number) => new Intl.NumberFormat('en-IN', { style:'currency', currency:'INR', maximumFractionDigits:2 }).format(n);
export const number = (n: number) => new Intl.NumberFormat('en-IN').format(n);
export const today = () => new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const itemSchema = z.object({name:z.string().trim().min(1,'Enter an item name').max(100), category:z.enum(categories), purchased:z.coerce.number().int().min(0).max(1000000), purchase_price:z.coerce.number().min(0).max(9999999999), selling_price:z.coerce.number().min(0).max(9999999999), notes:z.string().trim().max(1000)});
export const saleSchema = z.object({item_id:z.string().uuid('Choose an item'),quantity:z.coerce.number().int().positive('Quantity must be at least 1'),unit_price:z.coerce.number().min(0),payment:z.enum(['Cash','GPay']),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(d=>d<=today(),'Date cannot be in the future'),note:z.string().trim().max(1000)});
export function validateStock(purchased:number,sold:number,qty:number) { if (!Number.isInteger(qty)||qty<=0||qty>purchased-sold) throw new Error('Not enough stock available. Enter a valid quantity.'); }
export const photoTypes = ['image/jpeg','image/png','image/webp'];
export const maxPhotoBytes = 5*1024*1024;
export function photoError(type:string,size:number) { if (!photoTypes.includes(type)) return 'Choose a JPG, PNG or WebP photo.'; if (size>maxPhotoBytes) return 'Photo must be 5 MB or smaller.'; return ''; }
export const profit = (price:number,cost:number,qty:number) => Math.round((price-cost)*qty*100)/100;
export function downloadCsv(name:string,rows:unknown[][]) { const cell=(v:unknown)=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};const blob=new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8;'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name+'.csv';a.click();URL.revokeObjectURL(url); }
export type RegisterSale = { item_id:string; quantity:number; unit_price:number; cost_price:number; payment:string };
/** Per-item register totals derived only from recorded sales. */
export function registerRow(itemId:string,sales:RegisterSale[]){const own=sales.filter(s=>s.item_id===itemId);const units=own.reduce((a,s)=>a+s.quantity,0);const cash=Math.round(own.reduce((a,s)=>a+s.unit_price*s.quantity,0)*100)/100;const earned=Math.round(own.reduce((a,s)=>a+profit(s.unit_price,s.cost_price,s.quantity),0)*100)/100;const modes=(['GPay','Cash'] as const).filter(m=>own.some(s=>s.payment===m));return {units,cash,profit:earned,avgPrice:units?Math.round(cash/units*100)/100:null,modes};}
