import {readFileSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
const root=process.cwd();const pkg=JSON.parse(readFileSync(resolve(root,'package.json'),'utf8'));
if(!['sfwork-provider-identity-enterprise','sfwork-plugin-enterprise-collaboration'].includes(pkg.name))throw new Error('Unexpected enterprise build directory');
rmSync(resolve(root,'dist'),{recursive:true,force:true});
