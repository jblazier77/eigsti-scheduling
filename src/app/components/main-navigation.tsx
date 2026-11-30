import {currentSession} from '../../lib/session';
import {navigationFor} from '../../domain/navigation.ts';
import {AppNavigation} from './app-navigation';
export async function MainNavigation(){
 const session=await currentSession(),navigation=navigationFor(session?.actor??null);
 return navigation?<AppNavigation {...navigation}/>:null;
}
