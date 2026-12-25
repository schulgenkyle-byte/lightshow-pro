import {facade} from './facade.mjs';
import {segment} from './vision/segment.mjs';
self.onmessage=async ({data:{img,small}})=>{
  try{
    const mask=await segment(small);
    self.postMessage({step:'fit'});
    self.postMessage({model:facade(img,mask)});
  } catch(e) {self.postMessage({failed:true})}
};
