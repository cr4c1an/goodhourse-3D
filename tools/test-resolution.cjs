// 固定帧间隔检查分辨率调整，不依赖 GPU 或实际刷新率。
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { runInNewContext } = require('node:vm');
const { transformSync } = require('esbuild');
const T = require('three');
const { ROOT } = require('./project');
const { code } = transformSync(fs.readFileSync(ROOT + '/src/performance.ts', 'utf8'), { loader: 'ts' });

class Renderer {
  domElement = {};
  shadowMap = {};
  getContext() { return { getExtension() {}, getContextAttributes: () => ({ antialias: true }) }; }
  setDrawingBufferSize(w, h, s) {
    this.domElement = { width: Math.floor(w * s), height: Math.floor(h * s) };
  }
}

function view(search, devicePixelRatio = 1) {
  const HV = { app: { sun: new T.DirectionalLight() }, trees: [] };
  const camera = new T.PerspectiveCamera();
  let now = 1;
  runInNewContext(code, {
    window: { HV, addEventListener() {} }, THREE: { ...T, WebGLRenderer: Renderer },
    document: { body: { dataset: {} }, getElementById: () => ({}), addEventListener() {} },
    location: { search }, URLSearchParams, innerWidth: 1920, innerHeight: 1080, devicePixelRatio,
    performance: { now: () => now }
  });
  const renderer = HV.perf.configure({});
  return function frames(n, dt) {
    for (let i = 0; i < n; i++) {
      now += typeof dt === 'number' ? dt : dt(i);
      camera.position.x += .02;
      HV.perf.frame(camera);
      const { width, height } = renderer.domElement;
      assert.ok(width * height <= HV.quality.pixels);
    }
    return renderer.domElement.width;
  };
}

const ultra = view('?quality=ultra');
assert.equal(ultra(210, 16.667), 2112);
assert.equal(ultra(210, 16.667), 2400);
assert.equal(ultra(65, 33.333), 1920);
assert.equal(ultra(225, 16.667), 1920);
assert.equal(ultra(420, 16.667), 2112);
assert.equal(view('?quality=ultra')(440, i => i % 10 ? 16.667 : 33.333), 1920);
assert.equal(view('?quality=ultra&adaptive=0')(440, 16.667), 1920);
assert.equal(view('?quality=ultra', 2)(440, 16.667), 2560);
const high = view('?quality=high');
assert.equal(high(160, 16.667), 1920);
assert.equal(high(180, 33.333), 1536);
console.log('通过 · 移动分辨率、超采样、慢帧回退、冷却时间和高 DPI 像素上限');
