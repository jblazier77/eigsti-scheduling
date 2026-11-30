import 'server-only';
import {authClient} from './supabase-server';
import {appConfig} from './config';
import {DesignSession} from '../server/designs.ts';
import {requireDesignEditor} from '../domain/designs.ts';
import {AppError} from '../domain/access.ts';
import {currentSession} from './session';
export async function designSession(write=false){const config=appConfig();if(!config)throw new AppError('setup_required',503,'Design connection is not configured.');const client=await authClient(write),{data}=await client.auth.getSession();if(!data.session)throw new AppError('sign_in_required',401,'Please sign in again.');const gateway=new DesignSession(config,data.session.access_token),actor=write?await gateway.getActor():(await currentSession())?.actor;if(!actor)throw new AppError('sign_in_required',401,'Please sign in again.');if(write)requireDesignEditor(actor);return {gateway,actor,config};}
