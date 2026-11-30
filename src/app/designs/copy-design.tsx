'use client';
import {useRef,useState} from 'react';
import {postDesign} from './workspace';
export function CopyDesign({id}:{id:string}){const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[uncertain,setUncertain]=useState(false),frozen=useRef<any>(null),inFlight=useRef(false);
 async function copy(){if(inFlight.current)return;inFlight.current=true;setBusy(true);try{
  if(!frozen.current){const response=await fetch('/api/designs/'+id,{cache:'no-store',signal:AbortSignal.timeout(25000)}),saved=await response.json();if(!response.ok)throw Error(saved.error??'The saved design is unavailable.');frozen.current={id:crypto.randomUUID(),requestId:crypto.randomUUID(),expectedRevision:0,action:'create',values:{title:saved.design.title.slice(0,185)+' (copy)',job_id:null,document:saved.version.document,summary:'Copied the latest saved design as an unassigned Draft'}};}
  const result=await postDesign('/api/designs',frozen.current);window.location.assign('/designs/'+result.id);
 }catch(error:any){setMessage(error.message);setUncertain(!!error.uncertain);if(!error.uncertain)frozen.current=null;}finally{inFlight.current=false;setBusy(false);}}
 return <div className="design-controls"><button onClick={copy} disabled={busy}>{busy?'Copying…':uncertain?'Retry identical copy':'Copy latest saved revision as an unassigned draft'}</button>{message&&<p role="status">{message}</p>}</div>;}
