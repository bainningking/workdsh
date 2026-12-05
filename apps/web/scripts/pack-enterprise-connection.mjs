import {createHash} from 'node:crypto';
/** Build one external delivery archive; never add it to the base Desktop manifest. */
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,cpSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {execFileSync} from 'node:child_process';
const corepack=process.platform==='win32'?'corepack.cmd':'corepack';
const corepackOptions=process.platform==='win32'?{shell:true}:{};
const source=resolve(import.meta.dirname,'../../../packages/enterprise-connection');
const output=resolve(process.argv[2]??'/private/tmp/sfwork-enterprise-delivery');mkdirSync(output,{recursive:true});
const stage=mkdtempSync(join(tmpdir(),'enterprise-delivery-'));cpSync(source,stage,{recursive:true,filter:p=>!p.includes('/node_modules')});
const packages={'sfwork-provider-identity-enterprise':'../../../packages/providers/identity-enterprise','sfwork-plugin-enterprise-collaboration':'../../../packages/plugins/enterprise-collaboration'};
// The provider imports the workspace contracts package; build it first so a
// clean checkout resolves its type declarations.
execFileSync(corepack,['pnpm','--filter','sfwork-contracts','build'],{cwd:resolve(import.meta.dirname,'..'),stdio:'inherit',...corepackOptions});
for(const [name,path] of Object.entries(packages)){
 execFileSync(corepack,['pnpm','--filter',name,'build'],{cwd:resolve(import.meta.dirname,'..'),stdio:'inherit',...corepackOptions});
 const directory=resolve(import.meta.dirname,path);const pkg=JSON.parse(readFileSync(join(directory,'package.json'),'utf8'));
 execFileSync(corepack,['pnpm','--filter',name,'exec','pnpm','pack','--pack-destination',stage],{cwd:resolve(import.meta.dirname,'..'),stdio:'inherit',...corepackOptions});
 const target=join(stage,'node_modules',name);mkdirSync(target,{recursive:true});
 // Git Bash tar treats a Windows drive prefix as a remote host, so extract
 // relative to the staging directory instead of passing absolute paths.
 execFileSync('tar',['-xzf',name+'-'+pkg.version+'.tgz','--strip-components=1','-C',join('node_modules',name)],{cwd:stage});
}
const browser=readFileSync(resolve(import.meta.dirname,packages['sfwork-provider-identity-enterprise'],'dist/client.browser.js'),'utf8');
writeFileSync(join(stage,'client.browser.js'),browser.replace('id: "sfwork-provider-identity-enterprise"','id: "sfwork-enterprise-connection"'));
writeFileSync(join(stage,'pnpm-workspace.yaml'),'nodeLinker: hoisted\n');
execFileSync(corepack,['pnpm','pack','--pack-destination',output],{cwd:stage,stdio:'inherit',...corepackOptions});

const pkg=JSON.parse(readFileSync(join(source,'package.json'),'utf8'));
const filename=pkg.name+'-'+pkg.version+'.tgz';const archive=readFileSync(join(output,filename));
const metadata={kind:'sfwork-enterprise-plugin',name:pkg.name,version:pkg.version,dshVersion:pkg.peerDependencies['@deepseek-ai/dsh'],sourceCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:source,encoding:'utf8'}).trim(),filename,bytes:archive.length,sha256:createHash('sha256').update(archive).digest('hex'),components:pkg.dependencies};
writeFileSync(join(output,'enterprise-plugin-manifest.json'),JSON.stringify(metadata,null,2)+'\n');
