import * as Three from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// 建模、展示与浏览器检查工具共用同一个 Three 实例。
window.THREE = { ...Three, RoomEnvironment };
window.HV = {};
