// 仅在构建目录为锁定的 r147 补上批量编译。原版每次 link 后立即查询日志和
// uniforms，驱动必须同步等待。把两项查询留到同批链接提交后，保留原有报错。
const fs = require('node:fs');
const path = require('node:path');
const { ROOT } = require('./project');

module.exports = function threePrograms() {
  let src = fs.readFileSync(path.join(ROOT,'node_modules/three/build/three.module.js'),'utf8');
  const begin = src.indexOf('if ( renderer.debug.checkShaderErrors )');
  const end = src.indexOf('// set up caching for uniform locations',begin);
  const query = 'const uniforms = materialProperties.uniforms;';
  if (begin<0 || end<0 || !src.includes(query)) throw Error('请核对 three r147 的 WebGLProgram 和 WebGLRenderer');
  src = src.slice(0,begin) + `
    const check = () => { ${src.slice(begin,end)} };
    if (renderer.debug.batch) renderer.debug.batch.pending.push({program,check});
    else check();
  ` + src.slice(end);
  // 只为支持剖面的物件链接单剖面版本，复用原来的 uniform 和材质缓存。
  src = src.replace(query,`
    if (_this.debug.batch) {
      if (parameters.uniforms && (_this.debug.batch.clipMaterials.has(material) || material.clippingPlanes?.length)) {
        parameters.numClippingPlanes = 1;
        const key = programCache.getProgramCacheKey(parameters);
        programs.set(key, programCache.acquireProgram(parameters,key));
      }
      return program;
    }
    ${query}`);
  // r147 默认把深度、模板一起从 MSAA 附件复制出来。允许调用方仅更新颜色，
  // 保留上一次的解析深度供相同机位复用。其他渲染目标维持原行为。
  const resolve = 'if ( ignoreDepthValues === false ) {';
  if (!src.includes(resolve)) throw Error('请核对 three r147 的多采样解析');
  src = src.replace(resolve,'if ( ignoreDepthValues === false && renderTarget.resolveDepthBuffer !== false ) {');
  const file = path.join(ROOT,'build/three-r147.js');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,src);
  return { 'three/examples':'./node_modules/three/examples', three:file };
};
