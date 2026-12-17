import {request} from '../downloads/cloud.mjs?v=salt1';

// Pinned at release. The existing private origin remains available to older clients.
const origin='https://saltworn-downloads.cigarwatcher.workers.dev';
export async function download(path,token,signal){
  if(!/^(web-v1\/SaltWorn-[a-f0-9]{12}\.pck(?:\.\d+)?|phone-v1\/[a-f0-9]{64}\.bin)$/.test(path))
    throw Error('Unknown SaltWorn package');
  if(!origin)return request('/storage/v1/object/authenticated/game-downloads/'+path,{token,signal});
  const response=await fetch(origin+'/'+path,{signal,cache:'no-store',credentials:'omit',redirect:'error',
    headers:{authorization:'Bearer '+token}});
  if(!response.ok)throw Object.assign(Error('Download failed'),{status:response.status});
  return response;
}
