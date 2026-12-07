import test from 'node:test';import assert from 'node:assert/strict';import {PlatformSelection} from './platform-selection.js';
const storage=(value={})=>({get:async()=>value,set:async patch=>Object.assign(value,patch)});
test('fresh and upgraded browsers default to CSDN only, not cached accounts',async()=>{
 const prefs=new PlatformSelection(storage({platformCache:['zhihu']}),['csdn','zhihu']);assert.deepEqual(await prefs.get(),['csdn']);assert.equal(await prefs.has('zhihu'),false);
});
test('selection persists including empty choice; unknown platform rejected',async()=>{
 const db=storage(),prefs=new PlatformSelection(db,['csdn','zhihu']);await prefs.set(['zhihu','zhihu']);assert.deepEqual(await new PlatformSelection(db,['csdn','zhihu']).get(),['zhihu']);await prefs.set([]);assert.deepEqual(await new PlatformSelection(db,['csdn']).get(),[]);await assert.rejects(prefs.set(['unknown']),/无效/);
});
