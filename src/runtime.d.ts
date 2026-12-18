// 兼容建模器、可视化模块与现有浏览器验收工具的公开入口。
interface Window {
  HV: any;
  HVExport: any;
  THREE: any;
  HVLightmap: any;
  HVBounce: { sun:string, chroma:string, directions?:Record<string,string> };
  HVReflections: string;
  HV_META: any;
  HV_GLB_B64: string;
  HVSiteData: string;
}
// 通过入口装配的业务模块使用同一份接口。保留旧插件及浏览器验收脚本的扩展点。
interface HousingRuntime {
  [key: string]: any;
  sim: Simulation & { loadScenario(id: string, continuous?: boolean): void; resetScenario(): void };
  spatial: SpatialWorld;
  inspector: ReturnType<typeof import('./inspector').inspector>;
  benchmark: ReturnType<typeof import('./benchmark').benchmark>;
  interior: import('three').Group;
  contactShadows: import('three').InstancedMesh[];
  guide: ReturnType<typeof import('./tour').tour>;
  pump: ReturnType<typeof import('./service').pump>;
  planar?: ReturnType<typeof import('./planar').createPlanar>;
  pv: ReturnType<typeof import('./photovoltaic').photovoltaic>;
  advance(dt: number): void;
  layers: { roof: boolean; cut: boolean; f2: boolean; labels: boolean };
  flyTo(p: number[], target: number[], duration?: number, fov?: number, complete?: () => void): void;
}
declare const HV: HousingRuntime;
declare const THREE: Window['THREE'];
