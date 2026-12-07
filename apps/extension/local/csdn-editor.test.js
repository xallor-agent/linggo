import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {webcrypto} from 'node:crypto';
import {csdnEditorCommand} from '../platforms/csdn/editor.js';
function fixture(url,options={}){
 const body={textContent:'',querySelector:()=>null},container={getBoundingClientRect:()=>({width:500,height:300})};
 const editor={status:'ready',mode:'wysiwyg',readOnly:false,container:{$:container},editable:()=>({$:body}),getData:()=>'',setData:()=>{},...options};
 const location=new URL(url);return {location,window:{editorxx:editor,CKEDITOR:{instances:{editor}}},document:{querySelectorAll:()=>[]},crypto:webcrypto,TextEncoder};
}
const inspect=context=>vm.runInNewContext('('+csdnEditorCommand.toString()+')("inspect")',context);
test('real deployed CSDN richtext create/edit routes recognize exact CKEditor article instance',async()=>{
 for(const suffix of ['?not_checkout=1','/123456789']){const r=await inspect(fixture('https://mp.csdn.net/mp_blog/creation/editor'+suffix));assert.equal(r.supported,true);assert.equal(r.kind,'richtext');assert.equal(r.empty,true);}
});
test('other pages and spoofed origin stay disabled even with editor-shaped globals',async()=>{
 for(const url of ['https://mp.csdn.net/','https://mp.csdn.net/mp_blog/manage/article','https://mp.csdn.net/mp_blog/creation/editor-other','https://mp.csdn.net.example.test/mp_blog/creation/editor','http://mp.csdn.net/mp_blog/creation/editor'])assert.equal((await inspect(fixture(url))).supported,false);
});
test('loading, read-only, source mode or mismatched AI instance cannot be used',async()=>{
 for(const options of [{status:'loading'},{readOnly:true},{mode:'source'}])assert.equal((await inspect(fixture('https://mp.csdn.net/mp_blog/creation/editor',options))).supported,false);
 const mismatch=fixture('https://mp.csdn.net/mp_blog/creation/editor');mismatch.window.editorxx={};assert.equal((await inspect(mismatch)).supported,false);
});
