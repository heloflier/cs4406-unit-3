import * as THREE from "three";

const palette = {
  sky: 0x9cc9ee,
  ground: 0x6fae5a,
  library: 0xb5654a,
  science: 0x8f9aa8,
  student: 0x6c8fb5,
  tower: 0xd9b44a,
  clock: 0xf4f1e8,
  pad: 0x4a4f57,
  pole: 0xe8833a,
  windsock: 0xf26b21,
  padMark: 0xffffff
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
const LANDMARK = new THREE.Vector3(0, 23, -31.45); // centre of the clock face, 0.05 in front of the wall
const clockFace = new THREE.Mesh(
  new THREE.CircleGeometry(2.5, 32), // a flat disc, facing +z like the tower's front wall
  new THREE.MeshLambertMaterial({ color: palette.clock })
);
clockFace.position.copy(LANDMARK);
scene.add(clockFace);

// 5c. Heliport: a pad plus two rows of IDENTICAL approach-light poles leading to it
const pad = new THREE.Mesh(
  new THREE.CircleGeometry(6, 48).rotateX(-Math.PI / 2), // a disc lying flat
  new THREE.MeshLambertMaterial({ color: palette.pad })
);
const PAD_Y = 0.05;
pad.position.set(0, PAD_Y, 8); // lifted a hair so it doesn't fight with the ground
scene.add(pad);
// The "H" painted on the pad: three flat rectangles in EXACTLY the same plane as the pad.
// Two surfaces at the same depth is a tie the depth buffer cannot settle (z-fighting).
const markMat = new THREE.MeshLambertMaterial({ color: palette.padMark });
const markings = [
  [0.8, 5.0, -1.6, 8], // left bar:  width, length, x, z
  [0.8, 5.0,  1.6, 8], // right bar
  [3.2, 0.8,  0.0, 8], // crossbar
].map(([w, l, x, z]) => {
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), markMat);
  bar.position.set(x, PAD_Y, z);
  scene.add(bar);
  return bar;
});
let liftMarkings = false; // press F to lift the H 0.05 above the pad

const poleGeo = new THREE.CylinderGeometry(0.25, 0.25, 3, 12);
const poleMat = new THREE.MeshLambertMaterial({ color: palette.pole });
const columns = []; // kept in a list so we can measure them later
const LANE = 10;       // sideways distance from the centerline; the pad radius is 6, so rows sit well clear
const FIRST_POLE = 22; // the pad's edge is at z = 14, so the first column is 8 units beyond it
for (let z = FIRST_POLE; z <= 34; z += 3) {
  for (const x of [-LANE, LANE]) {
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(x, 1.5, z); // cylinders are centred, so lift by half the height
    scene.add(pole);
    columns.push(pole);
  }
}
const rightRow = columns.filter((c) => c.position.x > 0); // the row we report on

// 5d. Windsock: its own mast beside the pad, so the approach lights stay identical
const WIND_YAW = Math.PI / 4; // the direction the wind blows TOWARD (turn about the vertical axis)

const windsockMast = new THREE.Mesh(
  new THREE.CylinderGeometry(0.15, 0.15, 7, 10),
  new THREE.MeshLambertMaterial({ color: palette.pole })
);
windsockMast.position.set(9, 3.5, 12);
scene.add(windsockMast);

const windsock = new THREE.Mesh(
  // wide end 0.9, narrow end 0.35, open at both ends; laid on its side along +x,
  // shifted so the wide end sits at the mast and the narrow end points downwind
  new THREE.CylinderGeometry(0.35, 0.9, 4, 16, 1, true).rotateZ(-Math.PI / 2).translate(2, 0, 0),
  new THREE.MeshLambertMaterial({ color: palette.windsock, side: THREE.DoubleSide }) // see inside the tube
);
windsock.position.set(9, 6.6, 12); // near the top of the mast
windsock.rotation.y = WIND_YAW;
scene.add(windsock);

// ----------------------------------------------------------------------------
// 6. Camera pose: WHERE we stand (x, y, z) and WHERE we look (yaw, pitch)
// ----------------------------------------------------------------------------

const state = { x: 0, y: 3, z: 38, yaw: 0, pitch: 0 }; // angles in radians
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 200);
camera.up.set(0, 1, 0); // "up" is world +y, so the horizon stays level (no roll)
// Second camera: same pose, different projection (a box instead of a pyramid)
const ORTHO_SIZE = 20; // half the visible height, in world units
const orthoCamera = new THREE.OrthographicCamera(
  -ORTHO_SIZE * camera.aspect, ORTHO_SIZE * camera.aspect, ORTHO_SIZE, -ORTHO_SIZE, -100, 200
);
orthoCamera.up.set(0, 1, 0);
const cameras = [camera, orthoCamera];
let usePerspective = true; // press P to toggle
// Minimap: a top-down orthographic camera, drawn into a small second viewport
const MAP_SIZE = 220, MAP_MARGIN = 12; // pixels
const MAP_HALF = 60; // the minimap shows 120 x 120 world units
const mapCamera = new THREE.OrthographicCamera(-MAP_HALF, MAP_HALF, MAP_HALF, -MAP_HALF, 0.1, 300);
mapCamera.position.set(0, 150, 0);
mapCamera.up.set(0, 0, -1); // so "north" (-z) points up on the map
mapCamera.lookAt(0, 0, 0);
mapCamera.layers.enable(1); // the minimap can also see layer 1

// The main camera's frustum, drawn as lines. Layer 1 keeps it out of the main view.
const frustumHelper = new THREE.CameraHelper(camera);
frustumHelper.layers.set(1);
scene.add(frustumHelper);

const mapFrame = document.createElement("div"); // the border from style.css
mapFrame.id = "mapframe";
document.body.appendChild(mapFrame);

let trisDrawn = 0; // triangles the main view actually drew last frame
let trisTotal = 0; // triangles in the whole scene
scene.traverse((o) => {
  if (o.isMesh) {
    const g = o.geometry;
    trisTotal += (g.index ? g.index.count : g.attributes.position.count) / 3;
  }
});

// Depth view: paint each pixel by its distance from the camera instead of its color
let depthView = false; // press V to toggle
const depthMaterial = new THREE.ShaderMaterial({
  uniforms: { uNear: { value: 0.1 }, uFar: { value: 200 } },
  vertexShader: `
    varying float vDepth;
    void main() {
      vec4 viewPos = modelViewMatrix * vec4(position, 1.0); // the vertex in camera space
      vDepth = -viewPos.z;                                   // distance ahead of the camera
      gl_Position = projectionMatrix * viewPos;
    }`,
  fragmentShader: `
    uniform float uNear;
    uniform float uFar;
    varying float vDepth;
    void main() {
      float d = clamp((vDepth - uNear) / (uFar - uNear), 0.0, 1.0); // 0 at near, 1 at far
      gl_FragColor = vec4(vec3(1.0 - sqrt(d)), 1.0);                // white = near, black = far
    }`,
  side: THREE.DoubleSide, // so the open windsock tube doesn't get holes
});
const skyBackground = scene.background;
const depthBackground = new THREE.Color(0x000000); // black = infinitely far

// Depth test: the depth buffer decides which surface is in front, pixel by pixel. T switches it off.
let depthTestOn = true;
const meshes = [];
const materialSet = new Set([depthMaterial]); // every material, so we can flip them all at once
scene.traverse((o) => {
  if (o.isMesh) {
    meshes.push(o);
    materialSet.add(o.material);
  }
});
function setDepthTest(on) {
  for (const m of materialSet) m.depthTest = on;
}

const dir = new THREE.Vector3();    // the viewing direction, rebuilt every frame
const target = new THREE.Vector3(); // the point we aim at: position + direction

// ----------------------------------------------------------------------------
// 7. Keyboard: remember which keys are currently held down
// ----------------------------------------------------------------------------

const keys = new Set();
window.addEventListener("keydown", (e) => {
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === "KeyP") usePerspective = !usePerspective;
  if (e.code === "KeyV") depthView = !depthView;
  if (e.code === "KeyT") depthTestOn = !depthTestOn;
  if (e.code === "KeyF") liftMarkings = !liftMarkings;
});
window.addEventListener("keyup", (e) => keys.delete(e.code));

const SPEED = 12; // world units per second
let last = performance.now();

function update(dt) {
  const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
  const rx = Math.cos(state.yaw),  rz = -Math.sin(state.yaw);

  if (keys.has("KeyW")) { state.x += fx * SPEED * dt; state.z += fz * SPEED * dt; }
  if (keys.has("KeyS")) { state.x -= fx * SPEED * dt; state.z -= fz * SPEED * dt; }
  if (keys.has("KeyD")) { state.x += rx * SPEED * dt; state.z += rz * SPEED * dt; }
  if (keys.has("KeyA")) { state.x -= rx * SPEED * dt; state.z -= rz * SPEED * dt; }
  state.x = THREE.MathUtils.clamp(state.x, -100, 100);
  state.z = THREE.MathUtils.clamp(state.z, -100, 100);

  // Lens: X widens / zooms out, Z narrows / zooms in (held keys, per second)
  const lens = (keys.has("KeyX") ? 1 : 0) - (keys.has("KeyZ") ? 1 : 0);
  if (lens !== 0) {
    if (usePerspective) {
      camera.fov = THREE.MathUtils.clamp(camera.fov + lens * 40 * dt, 20, 110); // degrees
      camera.updateProjectionMatrix(); // the projection matrix must be rebuilt after changing fov
    } else {
      orthoCamera.zoom = THREE.MathUtils.clamp(orthoCamera.zoom * Math.exp(-lens * dt), 0.3, 4);
      orthoCamera.updateProjectionMatrix();
    }
  }

  // Clipping planes (perspective camera): 1/2 move the near plane, 3/4 move the far plane
  const dNear = (keys.has("Digit2") ? 1 : 0) - (keys.has("Digit1") ? 1 : 0);
  const dFar  = (keys.has("Digit4") ? 1 : 0) - (keys.has("Digit3") ? 1 : 0);
  if (usePerspective && (dNear !== 0 || dFar !== 0)) {
    camera.near = THREE.MathUtils.clamp(camera.near * Math.exp(dNear * 1.5 * dt), 0.1, 60);
    camera.far  = THREE.MathUtils.clamp(camera.far  * Math.exp(dFar  * 1.0 * dt), 20, 400);
    camera.far  = Math.max(camera.far, camera.near + 1); // far must stay beyond near
    camera.updateProjectionMatrix();
  }

  const cp = Math.cos(state.pitch);
  dir.set(-Math.sin(state.yaw) * cp, Math.sin(state.pitch), -Math.cos(state.yaw) * cp);
  target.set(state.x, state.y, state.z).add(dir);

  for (const cam of cameras) { // identical pose for both projections
    cam.position.set(state.x, state.y, state.z);
    cam.lookAt(target);
  }
}

// HUD: show the camera pose and the landmark's position in two coordinate systems
const hud = document.getElementById("hud");
const inCam = new THREE.Vector3(); // the landmark expressed in CAMERA coordinates
const n = (v) => v.toFixed(1).padStart(6);
const wrapDeg = (rad) => ((THREE.MathUtils.radToDeg(rad) % 360) + 360) % 360;
const ndc = new THREE.Vector3(); // the landmark in normalized device coordinates (-1..1)
const marker = document.createElement("div"); // a ring drawn where our math says the landmark is
marker.id = "marker";
document.body.appendChild(marker);

// Measure how wide each column looks on screen, using whichever camera is active
const edgeL = new THREE.Vector3(), edgeR = new THREE.Vector3();
const camRight = new THREE.Vector3(), inCamPole = new THREE.Vector3();
const COLUMN_RADIUS = 0.25; // the cylinder radius, so a column is 0.5 units wide

function columnReport(cam) {
  camRight.setFromMatrixColumn(cam.matrixWorld, 0); // the camera's own "right", in world space
  return rightRow.map((c) => {
    const z = c.position.z.toFixed(0).padStart(3);
    const depth = -inCamPole.copy(c.position).applyMatrix4(cam.matrixWorldInverse).z;
    if (depth <= 0) return `  z${z}   behind you`;
    // Project the column's left and right edges (world space) to normalized coordinates
    edgeL.copy(c.position).addScaledVector(camRight, -COLUMN_RADIUS).project(cam);
    edgeR.copy(c.position).addScaledVector(camRight, COLUMN_RADIUS).project(cam);
    const px = Math.abs(edgeR.x - edgeL.x) * 0.5 * window.innerWidth; // NDC spans 2 units = full width
    return `  z${z}   distance${depth.toFixed(1).padStart(6)}   width${px.toFixed(1).padStart(6)} px`;
  });
}

function updateHud() {
  const cam = usePerspective ? camera : orthoCamera;
  cam.updateMatrixWorld(); // refreshes cam.matrixWorldInverse (the view matrix)
  inCam.copy(LANDMARK).applyMatrix4(cam.matrixWorldInverse); // world -> camera

  const depth = -inCam.z; // the camera looks down -z, so "ahead" is negative z
  const halfH = usePerspective ? depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) : ORTHO_SIZE / orthoCamera.zoom;
  const halfW = halfH * camera.aspect;
  const nearLimit = usePerspective ? camera.near : orthoCamera.near;
  const farLimit  = usePerspective ? camera.far  : orthoCamera.far;
  const visible =
    depth > nearLimit && depth < farLimit &&
    Math.abs(inCam.x) <= halfW && Math.abs(inCam.y) <= halfH;

  // Viewport mapping: world -> camera -> clip -> NDC (-1..1) -> pixels
  ndc.copy(LANDMARK).project(cam); // view matrix, then projection matrix, then divide by w
  const W = window.innerWidth, H = window.innerHeight;
  const px = (ndc.x * 0.5 + 0.5) * W;       // -1..1 becomes 0..width
  const py = (1 - (ndc.y * 0.5 + 0.5)) * H; // -1..1 becomes height..0 (screen y points DOWN)
  marker.style.display = visible ? "block" : "none";
  marker.style.left = `${px}px`;
  marker.style.top = `${py}px`;

  // Depth values: how far along near-to-far the point really is, versus what the depth buffer stores
  const linear = (depth - nearLimit) / (farLimit - nearLimit);
  const stored = ndc.z * 0.5 + 0.5; // NDC z (-1..1) becomes the 0..1 value the depth buffer holds

  hud.textContent = [
    "CAMERA (world space)",
    `  projection ${usePerspective ? "perspective" : "orthographic"} (P)`,
    `  lens       ${usePerspective ? `FOV ${camera.fov.toFixed(0)}°` : `zoom ${orthoCamera.zoom.toFixed(2)}x`} (Z/X)`,
    `  clip planes near ${cam.near.toFixed(1)}  far ${cam.far.toFixed(0)}${usePerspective ? " (1/2, 3/4)" : ""}`,
    `  view       ${depthView ? "depth (white near, black far)" : "colors"} (V)`,
    `  depth test ${depthTestOn ? "ON" : "OFF (far objects drawn last)"} (T)`,
    `  H marking  ${liftMarkings ? "lifted 0.05 above pad" : "same plane as pad"} (F)`,
    `  position  x${n(state.x)} y${n(state.y)} z${n(state.z)}`,
    `  yaw ${wrapDeg(state.yaw).toFixed(0)}°   pitch ${THREE.MathUtils.radToDeg(state.pitch).toFixed(0)}°`,
    `  looking   (${dir.x.toFixed(2)}, ${dir.y.toFixed(2)}, ${dir.z.toFixed(2)})`,
    "CLOCK FACE (landmark)",
    `  world     x${n(LANDMARK.x)} y${n(LANDMARK.y)} z${n(LANDMARK.z)}`,
    `  camera    x${n(inCam.x)} y${n(inCam.y)} z${n(inCam.z)}`,
    "            (x right, y up, -z ahead)",
    `  in view   ${visible ? "YES" : "NO"}`,
    "VIEWPORT MAPPING (clock face)",
    visible
      ? `  NDC       x${ndc.x.toFixed(2).padStart(6)} y${ndc.y.toFixed(2).padStart(6)} z${ndc.z.toFixed(2).padStart(6)}`
      : "  NDC       not in view",
    visible
      ? `  pixels    x${px.toFixed(0).padStart(5)} y${py.toFixed(0).padStart(5)}  (window ${W}x${H})`
      : "  pixels    not in view",
    "DEPTH VALUES (clock face)",
    ...(visible
      ? [
          `  linear  (0 near, 1 far)  ${linear.toFixed(3)}`,
          `  stored in depth buffer   ${stored.toFixed(4)}`,
        ]
      : ["  not in view"]),
    "COLUMN WIDTHS (right row)",
    ...columnReport(cam),
    "RENDER LOAD (main view)",
    `  triangles ${trisDrawn} drawn of ${trisTotal}`
  ].join("\n");
}

// ----------------------------------------------------------------------------
// 8. Render loop
// ----------------------------------------------------------------------------

function animate(now) {
  const dt = (now - last) / 1000; // seconds since last frame
  last = now;
  update(dt);
  updateHud();
  camera.updateMatrixWorld(); // keep the frustum lines current even while the ortho view is active
  frustumHelper.update();

  const W = window.innerWidth, H = window.innerHeight;
  const cam = usePerspective ? camera : orthoCamera;

  // Main view: the whole window, in colors or in the depth view
  if (depthView) {
    depthMaterial.uniforms.uNear.value = Math.max(cam.near, 0);
    depthMaterial.uniforms.uFar.value = cam.far;
  }
  scene.background = depthView ? depthBackground : skyBackground;
  scene.overrideMaterial = depthView ? depthMaterial : null;
  for (const b of markings) b.position.y = liftMarkings ? PAD_Y + 0.05 : PAD_Y;

  // With the depth test off, the draw order decides who ends up on top, so draw far objects last
  setDepthTest(depthTestOn);
  for (const m of meshes) m.renderOrder = depthTestOn ? 0 : m.position.distanceTo(camera.position);
  renderer.render(scene, cam);
  setDepthTest(true); // the minimap always uses the depth test

  scene.overrideMaterial = null; // the minimap always draws in normal colors
  scene.background = skyBackground;
  trisDrawn = renderer.info.render.triangles; // frustum culling has already skipped what is out of view

  // Minimap: a second, smaller viewport in the bottom-right corner
  renderer.setScissorTest(true); // only touch pixels inside the rectangle
  renderer.setViewport(W - MAP_SIZE - MAP_MARGIN, MAP_MARGIN, MAP_SIZE, MAP_SIZE); // origin is the bottom-left corner
  renderer.setScissor(W - MAP_SIZE - MAP_MARGIN, MAP_MARGIN, MAP_SIZE, MAP_SIZE);
  renderer.render(scene, mapCamera);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, W, H);

  requestAnimationFrame(animate);
}

requestAnimationFrame(animate);

window.addEventListener("resize", () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  orthoCamera.left = -ORTHO_SIZE * camera.aspect;
  orthoCamera.right = ORTHO_SIZE * camera.aspect;
  orthoCamera.updateProjectionMatrix();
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
