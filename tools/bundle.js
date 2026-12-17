const esbuild = require('esbuild');
const { ROOT } = require('./project');

const options = {
  alias: require('./three-programs.cjs')(),
  absWorkingDir: ROOT, entryPoints: ['src/viewer.ts', 'src/author.ts'],
  outdir: 'build', bundle: true, platform: 'browser', format: 'iife',
  target: 'es2020', charset: 'utf8', legalComments: 'inline'
};

function bundle() {
  esbuild.buildSync({ ...options, minify: true });
}
async function watch() {
  const context = await esbuild.context({ ...options, sourcemap: 'inline', logLevel: 'info' });
  await context.rebuild();
  await context.watch();
  return context;
}
module.exports = { bundle, watch };
if (require.main === module) bundle();
