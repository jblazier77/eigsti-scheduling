'use client';
import {useEffect,useRef} from 'react';
import {usePathname} from 'next/navigation';
import {navigationMatches,type NavigationItem} from '../../domain/navigation.ts';

function NavigationIcon({kind}:{kind:NavigationItem['icon']|'more'}){
 const paths={jobs:'M3 7h18v14H3z M8 7V3h8v4 M3 12h18',schedule:'M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16 M8 14h2 M14 14h2 M8 18h2',work:'M5 4h14v18H5z M9 2h6v4H9z M8 12l2 2 5-5 M8 18h8',people:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M20 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75',designs:'M4 3h16v18H4z M8 7h8v10H8z M12 7v10 M8 12h8',pricing:'M3 3h8l10 10-8 8L3 11z M7 7h.01',contacts:'M5 3h14v18H5z M2 7h5 M2 12h5 M2 17h5 M10 8h5 M10 12h5 M10 16h3',account:'M20 21v-2a7 7 0 0 0-14 0v2 M13 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',more:'M5 12h.01 M12 12h.01 M19 12h.01'};
 return <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={kind==='more'?4:1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[kind]}/></svg>;
}
export function AppNavigation({primary,more}:{primary:NavigationItem[];more:NavigationItem[]}){
 const pathname=usePathname()??'',details=useRef<HTMLDetailsElement>(null),navigation=useRef<HTMLElement>(null);
 useEffect(()=>{
  const element=navigation.current,shell=element?.closest<HTMLElement>('.app-shell');if(!element||!shell)return;
  const measure=()=>shell.style.setProperty('--app-nav-height',window.matchMedia('(max-width:767px)').matches?element.getBoundingClientRect().height+'px':'0px');
  const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(measure);
  observer?.observe(element);window.addEventListener('resize',measure);measure();
  return()=>{observer?.disconnect();window.removeEventListener('resize',measure);shell.style.removeProperty('--app-nav-height');};
 },[]);
 useEffect(()=>{if(details.current)details.current.open=false;},[pathname]);
 useEffect(()=>{
  function outside(event:PointerEvent){if(details.current&&!details.current.contains(event.target as Node))details.current.open=false;}
  function escape(event:KeyboardEvent){if(event.key==='Escape'&&details.current?.open){details.current.open=false;details.current.querySelector('summary')?.focus();}}
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
 },[]);
 const link=(item:NavigationItem)=><a key={item.href} href={item.href} className="app-nav-link" aria-current={navigationMatches(pathname,item.href)?'page':undefined}><NavigationIcon kind={item.icon}/><span>{item.label}</span></a>;
 // Native links retain the existing beforeunload protection on dirty forms/designs.
 return <nav className="app-navigation" aria-label="Main navigation" ref={navigation}>
  {primary.map(link)}
  <details className={'app-nav-more'+(more.some(item=>navigationMatches(pathname,item.href))?' current-section':'')} ref={details} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node))event.currentTarget.open=false;}}>
   <summary><NavigationIcon kind="more"/><span>More</span></summary>
   <div className="app-more-menu"><p>More</p>{more.map(link)}</div>
  </details>
 </nav>;
}
