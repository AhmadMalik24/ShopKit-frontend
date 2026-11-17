import { money, type Order, type Product } from "./api";
export const reportDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
export function buildStoreReports(allOrders: Order[], catalog: Product[], range: string, now = new Date()) {
  const start = new Date(now); start.setHours(0,0,0,0);
  if (range === "Year" || range === "This year") start.setMonth(0,1);
  else start.setDate(start.getDate() - (range === "Week" ? 6 : range === "Last 90 days" ? 89 : 29));
  const days = Math.round((Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()) - Date.UTC(start.getFullYear(),start.getMonth(),start.getDate()))/86400000)+1;
  const orders = allOrders.filter(order => { const time = new Date(order.createdAt).getTime(); return time >= start.getTime() && time <= now.getTime(); });
  const paid = orders.filter(order => order.payment_status === "paid");
  const revenue = paid.reduce((sum,order) => sum + Number(order.total_amount),0);
  const paidByDay = new Map<string,number>();
  for (const order of allOrders) if (order.payment_status === "paid" && new Date(order.createdAt).getTime() <= now.getTime()) {
    const day = reportDay(new Date(order.createdAt)); paidByDay.set(day,(paidByDay.get(day)||0)+Number(order.total_amount));
  }
  const chart = Array.from({length:days},(_,index) => {
    const date = new Date(start); date.setDate(date.getDate()+index);
    const previous = new Date(date); previous.setDate(previous.getDate()-days);
    return {date:reportDay(date),desktop:paidByDay.get(reportDay(date))||0,mobile:paidByDay.get(reportDay(previous))||0};
  });
  const people = new Map<string,{name:string;orders:number;revenue:number}>(); const sales = new Map<string,number>();
  for (const order of orders) {
    const key=order.customer_phone||order.customer_name;const person=people.get(key)||{name:order.customer_name,orders:0,revenue:0};person.orders++;
    if(order.payment_status==="paid") {person.revenue+=Number(order.total_amount);for(const item of order.items||[])sales.set(item.product_name,(sales.get(item.product_name)||0)+Number(item.subtotal));}
    people.set(key,person);
  }
  const topCustomers=[...people.values()].sort((a,b)=>b.revenue-a.revenue).slice(0,4).map(person=>({icon:"👤",tone:"purple" as const,title:person.name,description:`${person.orders} orders`,price:money(person.revenue),content:"Paid orders in the selected period."}));
  const topProducts=[...sales].sort((a,b)=>b[1]-a[1]).slice(0,4).map(([name,total])=>({icon:"✦",tone:"purple" as const,title:name,description:"Paid sales",price:money(total),content:catalog.find(product=>product.name===name)?.description||name,image:catalog.find(product=>product.name===name)?.image_urls?.[0]}));
  const breakdown=["pending","confirmed","preparing","out_for_delivery","delivered","cancelled"].map(status=>({month:status.replaceAll("_"," "),desktop:orders.filter(order=>order.status===status).length,mobile:0}));
  const returning=[...people.values()].filter(person=>person.orders>1).length;
  const returningPercent=people.size?Math.round(returning/people.size*100):0;
  const demographics=[{group:"Returning",visitors:returningPercent,color:"var(--purple)"},{group:"New customers",visitors:people.size?100-returningPercent:0,color:"var(--yellow)"}];
  return {demographics,orders,revenue,averageOrderValue:paid.length?revenue/paid.length:0,customers:people.size,topCustomers,topProducts,chart,breakdown,fulfillment:orders.length?(orders.filter(order=>order.status==="delivered").length/orders.length*100).toFixed(1):"0"};
}
