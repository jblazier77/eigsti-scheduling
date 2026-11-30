import Link from 'next/link';
import {normalizeProduct,type RankedPriceHit} from '../../domain/pricing.ts';
const currency=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:4});
export function PricingResults({items,total,canSeeCosts}:{items:RankedPriceHit[];total:number;canSeeCosts:boolean}){
 const groups=new Map<string,RankedPriceHit[]>();
 for(const item of items){const key=normalizeProduct(item.comparison)+'|'+item.unit+'|'+item.quantity;const rows=groups.get(key);if(rows)rows.push(item);else groups.set(key,[item]);}
 return <section aria-label="Vendor price comparisons">
  {!items.length?<p>No current published prices match this search.</p>:<p className="muted">{total} matching options. Lowest price first within matching specifications, selling units and quantities.{canSeeCosts?' Prices in USD.':' Actual costs are visible to project managers only.'}</p>}
  {total>100&&<p role="status">Showing the first 100 matches. Add size, species, grade or SKU to narrow the search.</p>}
  {[...groups].map(([key,rows])=><article className="card price-group" key={key}>
   <h2>{rows[0].comparison}</h2><p className="muted">Per {rows[0].unit.replaceAll('_',' ')}{rows[0].quantity!==1?' · quantity '+rows[0].quantity+' in selling unit':''}</p>
   {rows.sort((a,b)=>a.price_rank-b.price_rank).map((r,i)=><div className="price-result" key={r.list_id+'-'+i}>
    <div><strong>{r.vendor_name}</strong>{canSeeCosts&&<><p>{r.description}</p>{r.sku&&<small>SKU {r.sku}</small>}</>}
     <p className="muted">{canSeeCosts&&r.catalog?r.catalog+' · ':''}Effective {r.effective_on}{r.expires_on?' · Expires '+r.expires_on:''}{r.stale?' · Over 90 days old':''}</p>
     {canSeeCosts&&r.notes&&<p className="preserve-lines">{r.notes}</p>}
    </div><div>
     {canSeeCosts&&typeof r.price==='number'&&<strong className="price-amount">{currency.format(r.price)}</strong>}
     {r.is_lowest?<span className="badge">Lowest price in group</span>:<span className="badge">Price rank {r.price_rank}</span>}
     {canSeeCosts&&<Link className="button" target="_blank" rel="noreferrer" href={'/pricing/source/'+r.list_id+'?inline=1'+(/PDF page (\d+)/.test(r.source??'')?'&page='+r.source!.match(/PDF page (\d+)/)![1]:'')}>Source{r.source?' · '+r.source:''}</Link>}
    </div>
   </div>)}
  </article>)}
 </section>;
}
