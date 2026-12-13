// 兼容建模器、可视化模块与现有浏览器验收工具的公开入口。
interface Window {
  HV: any;
  HVExport: any;
  THREE: any;
  HVLightmap: any;
  HV_META: any;
  HV_GLB_B64: string;
  HVSiteData: string;
}
declare const HV: Window['HV'];
declare const THREE: Window['THREE'];
