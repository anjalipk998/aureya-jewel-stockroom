import { describe,it,expect } from 'vitest';
import { categories,profit,validateStock,itemSchema,money,photoError,maxPhotoBytes } from '../lib/inventory';
describe('inventory rules',()=>{
 it('uses exactly the requested categories',()=>expect(categories).toEqual(['Necklaces','Chain','Ring','Earrings Jumka','Earrings Hangi','Bangles','Earrings Studs','Bracelets','Other']));
 it('calculates profit from actual unit price',()=>expect(profit(850,500,3)).toBe(1050));
 it('rejects sales exceeding available stock',()=>expect(()=>validateStock(10,8,3)).toThrow());
 it('allows selling exactly the available units',()=>expect(()=>validateStock(10,8,2)).not.toThrow());
 it('rejects negative quantity',()=>expect(()=>validateStock(10,0,-1)).toThrow());
 it('rejects negative purchase price',()=>expect(itemSchema.safeParse({name:'Ring',category:'Ring',purchased:2,purchase_price:-1,selling_price:100,notes:''}).success).toBe(false));
 it('groups INR in the Indian system',()=>expect(money(123456)).toBe('₹1,23,456.00'));
 it('accepts JPG, PNG and WebP photos',()=>{expect(photoError('image/jpeg',1000)).toBe('');expect(photoError('image/png',1000)).toBe('');expect(photoError('image/webp',1000)).toBe('');});
 it('rejects other photo formats',()=>expect(photoError('image/gif',1000)).toBe('Choose a JPG, PNG or WebP photo.'));
 it('rejects photos over 5 MB',()=>expect(photoError('image/jpeg',maxPhotoBytes+1)).toBe('Photo must be 5 MB or smaller.'));
 it('accepts a photo exactly at the size limit',()=>expect(photoError('image/jpeg',maxPhotoBytes)).toBe(''));
});
import { registerRow } from '@/lib/inventory';
describe('register row', () => {
  it('totals cash and profit across multiple sales with weighted average price', () => {
    const r = registerRow('a', [
      { item_id:'a', quantity:2, unit_price:500, cost_price:300, payment:'Cash' },
      { item_id:'a', quantity:1, unit_price:800, cost_price:300, payment:'GPay' },
      { item_id:'b', quantity:5, unit_price:100, cost_price:50, payment:'Cash' },
    ]);
    expect(r.cash).toBe(1800); expect(r.profit).toBe(900); expect(r.avgPrice).toBe(600); expect(r.modes).toEqual(['GPay','Cash']);
  });
  it('shows no sold price when unsold', () => { expect(registerRow('x', []).avgPrice).toBeNull(); });
});
