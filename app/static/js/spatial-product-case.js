import {
  ACESFilmicToneMapping, DirectionalLight, Group, PerspectiveCamera, PMREMGenerator, Scene, Spherical, WebGLRenderer,
} from '../vendor/three/three.module.min.js';
import { OrbitControls } from '../vendor/three/controls/OrbitControls.js';
import { RoomEnvironment } from '../vendor/three/environments/RoomEnvironment.js';
import { GLTFLoader } from '../vendor/three/loaders/GLTFLoader.js';
import { assembleAirPodsMax, assembleClassicAirPods } from './spatial-product-accessories.js?v=1.7.11';

const models = {
  'airpods-pro': ['airpods-pro-case', assembleAirPodsCase],
  'airpods': ['airpods-classic-case', assembleClassicAirPods],
  'airpods-max': ['airpods-max-model', assembleAirPodsMax],
};
const clamp01 = value => Math.max(0, Math.min(1, value));
const ease = value => value * value * (3 - 2 * value);

export function assembleAirPodsCase(source) {
  // IDs from the sourced GLB. The original scene separates the left and
  // right buds, the fully open lid and the case base into four named groups.
  const names = ['fNpkgPFmeVvJVAQ_0', 'FWHBTSSxbtgDPIo_1', 'kTlQEITNLRkfxvh_2', 'tUywIlcmZdgKZwy_3'];
  const parts = names.map(name => source.getObjectByName(name));
  if (parts.some(part => !part)) throw new Error('The AirPods asset is missing articulated parts.');
  const [left, right, lid, base] = parts;
  const assembly = new Group();
  assembly.rotation.x = Math.PI / 2;
  assembly.scale.setScalar(0.29);
  assembly.position.y = -0.20;
  for (const part of parts) {
    part.position.set(0, 0, 0);
    part.scale.setScalar(1);
  }
  const hinge = new Group();
  // The charging hinge runs along the case's X axis.
  hinge.position.set(0, -0.994, -0.129);
  lid.position.copy(hinge.position).multiplyScalar(-1);
  hinge.add(lid);
  assembly.add(base, hinge, left, right);

  function pose(progress) {
    const opening = ease(clamp01(progress / 0.74));
    const lift = ease(clamp01((progress - 0.27) / 0.73));
    hinge.rotation.x = (1 - opening) * 115 * Math.PI / 180;
    for (const [index, bud] of [left, right].entries()) {
      const side = index === 0 ? 1 : -1;
      bud.visible = opening > 0.18;
      bud.scale.setScalar(0.90 + lift * 0.10);
      bud.position.set(side * lift * 0.21, -0.25 + lift * 0.28, 3.55 - lift * 2.70);
      bud.rotation.y = side * lift * 0.14;
    }
  }

  pose(0);
  return { assembly, pose };
}

export function createAirPodsCaseViewer(canvas, requestDraw) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  const scene = new Scene();
  const studio = new RoomEnvironment();
  const reflections = new PMREMGenerator(renderer);
  scene.environment = reflections.fromScene(studio, 0.04).texture;
  studio.dispose();
  reflections.dispose();
  const key = new DirectionalLight(0xffffff, 1.35);
  key.position.set(-3, 4, 4);
  scene.add(key);
  const camera = new PerspectiveCamera(34, 1, 0.05, 30);
  camera.position.set(1.8, 1.24, 4.0);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0.08, 0);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.autoRotateSpeed = 2.15;
  controls.minPolarAngle = 0.28;
  controls.maxPolarAngle = Math.PI - 0.22;
  controls.update();
  controls.addEventListener('change', requestDraw);

  const loader = new GLTFLoader();
  const cache = new Map();
  let rig, open = false, progress = 0, viewportWidth = 0, viewportHeight = 0;
  return {
    async prepare(family) {
      if (!cache.has(family)) {
        const [folder, assemble] = models[family];
        const request = loader.loadAsync(`/static/images/spatial/${folder}/scene.gltf`)
          .then(({ scene: model }) => assemble(model))
          .catch(error => { cache.delete(family); throw error; });
        cache.set(family, request);
      }
      return cache.get(family);
    },
    show(nextRig) {
      if (rig) scene.remove(rig.assembly);
      rig = nextRig;
      open = false;
      progress = 0;
      rig.pose(0);
      scene.add(rig.assembly);
    },
    setOpen(value) { open = value; },
    orbit(x, y) {
      const direction = new Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      direction.theta += x;
      direction.phi = Math.max(controls.minPolarAngle, Math.min(controls.maxPolarAngle, direction.phi + y));
      camera.position.setFromSpherical(direction).add(controls.target);
      controls.update();
    },
    draw(elapsed, animate) {
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      if (width !== viewportWidth || height !== viewportHeight) {
        viewportWidth = width;
        viewportHeight = height;
        camera.aspect = width / height;
        camera.fov = camera.aspect < 1 ? 37 / Math.max(0.76, camera.aspect) : 34;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height, false);
      }
      const target = open ? 1 : 0;
      const step = elapsed / 1.35;
      progress = animate ? progress + Math.sign(target - progress) * Math.min(step, Math.abs(target - progress)) : target;
      rig?.pose(progress);
      const zoom = rig?.zoom?.(progress) ?? 1;
      if (zoom !== camera.zoom) {
        camera.zoom = zoom;
        camera.updateProjectionMatrix();
      }
      controls.autoRotate = controls.enableDamping = animate;
      controls.update(elapsed);
      renderer.render(scene, camera);
    },
  };
}
