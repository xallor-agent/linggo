import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
const root=process.cwd(),out=path.resolve(root,process.argv[2]||'dist/portable-release');
if(!out.startsWith(path.join(root,'dist')+path.sep))throw Error('Output must be inside dist/');
const resume=process.argv.includes('--resume');
if(fs.existsSync(out)&&!resume)throw Error('Output exists; use a fresh directory or --resume for an interrupted unsigned build');
if(resume&&fs.existsSync(path.join(out,'release.sig')))throw Error('Cannot resume an already signed release');
fs.mkdirSync(path.dirname(out),{recursive:true});
const pnpmEntry=[process.env.LINGGO_PNPM_ENTRY,process.env.npm_execpath,...(process.env.PATH||'').split(path.delimiter).map(dir=>path.join(dir,'node_modules','pnpm','bin','pnpm.cjs'))].find(p=>p&&fs.existsSync(p));
if(!pnpmEntry)throw Error('Set LINGGO_PNPM_ENTRY to the installed pnpm.cjs build tool');
if(!resume){const deploy=spawnSync(process.execPath,[pnpmEntry,'--config.node-linker=hoisted','--filter','@linggo/cli','deploy','--prod',out],{cwd:root,stdio:'inherit'});if(deploy.status!==0)throw Error('pnpm deploy failed');}
function copyTree(source,target){if(!fs.existsSync(target))fs.mkdirSync(target,{recursive:true});for(const e of fs.readdirSync(source,{withFileTypes:true})){const a=path.join(source,e.name),b=path.join(target,e.name);if(e.isDirectory())copyTree(a,b);else if(e.isSymbolicLink())throw Error('Unexpected source link');else fs.copyFileSync(a,b);}}
copyTree(path.join(root,'apps','cli','dist'),path.join(out,'dist'));
// Workspace packages deploy only declared build artifacts; remove retired compiled modules from staging below.
function pruneRetired(dir,source){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,e.name);if(e.isDirectory()){pruneRetired(file,path.join(source,e.name));continue;}const stem=e.name.replace(/(?:\.d\.ts(?:\.map)?|\.js(?:\.map)?)$/,'');if((stem!==e.name&&!fs.existsSync(path.join(source,stem+'.ts'))&&!fs.existsSync(path.join(source,stem+'.js')))||(e.name.endsWith('.json')&&!fs.existsSync(path.join(source,e.name)))){if(!path.resolve(file).startsWith(out+path.sep))throw Error('Invalid staging path');fs.unlinkSync(file);}}}
pruneRetired(path.join(out,'dist'),path.join(root,'apps','cli','src'));
for(const name of fs.readdirSync(path.join(root,'packages'))){const source=path.join(root,'packages',name,'dist'),target=path.join(out,'node_modules','@linggo',name,'dist');if(fs.existsSync(source)&&fs.existsSync(path.dirname(target))){copyTree(source,target);pruneRetired(target,path.join(root,'packages',name,'src'));}}
fs.mkdirSync(path.join(out,'runtime'),{recursive:true});fs.copyFileSync(process.execPath,path.join(out,'runtime',process.platform==='win32'?'node.exe':'node'));
let licenseText;
if(process.env.LINGGO_NODE_LICENSE)licenseText=fs.readFileSync(process.env.LINGGO_NODE_LICENSE,'utf8');
else {const response=await fetch(`https://raw.githubusercontent.com/nodejs/node/${process.version}/LICENSE`);if(!response.ok)throw Error('Cannot obtain exact-version Node license; provide LINGGO_NODE_LICENSE');licenseText=await response.text();}
if(!licenseText.includes('Copyright'))throw Error('Invalid Node license');
fs.writeFileSync(path.join(out,'runtime','LICENSE'),licenseText);
copyTree(path.join(root,'skills','linggo'),path.join(out,'skills','linggo'));
const files=[];function walk(d,p=''){for(const e of fs.readdirSync(d,{withFileTypes:true})){const rel=path.join(p,e.name);if(e.isSymbolicLink())throw Error('Nonportable link in package: '+rel);if(e.isDirectory())walk(path.join(d,e.name),rel);else files.push({path:rel.split(path.sep).join('/'),sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(d,e.name))).digest('hex')});}}walk(out);
const {publicKey,privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:3072});
const manifest=Buffer.from(JSON.stringify({version:JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version,platform:process.platform,arch:process.arch,files},null,2));
fs.writeFileSync(path.join(out,'release.json'),manifest);fs.writeFileSync(path.join(out,'release.sig'),crypto.sign('sha256',manifest,privateKey).toString('base64'));
const jwk=publicKey.export({format:'jwk'});const xml=`<RSAKeyValue><Modulus>${Buffer.from(jwk.n,'base64url').toString('base64')}</Modulus><Exponent>${Buffer.from(jwk.e,'base64url').toString('base64')}</Exponent></RSAKeyValue>`;
const template=fs.readFileSync(path.join(root,'scripts','install-local.ps1'),'utf8').replace('__PUBLIC_KEY_XML__',xml).replace("'portable-release'",JSON.stringify(path.basename(out)).replaceAll('"',"'"));
fs.writeFileSync(path.join(root,'dist','install-linggo.ps1'),template);
console.log(JSON.stringify({release:out,installer:path.join(root,'dist','install-linggo.ps1'),files:files.length,trust:'Generated installer pins this release signing key; distribute installer only through trusted official entry'}));
