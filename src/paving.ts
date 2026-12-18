import * as T from 'three';
import { filterSun } from './sun-shadow';
import { seeded } from './landscape';
import { usePlanar } from './planar';
import { rainRipples } from './wet';

// 600×300 mm 错缝铺装。颜色与倒角法线共享同一条砖缝，不再按地坪包围盒拉伸。
let albedo:T.Texture, relief:T.Texture;
function stone() {
  const n = 1024, r = seeded(6901);
  const stone = new Uint8Array(4*n*n), slope = new Uint8Array(4*n*n);
  const color = Float32Array.from({length:128},()=>.92+.14*r());
  const tau = Math.PI*2/n;
  for (let y=0;y<n;y++) {
    const row = y>>6, v = y%64, dy = Math.min(v,64-v);
    for (let x=0;x<n;x++) {
      const s = (x+64*(row%2))%n, u = s%128, dx = Math.min(u,128-u);
      const j = 4*(y*n+x), edge = Math.min(dx,dy);
      const mineral = 5*Math.sin(5*tau*x+Math.cos(tau*y*3))+3*Math.cos((x+y)*tau*19);
      const k = color[row*8+(s>>7)]*(edge===0 ? .49 : edge===1 ? .88 : 1);
      const fleck = r();
      const q = mineral+24*(r()-.5)+(fleck<.04 ? -26 : fleck>.98 ? 21 : 0);
      stone[j]   = (193+q)*k;
      stone[j+1] = (184+q)*k;
      stone[j+2] = (169+q)*k;
      stone[j+3] = slope[j+3] = 255;
      slope[j] = 128+(dx===1 ? (u===1 ? -54:54) : 0)+17*(r()-.5);
      slope[j+1] = 128+(dy===1 ? (v===1 ? -54:54) : 0)+17*(r()-.5);
      slope[j+2] = edge===1 ? 243:255;
    }
  }
  albedo = new T.DataTexture(stone,n,n);
  albedo.encoding = T.sRGBEncoding;
  relief = new T.DataTexture(slope,n,n);
  for (const t of [albedo,relief]) {
    t.generateMipmaps = t.needsUpdate = true;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.magFilter = T.LinearFilter;
    t.anisotropy = 8;
  }
}

export function pavingUV(o:T.Mesh) {
  const {position,normal} = o.geometry.attributes;
  const uv = new T.BufferAttribute(new Float32Array(position.count*2),2);
  o.geometry.setAttribute('uv',uv);
  const p = new T.Vector3(), n = new T.Vector3();
  for (let i=0;i<position.count;i++) {
    p.fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld);
    n.fromBufferAttribute(normal,i).transformDirection(o.matrixWorld);
    uv.setXY(i,(Math.abs(n.x)>.8 ? p.z:p.x)/4.8,(Math.abs(n.y)>.8 ? -p.z:p.y)/4.8);
  }
}

export function paving(m:T.MeshStandardMaterial,steps=false) {
  if (!albedo) stone();
  m.map = albedo;
  m.normalMap = relief;
  if (steps) m.color.setRGB(1.24,1.32,1.45);
  else m.color.setRGB(.86,.86,.86);
  m.roughness = .74;
}

export function damp(shader) {
  shader.uniforms.wet = HV.app.skyUniforms.rain;
  shader.fragmentShader = 'uniform float wet;\n'+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    roughnessFactor *= 1.-.62*wet;
    diffuseColor.rgb *= 1.-.32*wet;
  `);
}

function puddles(shader) {
  usePlanar(shader);
  rainRipples(shader);
  shader.uniforms.waterField = HV.app.skyUniforms.cloudAtlas;
  shader.vertexShader = 'varying vec3 hvPath;\n'+shader.vertexShader.replace(
    '#include <worldpos_vertex>', '#include <worldpos_vertex>\n hvPath=(modelMatrix*vec4(transformed,1.)).xyz;');
  shader.fragmentShader = 'varying vec3 hvPath; uniform sampler2D waterField;\n'+shader.fragmentShader
    .replace('#include <output_fragment>',`
      if (hvKind==5 && wet>0. && hvDistance(hvPath)<.01) {
        vec2 at = hvPath.xz;
        float field = texture2D(waterField,at*.097).r;
        float pool = smoothstep(.49,.62,field+.056*rainRate);
        vec2 slope = (normal*mat3(viewMatrix)).xz;
        vec2 wave = .039*hvRipple(at);
        vec3 refl = hvPlanar(hvPath,(.07-.05*pool)*slope+wave,3.9-2.35*pool);
        float f = pow(1.-max(0.,dot(normal,normalize(vViewPosition))),4.);
        float weight = (.044+.56*f)*(.38+2.6*pool);
        outgoingLight = mix(outgoingLight,refl,min(.77,weight));
      }
      #include <output_fragment>
    `);
}

export function paths() {
  const material = new T.MeshStandardMaterial({name:'pave_WEB'});
  paving(material);
  material.onBeforeCompile = shader => { filterSun(shader); damp(shader); puddles(shader); };
  for (const name of ['CTX_FORECOURT','CTX_POOLTERRACE']) {
    const pad = HV.site.getObjectByName(name);
    pavingUV(pad);
    pad.material = material;
  }
}
