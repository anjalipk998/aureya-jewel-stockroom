/**
 * Stock data access layer. UI code depends only on the `StockRepository` interface and
 * domain types below — never on a specific backend. To switch to the Spring Boot REST API,
 * add a `restStockRepository` implementing the same interface and change `stockRepository`.
 */
export type Category = string;
export type PaymentMode = 'Cash' | 'GPay';
export interface Item { id:string; code:string; name:string; category:Category; purchased:number; sold:number; purchase_price:number; selling_price:number; photo:string|null; notes:string; deleted:boolean; created_at:string; user_id:string }
export interface Sale { id:string; item_id:string; item_name:string; item_code:string; category:Category; quantity:number; unit_price:number; cost_price:number; payment:PaymentMode|string; date:string; note:string; created_at:string; user_id:string }
export interface ItemInput { name:string; category:Category; purchased:number; purchase_price:number; selling_price:number; notes:string; photo:string|null }
export interface SaleInput { item_id:string; quantity:number; unit_price:number; payment:PaymentMode; date:string; note:string }
export type SaleUpdate = Omit<SaleInput,'item_id'>;
export interface StockUser { id:string; email?:string|undefined }
export interface StockRepository {
  currentUser():Promise<StockUser|null>;
  onUserChange(cb:()=>void):()=>void;
  listItems():Promise<Item[]>;
  listSales():Promise<Sale[]>;
  createItem(input:ItemInput):Promise<void>;
  updateItem(id:string,input:ItemInput):Promise<void>;
  deleteItem(id:string):Promise<void>;
  recordSale(input:SaleInput):Promise<void>;
  updateSale(id:string,input:SaleUpdate):Promise<void>;
  deleteSale(id:string):Promise<void>;
  uploadPhoto(userId:string,file:File):Promise<string>;
  photoUrl(path:string):Promise<string>;
}
export { stockRepository } from './cloud-stock-repository';
