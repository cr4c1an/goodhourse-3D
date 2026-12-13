import './engine';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import './materials';
import './lib.props';
import './spatial-fixes';
import './rooms';
import './furniture';
import './house';
import './detail';
import { exportHouse } from './export';
import './validation';

window.THREE.GLTFExporter = GLTFExporter;
if (new URLSearchParams(location.search).has('baseline')) window.HV.SPATIAL_FIXES = {};
exportHouse();
