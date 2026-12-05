import { defineConfig } from 'tsdown'

// Installers ship this Electron carrier and the bundled SFWork Profile only.
export default defineConfig([{
  entry: { 'sfwork-main': 'src/sfwork-main.ts' },
  outDir: 'lib',
  format: 'esm',
  platform: 'node',
  target: 'es2024',
  fixedExtension: false,
  dts: false,
  clean: false,
  sourcemap: true,
}, {
  entry: { 'connection-preload': 'src/connection-preload.ts' },
  outDir: 'lib', format: 'cjs', platform: 'node', target: 'es2024',
  fixedExtension: true, dts: false, clean: false,
}, {
  entry: { 'command-cli': 'src/command-cli.ts' }, outDir: 'lib', format: 'esm', platform: 'node', target: 'es2024', fixedExtension: false, dts: false, clean: false,
}])
