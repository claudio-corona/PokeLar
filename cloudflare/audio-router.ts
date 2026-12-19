import {Hono} from 'hono';
import type {ApiEnv} from './http.ts';
import {audio} from './audio.ts';

export const audioRouter=new Hono<ApiEnv>();
audioRouter.all('/audio/*',(c,next)=>c.req.path.startsWith('/audio/')
  ?audio(c.env,c.req.raw,c.get('member'),c.req.path,c.executionCtx):next());
