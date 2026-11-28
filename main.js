import * as THREE from "three";

const palette = {
  sky: 0x9cc9ee,
  ground: 0x6fae5a,
  library: 0xb5654a,
  science: 0x8f9aa8,
  student: 0x6c8fb5,
};

// 1. Renderer: draws the scene into a <canvas> inside #app
const app = document.getElementById("app");
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
app.appendChild(renderer.domElement);

// 2. Scene: the container for everything we want to draw
const scene = new THREE.Scene();
scene.background = new THREE.Color(palette.sky); // sky blue

// 3. Lights: without lights, lit materials render black
scene.add(new THREE.AmbientLight(0xffffff, 0.65));
const sun = new THREE.DirectionalLight(0xffffff, 0.85);
sun.position.set(30, 60, 40);
scene.add(sun);

// 4. Ground (a flat plane, rotated to lie in the x-z plane)
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(220, 220).rotateX(-Math.PI / 2),
  new THREE.MeshLambertMaterial({ color: palette.ground })
);
scene.add(ground);

// 5. Buildings: simple boxes standing on the ground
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

// 6. Camera position: the "where am I standing" part of the view
const state = { x: 0, y: 3, z: 38 }; // world coordinates; y is height (eye level)
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 200);
// No lookAt() and no rotation: a new camera looks down the -z axis by default,
// so for now we only change WHERE it is, never WHERE IT POINTS.

// 7. Keyboard: remember which keys are currently held down
const keys = new Set();
window.addEventListener("keydown", (e) => keys.add(e.code));
window.addEventListener("keyup", (e) => keys.delete(e.code));

const SPEED = 12; // world units per second
let last = performance.now();

function update(dt) {
  if (keys.has("KeyW")) state.z -= SPEED * dt; // forward = toward -z
  if (keys.has("KeyS")) state.z += SPEED * dt; // back
  if (keys.has("KeyA")) state.x -= SPEED * dt; // left
  if (keys.has("KeyD")) state.x += SPEED * dt; // right
  state.x = THREE.MathUtils.clamp(state.x, -100, 100); // stay on the ground
  state.z = THREE.MathUtils.clamp(state.z, -100, 100);
  camera.position.set(state.x, state.y, state.z);
}

// 8. Render loop
function animate(now) {
  const dt = (now - last) / 1000; // seconds since last frame
  last = now;
  update(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);

window.addEventListener("resize", () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});