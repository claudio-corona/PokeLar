import {studioRouter} from './studio.ts';
import {campaignRouter} from './campaign-router.ts';
import {rosterRouter} from './roster-router.ts';
import {inventoryRouter} from './inventory-router.ts';
import {devicesRouter} from './devices-router.ts';
import {archiveRouter} from './archive-router.ts';
import {comRouter} from './com-router.ts';
import {resourcesRouter} from './resources-router.ts';
import {activitiesRouter} from './activities-router.ts';
import {battleRouter} from './battle-router.ts';
import {cameraRouter} from './camera-router.ts';
import {synergyRouter} from './synergy-router.ts';
import {locationsRouter} from './locations-router.ts';
import {dexRouter} from './dex-router.ts';
import {audioRouter} from './audio-router.ts';
import {entitiesRouter} from './entities-router.ts';
import {legacyDistributionRouter} from './legacy-distribution.ts';
import {adminCatalogRouter} from './admin-catalog-router.ts';
import {adminWorkspaceRouter} from './admin-workspace-router.ts';
import {masterBootstrapRouter} from './master-bootstrap.ts';
import {progressionRouter} from './progression-router.ts';
export {CampaignRoom} from './sync.ts';
import {createApi,headers} from './http.ts';
import {fail,type Env} from './auth.ts';

const api=createApi();
api.route('/',locationsRouter);
api.route('/',activitiesRouter);
api.route('/',audioRouter);
api.route('/',entitiesRouter);
api.route('/',legacyDistributionRouter);
api.route('/',dexRouter);
api.route('/',cameraRouter);
api.route('/',synergyRouter);
api.route('/',battleRouter);
api.route('/',studioRouter);
api.route('/',campaignRouter);
api.route('/',progressionRouter);
api.route('/',rosterRouter);
api.route('/',inventoryRouter);
api.route('/',devicesRouter);
api.route('/',archiveRouter);
api.route('/',comRouter);
api.route('/',adminCatalogRouter);
api.route('/',adminWorkspaceRouter);
api.route('/',masterBootstrapRouter);
api.route('/',resourcesRouter);
api.all('*',()=>fail(501,'NOT_MIGRATED','Funzione non ancora disponibile nella versione Cloudflare.'));

export default {
  async fetch(req:Request,env:Env,ctx:ExecutionContext) {
    const path=new URL(req.url).pathname;
    try {
      if(/^\/uploads(?:\/|$)/i.test(path))fail(404,'NOT_FOUND');
      if(/^\/api(?:\/|$)/.test(path))return await api.fetch(req,env,ctx);
      return env.ASSETS.fetch(req);
    } catch(error) {
      if(error instanceof Response)return error;
      if(error instanceof SyntaxError)return Response.json({ok:false,error:'JSON non valido.'},{status:400,headers});
      console.error(error);
      return Response.json({ok:false,error:'Servizio temporaneamente non disponibile.'},{status:503,headers});
    }
  }
};
