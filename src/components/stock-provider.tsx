import { createContext,useContext,useEffect,useState,type ReactNode } from 'react';
import { toast } from 'sonner';
import { stockRepository,type Item,type Sale,type StockUser } from '@/data/stock-repository';
export type { Item,Sale } from '@/data/stock-repository';
type Stock={items:Item[];sales:Sale[];user:StockUser|null;loading:boolean;refresh:()=>Promise<void>};
const Context=createContext<Stock>({items:[],sales:[],user:null,loading:true,refresh:async()=>{}});
export const useStock=()=>useContext(Context);
export function StockProvider({children}:{children:ReactNode}) {
 const [user,setUser]=useState<StockUser|null>(null),[items,setItems]=useState<Item[]>([]),[sales,setSales]=useState<Sale[]>([]),[loading,setLoading]=useState(true);
 async function refresh(){try{const u=await stockRepository.currentUser();setUser(u);if(!u){setItems([]);setSales([]);return;}const [i,s]=await Promise.all([stockRepository.listItems(),stockRepository.listSales()]);setItems(i);setSales(s);}catch{toast.error('Could not load records. Please try again.');}finally{setLoading(false);}}
 useEffect(()=>{void refresh();return stockRepository.onUserChange(()=>void refresh());},[]);
 return <Context.Provider value={{items,sales,user,loading,refresh}}>{children}</Context.Provider>;
}
