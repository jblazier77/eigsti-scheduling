import Link from 'next/link';
import {currentSession} from '../../lib/session';
export async function DesignNavigation(){const session=await currentSession();return session?<Link href="/designs">Designs</Link>:null;}
