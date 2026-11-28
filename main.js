import * as THREE from "three";

const palette = {
  sky: 0x9cc9ee,
  ground: 0x6fae5a,
  library: 0xb5654a,
  science: 0x8f9aa8,
  student: 0x6c8fb5,
  tower: 0xd9b44a,
  clock: 0xf4f1e8,
};
// ----------------------------------------------------------------------------
// 1. Renderer: draws the scene into a <canvas> inside #app
// ----------------------------------------------------------------------------

const app = document.getElementById("app");
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
app.appendChild(renderer.domElement);

// ----------------------------------------------------------------------------
// 2. Scene: the container for everything we want to draw
// ----------------------------------------------------------------------------

const scene = new THREE.Scene();
scene.background = new THREE.Color(palette.sky); // sky blue

// ----------------------------------------------------------------------------
// 3. Lights: without lights, lit materials render black
// ----------------------------------------------------------------------------

scene.add(new THREE.AmbientLight(0xffffff, 0.65));
const sun = new THREE.DirectionalLight(0xffffff, 0.85);
sun.position.set(30, 60, 40);
scene.add(sun);

// ----------------------------------------------------------------------------
// 4. Ground (a flat plane, rotated to lie in the x-z plane)
// ----------------------------------------------------------------------------

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(220, 220).rotateX(-Math.PI / 2),
  new THREE.MeshLambertMaterial({ color: palette.ground })
);
scene.add(ground);

// ----------------------------------------------------------------------------
// 5. Buildings: simple boxes standing on the ground
// ----------------------------------------------------------------------------

function addBuilding(w, h, d, x, z, color) {
  const building = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({ color })
  );
  building.position.set(x, h / 2, z); // boxes are centered, so lift by half the height
  scene.add(building);
}
addBuilding(16, 11, 11, -20, -12, palette.library); // Library
addBuilding(18, 15, 11, 20, -22, palette.science); // Science Hall
addBuilding(22, 6, 13, 24, 4, palette.student); // Student Center

// 5b. Landmark: a clock tower, plus a marker point we will track through the pipeline
addBuilding(5, 30, 5, 0, -34, palette.tower); // Clock tower
const LANDMARK = new THREE.Vector3(0, 23, -31); // the clock face, in WORLD coordinates
const clockFace = new THREE.Mesh(
  new THREE.SphereGeometry(2, 24, 16),
  new THREE.MeshLambertMaterial({ color: palette.clock })
);
clockFace.position.copy(LANDMARK);
scene.add(clockFace);

// ----------------------------------------------------------------------------
// 6. Camera pose: WHERE we stand (x, y, z) and WHERE we look (yaw, pitch)
// ----------------------------------------------------------------------------

const state = { x: 0, y: 3, z: 38, yaw: 0, pitch: 0 }; // angles in radians
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 200);
camera.up.set(0, 1, 0); // "up" is world +y, so the horizon stays level (no roll)

const dir = new THREE.Vector3();    // the viewing direction, rebuilt every frame
const target = new THREE.Vector3(); // the point we aim at: position + direction

// ----------------------------------------------------------------------------
// 7. Keyboard: remember which keys are currently held down
// ----------------------------------------------------------------------------

const keys = new Set();
window.addEventListener("keydown", (e) => keys.add(e.code));
window.addEventListener("keyup", (e) => keys.delete(e.code));

const SPEED = 12; // world units per second
let last = performance.now();

function update(dt) {
  // Forward and right on the ground, rotated by yaw (so W goes where you look)
  const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
  const rx = Math.cos(state.yaw),  rz = -Math.sin(state.yaw);

  if (keys.has("KeyW")) { state.x += fx * SPEED * dt; state.z += fz * SPEED * dt; }
  if (keys.has("KeyS")) { state.x -= fx * SPEED * dt; state.z -= fz * SPEED * dt; }
  if (keys.has("KeyD")) { state.x += rx * SPEED * dt; state.z += rz * SPEED * dt; }
  if (keys.has("KeyA")) { state.x -= rx * SPEED * dt; state.z -= rz * SPEED * dt; }
  state.x = THREE.MathUtils.clamp(state.x, -100, 100);
  state.z = THREE.MathUtils.clamp(state.z, -100, 100);

  camera.position.set(state.x, state.y, state.z);

  // Viewing direction from the two angles (spherical coordinates)
  const cp = Math.cos(state.pitch);
  dir.set(-Math.sin(state.yaw) * cp, Math.sin(state.pitch), -Math.cos(state.yaw) * cp);
  target.copy(camera.position).add(dir);
  camera.lookAt(target); // builds the camera's rotation from eye, target and up
}

// HUD: show the camera pose and the landmark's position in two coordinate systems
const hud = document.getElementById("hud");
const inCam = new THREE.Vector3(); // the landmark expressed in CAMERA coordinates
const n = (v) => v.toFixed(1).padStart(6);
const wrapDeg = (rad) => ((THREE.MathUtils.radToDeg(rad) % 360) + 360) % 360;

function updateHud() {
  camera.updateMatrixWorld(); // refreshes camera.matrixWorldInverse (the view matrix)
  inCam.copy(LANDMARK).applyMatrix4(camera.matrixWorldInverse); // world -> camera

  // Is the point inside the viewing pyramid? Compare against the half-height/width at its depth.
  const depth = -inCam.z; // the camera looks down -z, so "ahead" is negative z
  const halfH = depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const halfW = halfH * camera.aspect;
  const visible =
    depth > camera.near && depth < camera.far &&
    Math.abs(inCam.x) <= halfW && Math.abs(inCam.y) <= halfH;

  hud.textContent = [
    "CAMERA (world space)",
    `  position  x${n(state.x)} y${n(state.y)} z${n(state.z)}`,
    `  yaw ${wrapDeg(state.yaw).toFixed(0)}°   pitch ${THREE.MathUtils.radToDeg(state.pitch).toFixed(0)}°`,
    `  looking   (${dir.x.toFixed(2)}, ${dir.y.toFixed(2)}, ${dir.z.toFixed(2)})`,
    "CLOCK FACE (landmark)",
    `  world     x${n(LANDMARK.x)} y${n(LANDMARK.y)} z${n(LANDMARK.z)}`,
    `  camera    x${n(inCam.x)} y${n(inCam.y)} z${n(inCam.z)}`,
    "            (x right, y up, -z ahead)",
    `  in view   ${visible ? "YES" : "NO"}`,
  ].join("\n");
}

// ----------------------------------------------------------------------------
// 8. Render loop
// ----------------------------------------------------------------------------

function animate(now) {
  const dt = (now - last) / 1000; // seconds since last frame
  last = now;
  update(dt);
    update(dt);
  updateHud();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);

window.addEventListener("resize", () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

// Drag-to-look: dragging the mouse changes yaw (left/right) and pitch (up/down)
const LOOK_SPEED = 0.005; // radians per pixel dragged
const MAX_PITCH = 1.4;    // about 80 degrees; never exactly straight up or down
let dragging = false;

renderer.domElement.addEventListener("pointerdown", (e) => {
  dragging = true;
  renderer.domElement.setPointerCapture(e.pointerId); // keep tracking outside the canvas
});
renderer.domElement.addEventListener("pointerup", () => { dragging = false; });
renderer.domElement.addEventListener("pointermove", (e) => {
  if (!dragging) return;
  state.yaw -= e.movementX * LOOK_SPEED;   // drag right, look right
  state.pitch -= e.movementY * LOOK_SPEED; // drag up, look up
  state.pitch = THREE.MathUtils.clamp(state.pitch, -MAX_PITCH, MAX_PITCH);
});
