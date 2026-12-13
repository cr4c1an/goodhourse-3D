import * as T from 'three';

// 周期噪声在 CPU 生成一次，着色器每像素只查一次纹理。用模拟时间定位云层，回拨时天空可复现。
function clouds() {
  const n = 256, field = new Float32Array(n * n);
  let seed = 721;
  const smooth = (t: number) => t * t * (3 - 2 * t);
  for (let size = 4, gain = .52; size <= 128; size *= 2, gain *= .51) {
    const knots = Float32Array.from({ length: size * size }, () => (seed = seed * 16807 % 2147483647) / 2147483647);
    const at = (x: number, y: number) => knots[(y % size) * size + (x % size)];
    for (let i = 0; i < field.length; i++) {
      const u = i % n * size / n, v = Math.floor(i / n) * size / n;
      const x = Math.floor(u), y = Math.floor(v), f = smooth(u - x);
      const a = T.MathUtils.lerp(at(x, y), at(x+1, y), f);
      const b = T.MathUtils.lerp(at(x, y+1), at(x+1, y+1), f);
      field[i] += gain * T.MathUtils.lerp(a, b, smooth(v - y));
    }
  }
  const data = new Uint8Array(n * n * 4);
  field.forEach((v,i) => data[4*i] = Math.min(255, 255*v));
  const tex = new T.DataTexture(data,n,n);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.generateMipmaps = tex.needsUpdate = true;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  return tex;
}

export function atmosphere() {
  const color = () => ({value: new T.Color()});
  const uniforms = {
    topColor: color(), midColor: color(), botColor: color(), sunColor: color(),
    sunDir: {value: new T.Vector3()}, sunPower: {value: 0}, cloudAtlas: {value: clouds()},
    hour: {value: 12}, rain: {value: 0}, daylight: {value: 1}
  };
  const sky = new T.Mesh(new T.SphereGeometry(180,32,20), new T.ShaderMaterial({
    uniforms, side:T.BackSide, depthWrite:false,
    vertexShader: `
      varying vec3 ray;
      void main(){
        ray = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position,1.);
      }`,
    fragmentShader: `
      uniform vec3 topColor, midColor, botColor, sunColor, sunDir;
      uniform float sunPower, hour, rain, daylight;
      uniform sampler2D cloudAtlas;
      varying vec3 ray;
      void main() {
        vec3 view = normalize(ray);
        float h = max(view.y, 0.);
        vec3 col = mix(botColor, midColor, smoothstep(0., .25, h));
        col = mix(col, topColor, smoothstep(.22, .88, h));
        float d = max(dot(view, sunDir), 0.);
        vec2 uv = .13 * view.xz / (.095 + h) + vec2(.037,.008) * hour;
        float noise = texture2D(cloudAtlas,uv).r;
        float cover = smoothstep(.46 - .24 * rain,.71 - .24 * rain,noise) * smoothstep(.005,.14,h);
        vec3 cloud = mix(.65 * midColor, mix(vec3(1.),sunColor,.56), daylight);
        cloud *= 1. - .42 * rain;
        col = mix(col,cloud,cover * (.38 + .32 * rain));
        float glare = .12 * pow(d, 6.) + .48 * pow(d,65.) + 1.5 * smoothstep(.99988,.99997,d);
        gl_FragColor = vec4(col + sunColor * glare * sunPower * (1. - .82 * cover),1.);
        #include <encodings_fragment>
      }`
  }));
  // 先写房屋和地景的深度，再给仍可见的天空像素计算云层与太阳。
  sky.renderOrder = 1000;
  sky.frustumCulled = false;
  const starGeo = new T.BufferGeometry();
  const points = new Float32Array(700 * 3);
  for (let i = 0; i < 700; i++) {
    const h = .1 + i / 780, r = Math.sqrt(1 - h*h);
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    points.set([150*r*Math.cos(angle),150*h,150*r*Math.sin(angle)], i*3);
  }
  starGeo.setAttribute('position',new T.BufferAttribute(points,3));
  const stars = new T.Points(starGeo, new T.PointsMaterial({color:0xdce8ff,size:.58,transparent:true,opacity:0,depthWrite:false,fog:false}));
  stars.frustumCulled = false;
  return { sky, stars, skyUniforms: uniforms };
}
