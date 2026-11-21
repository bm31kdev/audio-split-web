import {
  Box3, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Shape, Vector3,
} from '../vendor/three/three.module.min.js';

const ease = value => {
  const fraction = Math.max(0, Math.min(1, value));
  return fraction * fraction * (3 - 2 * fraction);
};

export function assembleClassicAirPods(source) {
  const left = source.getObjectByName('AirPod_L_3');
  const right = source.getObjectByName('AirPod_R_2');
  const base = source.getObjectByName('WhiteCaseDownSide_4');
  const lid = source.getObjectByName('WhiteCaseUpperSide_5');
  if (!left || !right || !base || !lid) throw new Error('The classic AirPods asset is missing articulated parts.');

  source.updateMatrixWorld(true);
  const bodyMesh = base.getObjectByName('Object_15');
  const lidMesh = lid.getObjectByName('Object_17');
  bodyMesh.geometry.computeBoundingBox();
  lidMesh.geometry.computeBoundingBox();
  const bodyBounds = bodyMesh.geometry.boundingBox, lidBounds = lidMesh.geometry.boundingBox;
  const bodySize = bodyBounds.getSize(new Vector3()), lidSize = lidBounds.getSize(new Vector3());
  const baseCenter = new Box3().setFromObject(bodyMesh).getCenter(new Vector3());
  const bodyOrigin = bodyBounds.getCenter(new Vector3()), lidOrigin = lidBounds.getCenter(new Vector3());
  const kit = new Group();
  const hinge = new Group();
  // The artist posed the case partially open. Seat the original lid on the
  // top rim in case coordinates before hinging it along the rear edge.
  const rimHeight = bodyBounds.max.z * 0.72;
  hinge.position.set(0, bodyBounds.max.y, rimHeight);
  lid.rotation.set(Math.PI / 2, 0, 0);
  lid.scale.set(bodySize.x * 0.99 / lidSize.x, bodySize.z * 0.33 / lidSize.y, bodySize.y * 0.96 / lidSize.z);
  lid.position.set(
    bodyOrigin.x - lidOrigin.x * lid.scale.x,
    bodyOrigin.y + lidOrigin.z * lid.scale.z,
    rimHeight + 0.0198 * lid.scale.y,
  ).sub(hinge.position);
  hinge.add(lid);
  base.add(hinge);
  for (const part of [base, left, right]) kit.attach(part);
  const seated = [left.position.clone(), right.position.clone()];
  const assembly = new Group();
  const scale = 0.40;
  kit.position.copy(baseCenter).multiplyScalar(-1);
  kit.position.y -= 0.55;
  assembly.add(kit);
  assembly.scale.setScalar(scale);

  function pose(progress) {
    const opening = ease(progress / 0.73);
    const lift = ease((progress - 0.30) / 0.70);
    hinge.rotation.x = -1.88 * opening;
    assembly.position.y = -0.26 * opening;
    for (const [index, bud] of [left, right].entries()) {
      bud.visible = opening > 0.20;
      bud.position.copy(seated[index]);
      bud.position.y += lift * 1.3;
      bud.position.x += (index === 0 ? 1 : -1) * lift * 0.14;
      bud.position.z += lift * 0.15;
    }
  }
  pose(0);
  return { assembly, pose, zoom: progress => 1 - 0.18 * progress };
}

function smartCaseShape() {
  const shape = new Shape();
  shape.moveTo(-0.86, -0.32);
  shape.bezierCurveTo(-0.84, -0.13, -0.66, -0.10, -0.48, -0.09);
  shape.bezierCurveTo(-0.26, -0.09, -0.17, -0.16, -0.11, -0.23);
  shape.quadraticCurveTo(0, -0.32, 0.11, -0.23);
  shape.bezierCurveTo(0.17, -0.16, 0.26, -0.09, 0.48, -0.09);
  shape.bezierCurveTo(0.66, -0.10, 0.84, -0.13, 0.86, -0.32);
  shape.bezierCurveTo(0.92, -0.48, 0.89, -0.71, 0.76, -0.82);
  shape.bezierCurveTo(0.55, -0.98, 0.30, -0.98, 0.11, -0.85);
  shape.quadraticCurveTo(0, -0.78, -0.11, -0.85);
  shape.bezierCurveTo(-0.30, -0.98, -0.55, -0.98, -0.76, -0.82);
  shape.bezierCurveTo(-0.89, -0.71, -0.92, -0.48, -0.86, -0.32);
  return shape;
}

function smartCaseFlap() {
  const shape = new Shape();
  shape.moveTo(-0.65, 0);
  shape.quadraticCurveTo(0, 0.13, 0.65, 0);
  shape.bezierCurveTo(0.67, -0.22, 0.46, -0.34, 0.20, -0.33);
  shape.quadraticCurveTo(0, -0.38, -0.20, -0.33);
  shape.bezierCurveTo(-0.46, -0.34, -0.67, -0.22, -0.65, 0);
  return shape;
}

function makeSmartCase() {
  // The accessory is original geometry based on the Smart Case silhouette.
  const sleeve = new Group();
  const flap = new Group();
  const skin = new MeshStandardMaterial({ color: 0x4f5962, roughness: 0.66 });
  const inside = new MeshStandardMaterial({ color: 0x333a43, roughness: 0.85 });
  const options = { depth: 0.036, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.017, bevelSegments: 3, curveSegments: 16 };
  const shell = new ExtrudeGeometry(smartCaseShape(), options);
  for (const side of [-1, 1]) {
    const wall = new Mesh(shell, side === 1 ? skin : inside);
    wall.position.z = side * 0.35;
    sleeve.add(wall);
  }
  const overlap = new Mesh(new ExtrudeGeometry(smartCaseFlap(), options), skin);
  overlap.position.z = 0.025;
  flap.position.set(0, -0.095, 0.35);
  flap.add(overlap);
  sleeve.add(flap);
  return { sleeve, flap };
}

export function assembleAirPodsMax(source) {
  const headset = new Group();
  const center = new Box3().setFromObject(source).getCenter(new Vector3());
  source.position.sub(center);
  headset.add(source);
  headset.scale.setScalar(9.3);
  const assembly = new Group();
  const { sleeve, flap } = makeSmartCase();
  assembly.add(sleeve, headset);

  function pose(progress) {
    const opening = ease(progress / 0.45);
    const release = ease((progress - 0.23) / 0.77);
    flap.rotation.x = -1.95 * opening;
    sleeve.position.set(0, -0.57 * release, -0.44 * release);
    sleeve.rotation.x = -0.26 * release;
    headset.position.y = release * 0.40;
    headset.rotation.y = 0.21 * release;
  }
  pose(0);
  return { assembly, pose, zoom: progress => 1 - 0.15 * progress };
}
