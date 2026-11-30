import Link from 'next/link';
import { signOutAction } from '../actions';
import { SignOutButton } from './sign-out-button';
import {MainNavigation} from './main-navigation';
import {workspaceLabel} from '../../lib/config';
export function Shell({title,children,compactTitle=false}:{title:string;children:React.ReactNode;compactTitle?:boolean;showFooter?:boolean}) {
  return <div className="app-shell"><header className="app-header"><div className="header-row"><Link className="wordmark" href="/jobs">EIGSTI <span>CONSTRUCTION</span></Link><form action={signOutAction}><SignOutButton/></form></div>{compactTitle?<p className="page-context">{title}</p>:<h1>{title}</h1>}</header><div className="test-strip">{workspaceLabel()}</div><MainNavigation/><main id="main">{children}</main></div>;
}
