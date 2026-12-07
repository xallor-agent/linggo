const KEY='enabledPlatforms';
export class PlatformSelection {
 constructor(storage,ids){this.storage=storage;this.known=new Set(ids);this.selected=null;this.loading=null;}
 async get(){
  if(this.selected)return [...this.selected];
  if(!this.loading)this.loading=(async()=>{const saved=(await this.storage.get(KEY))[KEY];this.selected=Array.isArray(saved)?[...new Set(saved.filter(id=>this.known.has(id)))]:['csdn'];return [...this.selected];})();
  return this.loading;
 }
 async has(id){return (await this.get()).includes(id);}
 async set(ids){
  await this.get();if(!Array.isArray(ids)||ids.some(id=>!this.known.has(id)))throw Error('平台选择无效');
  const selected=[...new Set(ids)];await this.storage.set({[KEY]:selected});this.selected=selected;return [...selected];
 }
}
