
const storageKey='method-atlas-v1';
let pendingWrite;

function localSnapshot(){
 try{return localStorage.getItem(storageKey);}catch{return null;}
}
function storeLocally(value){
 try{localStorage.setItem(storageKey,value);return true;}catch{return false;}
}
function openSnapshots(){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('method-atlas-snapshots',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('snapshots');
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
 });
}
async function inDatabase(mode,operation){
 const db=await openSnapshots();
 try{
  return await new Promise((resolve,reject)=>{
   const transaction=db.transaction('snapshots',mode);
   const request=operation(transaction.objectStore('snapshots'));
   transaction.oncomplete=()=>resolve(request.result);
   transaction.onabort=()=>reject(transaction.error);
  });
 }finally{db.close();}
}
export async function readSnapshot(){
 const local=localSnapshot();
 if(local!==null)return local;
 try{return await inDatabase('readonly',store=>store.get(storageKey));}catch{return null;}
}
export function writeSnapshot(value){
 if(!pendingWrite&&storeLocally(value))return Promise.resolve(true);
 const write=(pendingWrite||Promise.resolve()).then(async()=>{
  if(storeLocally(value))return true;
  await inDatabase('readwrite',store=>store.put(value,storageKey));
  try{localStorage.removeItem(storageKey);}catch{
   // Storage may be disabled altogether. In that case reads fall back to IndexedDB as well.
   if(localSnapshot()!==null)return false;
  }
  return true;
 }).catch(()=>false);
 pendingWrite=write;
 void write.then(()=>{if(pendingWrite===write)pendingWrite=undefined;});
 return write;
}

