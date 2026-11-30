'use client';
import {useRef,useState} from 'react';
import type {JobEditValues} from '../../domain/job-edits.ts';
import {InlineJobDetails} from './edit-job-form';
import {DetailIcon} from './detail-icons';
export function JobScopeDetails({jobId,original,canEdit}:{jobId:string;original:JobEditValues;canEdit:boolean}) {
  const [editing,setEditing]=useState(false);
  const editButton=useRef<HTMLButtonElement>(null);
  return <section className="top-job-scope card" aria-label="Job scope"><div className="scope-heading"><h2>Scope</h2>{canEdit&&<button ref={editButton} type="button" className="button labelled-edit" aria-label="Edit details: job information and scope" title="Edit job details and scope" aria-expanded={editing} aria-controls={'job-scope-editor-'+jobId} onClick={()=>setEditing(true)}><DetailIcon kind="edit"/><span>Edit details</span></button>}</div>
    <p className="preserve-lines">{original.scope||'No scope added yet.'}</p>
    <p className="contract-date"><strong>Contract signed:</strong> {original.contract_signed_on?<time dateTime={original.contract_signed_on}>{new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'}).format(new Date(original.contract_signed_on+'T12:00:00Z'))}</time>:<span className="muted">Not entered</span>}</p>
    {canEdit&&<div id={'job-scope-editor-'+jobId} className="scope-edit-panel" hidden={!editing}>{editing&&<InlineJobDetails jobId={jobId} original={original} scopeFirst onDone={()=>{setEditing(false);editButton.current?.focus();}}/>}</div>}
  </section>;
}
