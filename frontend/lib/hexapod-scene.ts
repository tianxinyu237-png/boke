/**
 * 六足机器人 3D 场景 + 手柄驱动 + 三角步态
 * ------------------------------------------------------------
 * 命令式模块：React 只提供容器和静态结构，这里负责每帧更新。
 * 高频（60fps）改动不走 React state，直接改 DOM / three 对象。
 *
 * 尺寸参数集中在 CFG —— 硬件到货量出真腿长后只改这里。
 */

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export const CFG = {
  /* ══ 机身：STL 实测 ══
   * D:\project\Hexapod Robot\files\Body_Bottom_Plate.stl = 188 × 104 × 3 mm */
  bodyLen: 188, // X 前后
  bodyWid: 104, // Z 左右
  bodyThick: 4,
  riser: 26, // 上下板之间立柱高度
  topThick: 6.5,

  /* ══ 腿长：Hexapod.ino 第 73~75 行实测 ══ */
  coxa: 51,
  femur: 65,
  tibia: 121,

  /* ══ 站立位：.ino HOME_Z = -80，由 51/65/121 反算出关节基准角 ══ */
  standH: 80,
  femurBaseDeg: 38, // 站立时大腿相对水平上仰
  tibiaRelDeg: -121.6, // 小腿相对大腿（余弦定理反算，脚尖正好落地面）

  /* ══ 6 个髋关节位置：.ino BODY_X / BODY_Y（机身中心 → 髋舵机轴） ══
   * 顺序按官方文档：从右前方开始顺时针 1~6
   * yaw = 髋支架朝向（度，从 +X 正前方往 +Z 右侧量）
   * 由 .ino 的髋角补偿 45/90/135/225/270/315 反推，且经 HOME 反算验证：
   *   右前髋 (110.4,58.4) + 116·(cos45,sin45) = (192.4,140.4)
   *   = BODY + HOME = (110.4+82, 58.4+82) ✓ */
  legs: [
    { x: 110.4, z: 58.4, yaw: 45, name: "右前" },
    { x: 0.0, z: 90.8, yaw: 90, name: "右中" },
    { x: -110.4, z: 58.4, yaw: 135, name: "右后" },
    { x: -110.4, z: -58.4, yaw: 225, name: "左后" },
    { x: 0.0, z: -90.8, yaw: 270, name: "左中" },
    { x: 110.4, z: -58.4, yaw: 315, name: "左前" },
  ],

  /* ══ MG996R 实测外形 40.7 × 19.7 × 42.9 ══ */
  svL: 40.7,
  svW: 19.7,
  svH: 42.9,

  swingDeg: 16, // 水平摆幅
  liftDeg: 20, // 抬腿角度
};


const DEAD = 0.12;
const D2R = THREE.MathUtils.degToRad;

type Joint = "coxa" | "femur" | "tibia";
const JOINTS: Joint[] = ["coxa", "femur", "tibia"];

export type Input = {
  vx: number;
  vy: number;
  turn: number;
  height: number;
  stop: boolean;
  gait: number; // 0 三角 / 1 波纹
  speed: number; // 0..1
  lift: number; // 0..1
  padConnected: boolean;
  autoDemo: boolean;
};

export type LegAngle = { coxa: number; femur: number; tibia: number };

export type SceneAPI = {
  input: Input;
  legs: { name: string }[];
  gaitPhase: number;
  setGait: (g: number) => void;
  toggleStop: () => void;
  toggleAuto: () => void;
  setSpeed: (v: number) => void;
  setLift: (v: number) => void;
  /* ★ 调试台：手动覆盖某条腿的舵机角（真实 0~180），传 null 交回步态 */
  setLegManual: (leg: number, c: number, f: number, t: number) => void;
  clearLegManual: (leg: number) => void;
  clearAllManual: () => void;
  dispose: () => void;
};

export function initHexapod(root: HTMLElement): SceneAPI {
  const stage = root.querySelector<HTMLElement>("[data-stage]")!;
  const servosEl = root.querySelector<HTMLElement>("[data-servos]")!;
  const padEl = root.querySelector<HTMLElement>("[data-padstate]")!;
  const fpsEl = root.querySelector<HTMLElement>("[data-fps]")!;

  /* ───────── 场景 ───────── */
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0d12);
  scene.fog = new THREE.Fog(0x0b0d12, 700, 1500);

  const camera = new THREE.PerspectiveCamera(42, 1, 1, 4000);
  camera.position.set(430, 350, 590);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  stage.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.target.set(0, 70, 0);
  controls.minDistance = 220;
  controls.maxDistance = 1400;

  scene.add(new THREE.HemisphereLight(0x9db8ff, 0x0a0c11, 1.0));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
  keyLight.position.set(240, 420, 280);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  const dl = 420;
  Object.assign(keyLight.shadow.camera, {
    left: -dl, right: dl, top: dl, bottom: -dl, near: 1, far: 1500,
  });
  scene.add(keyLight);
  const rim = new THREE.DirectionalLight(0xc084fc, 1.1);
  rim.position.set(-280, 160, -260);
  scene.add(rim);

  const grid = new THREE.GridHelper(1000, 40, 0x1d2534, 0x141a24);
  grid.position.y = -0.5;
  scene.add(grid);

  /* ───────── 材质 ───────── */
  const MAT = {
    body: new THREE.MeshStandardMaterial({ color: 0x0ea5e9, metalness: 0.35, roughness: 0.42 }),
    top: new THREE.MeshStandardMaterial({ color: 0x1c6f9c, metalness: 0.3, roughness: 0.6 }),
    link: new THREE.MeshStandardMaterial({ color: 0xc084fc, metalness: 0.25, roughness: 0.5 }),
    servo: new THREE.MeshStandardMaterial({ color: 0xf5a623, metalness: 0.5, roughness: 0.35 }),
    horn: new THREE.MeshStandardMaterial({ color: 0xe8eaf0, metalness: 0.7, roughness: 0.3 }),
    foot: new THREE.MeshStandardMaterial({ color: 0x2bd6a0, metalness: 0.1, roughness: 0.8 }),
    riser: new THREE.MeshStandardMaterial({ color: 0x2a3644, metalness: 0.6, roughness: 0.5 }),
    board: new THREE.MeshStandardMaterial({ color: 0x1c6b46, metalness: 0.2, roughness: 0.7 }),
  };
  const ALL_MATS = Object.values(MAT);

  /* ───────── 机体：188 × 104 双层板（STL 实测尺寸） ───────── */
  const rootGroup = new THREE.Group();
  scene.add(rootGroup);

  const halfL = CFG.bodyLen / 2;
  const halfW = CFG.bodyWid / 2;

  // 底板
  const bottomPlate = new THREE.Mesh(
    new THREE.BoxGeometry(CFG.bodyLen, CFG.bodyThick, CFG.bodyWid),
    MAT.body,
  );
  bottomPlate.position.y = CFG.standH;
  bottomPlate.castShadow = bottomPlate.receiveShadow = true;
  rootGroup.add(bottomPlate);

  // 顶板
  const topPlate = new THREE.Mesh(
    new THREE.BoxGeometry(CFG.bodyLen, CFG.topThick, CFG.bodyWid),
    MAT.top,
  );
  topPlate.position.y = CFG.standH + CFG.riser;
  topPlate.castShadow = topPlate.receiveShadow = true;
  rootGroup.add(topPlate);

  // 立柱（四角 + 中央）
  const postGeo = new THREE.BoxGeometry(9, CFG.riser, 9);
  const postPos: [number, number][] = [
    [halfL - 15, halfW - 15],
    [halfL - 15, -halfW + 15],
    [-halfL + 15, halfW - 15],
    [-halfL + 15, -halfW + 15],
    [0, 0],
  ];
  for (const [px, pz] of postPos) {
    const post = new THREE.Mesh(postGeo, MAT.riser);
    post.position.set(px, CFG.standH + CFG.riser / 2, pz);
    post.castShadow = true;
    rootGroup.add(post);
  }

  // 控制板（顶板上方）
  const boardPlate = new THREE.Mesh(
    new THREE.BoxGeometry(CFG.bodyLen * 0.58, 2.4, CFG.bodyWid * 0.6),
    MAT.board,
  );
  boardPlate.position.y = CFG.standH + CFG.riser + CFG.topThick / 2 + 1.2;
  boardPlate.castShadow = true;
  rootGroup.add(boardPlate);

  /* ───────── 六条腿（三层关节：髋 / 大腿 / 小腿，全部按实测尺寸） ───────── */

  type Leg = {
    legRoot: THREE.Group;
    coxaPivot: THREE.Group;
    femurPivot: THREE.Group;
    tibiaPivot: THREE.Group;
    name: string;
    idx: number;
    phaseOffset: number;
    a: LegAngle;
  };

  const legs: Leg[] = [];

  /* MG996R 实测 40.7(长) × 19.7(厚) × 42.9(含轴高) */
  const coxaServoGeo = new THREE.BoxGeometry(CFG.svL, CFG.svH, CFG.svW); // 输出轴朝上
  const limbServoGeo = new THREE.BoxGeometry(CFG.svL, CFG.svW, CFG.svH); // 输出轴朝侧
  const hornGeo = new THREE.CylinderGeometry(8, 8, 3.2, 20);

  CFG.legs.forEach((def, idx) => {
    // 髋支架朝向：def.yaw 是从 +X 往 +Z 量的角度，Three.js 绕 Y 轴是反向
    const legRoot = new THREE.Group();
    legRoot.position.set(def.x, CFG.standH + CFG.bodyThick / 2 + 3, def.z);
    legRoot.rotation.y = -D2R(def.yaw);
    rootGroup.add(legRoot);

    /* ═══ ① 髋关节：舵机卧装、输出轴竖直，绕 Y 转 ═══ */
    const coxaPivot = new THREE.Group();
    legRoot.add(coxaPivot);

    // 舵机吊在底板下方，输出轴从板上探出
    const s1 = new THREE.Mesh(coxaServoGeo, MAT.servo);
    s1.position.set(-6, -(CFG.bodyThick / 2 + 3 + CFG.svH / 2), 0);
    s1.castShadow = true;
    coxaPivot.add(s1);

    const horn1 = new THREE.Mesh(hornGeo, MAT.horn);
    horn1.position.y = 1.6;
    horn1.castShadow = true;
    coxaPivot.add(horn1);

    // 髋支架：轴心往外伸 51mm（.ino COXA_LENGTH）
    const coxaLink = new THREE.Mesh(new THREE.BoxGeometry(CFG.coxa, 9, 30), MAT.link);
    coxaLink.position.set(CFG.coxa / 2, 3, 0);
    coxaLink.castShadow = true;
    coxaPivot.add(coxaLink);

    /* ═══ ② 大腿：舵机轴水平（绕局部 Z 转），.ino FEMUR_LENGTH = 65 ═══ */
    const femurPivot = new THREE.Group();
    femurPivot.position.set(CFG.coxa, 3, 0);
    coxaPivot.add(femurPivot);

    const s2 = new THREE.Mesh(limbServoGeo, MAT.servo);
    s2.position.set(-6, 0, 0);
    s2.castShadow = true;
    femurPivot.add(s2);

    const horn2 = new THREE.Mesh(hornGeo, MAT.horn);
    horn2.position.set(5, 0, 0);
    horn2.rotation.z = Math.PI / 2;
    horn2.castShadow = true;
    femurPivot.add(horn2);

    // 大腿支架（Femur_Bracket.stl 实测 25 × 58.2 × 38）+ 外伸管
    const femurPlate = new THREE.Mesh(
      new THREE.BoxGeometry(CFG.femur * 0.72, 10, 36),
      MAT.link,
    );
    femurPlate.position.set(CFG.femur * 0.42, 0, 0);
    femurPlate.castShadow = true;
    femurPivot.add(femurPlate);

    const femurTube = new THREE.Mesh(
      new THREE.CylinderGeometry(4.5, 4.5, CFG.femur * 0.92, 12),
      MAT.link,
    );
    femurTube.position.set(CFG.femur * 0.5, 0, 0);
    femurTube.rotation.z = Math.PI / 2;
    femurTube.castShadow = true;
    femurPivot.add(femurTube);

    /* ═══ ③ 小腿：两片侧板夹舵机，.ino TIBIA_LENGTH = 121 ═══ */
    const tibiaPivot = new THREE.Group();
    tibiaPivot.position.set(CFG.femur, 0, 0);
    femurPivot.add(tibiaPivot);

    const s3 = new THREE.Mesh(limbServoGeo, MAT.servo);
    s3.position.set(-6, 0, 0);
    s3.castShadow = true;
    tibiaPivot.add(s3);

    const horn3 = new THREE.Mesh(hornGeo, MAT.horn);
    horn3.position.set(5, 0, 0);
    horn3.rotation.z = Math.PI / 2;
    horn3.castShadow = true;
    tibiaPivot.add(horn3);

    // 两块侧板（Tibia_Side_1/2.stl 实测 99.7 / 91.1 长）
    for (const side of [-1, 1]) {
      const plate = new THREE.Mesh(
        new THREE.BoxGeometry(CFG.tibia * 0.8, 4, 16),
        MAT.link,
      );
      plate.position.set(CFG.tibia * 0.42, 0, side * 10);
      plate.castShadow = true;
      tibiaPivot.add(plate);
    }

    // 前段收细（Tibia_Spacer_Tube.stl 42mm）
    const tibiaTip = new THREE.Mesh(
      new THREE.BoxGeometry(CFG.tibia * 0.34, 7, 11),
      MAT.link,
    );
    tibiaTip.position.set(CFG.tibia * 0.82, 0, 0);
    tibiaTip.castShadow = true;
    tibiaPivot.add(tibiaTip);

    // 脚板（Tibia_Foot_Plate.stl 实测 42 × 25.4 × 6）：转 90° 让板面朝下贴地
    const foot = new THREE.Mesh(new THREE.BoxGeometry(34, 5, 26), MAT.foot);
    foot.position.set(CFG.tibia, 0, 0);
    foot.rotation.z = Math.PI / 2;
    foot.castShadow = true;
    tibiaPivot.add(foot);

    const leg: Leg = {
      legRoot, coxaPivot, femurPivot, tibiaPivot,
      name: def.name, idx,
      phaseOffset: idx % 2 === 0 ? 0 : Math.PI, // 三角步态：相邻相位差 180°
      a: { coxa: 0, femur: CFG.femurBaseDeg, tibia: CFG.tibiaRelDeg },
    };

    // 站立初始姿态，避免第一帧从 0 抖过去
    femurPivot.rotation.z = D2R(CFG.femurBaseDeg);
    tibiaPivot.rotation.z = D2R(CFG.tibiaRelDeg);

    legs.push(leg);
  });

  /* ───────── 输入 ───────── */
  const input: Input = {
    vx: 0, vy: 0, turn: 0, height: 0,
    stop: false, gait: 0, speed: 0.45, lift: 0.5,
    padConnected: false, autoDemo: false,
  };
  const keys: Record<string, boolean> = {};
  const onKeyDown = (e: KeyboardEvent) => { keys[e.key.toLowerCase()] = true; };
  const onKeyUp = (e: KeyboardEvent) => { keys[e.key.toLowerCase()] = false; };
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

  const curve = (v: number) => {
    const a = Math.abs(v);
    if (a < DEAD) return 0;
    const m = (a - DEAD) / (1 - DEAD);
    return Math.sign(v) * m * m;
  };

  let prevLB = false;

  const applyKeyboard = () => {
    if (input.stop) return;
    let x = 0, y = 0;
    if (keys["w"]) y += 1;
    if (keys["s"]) y -= 1;
    if (keys["a"]) x -= 1;
    if (keys["d"]) x += 1;
    if (keys["q"]) input.turn = -0.8;
    else if (keys["e"]) input.turn = 0.8;
    else if (!input.padConnected) input.turn = 0;
    input.vx = y;
    input.vy = x;
    if (keys["r"]) input.height = Math.min(1, input.height + 0.01);
    if (keys["f"]) input.height = Math.max(-1, input.height - 0.01);
  };

  const readPad = () => {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad: Gamepad | null = null;
    for (const p of pads) {
      if (p && p.connected) { pad = p; break; }
    }

    if (!pad) {
      input.padConnected = false;
      if (!input.autoDemo) applyKeyboard();
      return;
    }

    input.padConnected = true;
    if (input.autoDemo) return;

    const ax = pad.axes;
    const bt = pad.buttons;
    input.vx = -curve(ax[1] ?? 0);
    input.vy = curve(ax[0] ?? 0);
    input.turn = curve(ax[2] ?? 0);
    input.height = -curve(ax[3] ?? 0);

    const lb = !!bt[4]?.pressed;
    if (lb && !prevLB) input.gait = (input.gait + 1) % 2;
    if (bt[8]?.pressed) input.height = 0;
    input.stop = !!bt[0]?.pressed;
    prevLB = lb;
  };

  /* ───────── 步态 ───────── */
  const DUTY = 0.5;
  let gaitPhase = 0;

  /* ───────── 调试台手动覆盖 ─────────
   * manual[i] = 该腿三个舵机的**真实角度 0~180**（不是偏角）。
   * 一旦某个腿被网页调试台接管，步态就不再算它，直接用这里的值。
   * 页面约定：舵机角 = 90 + 关节偏角，所以这边反向换算回去。 */
  const manual: ({ c: number; f: number; t: number } | null)[] = [
    null, null, null, null, null, null,
  ];

  const gaitAt = (p: number) => {
    if (p < DUTY) {
      const s = p / DUTY;
      return { swing: 1 - 2 * s, lift: 0 }; // 支撑相：前 → 后
    }
    const s = (p - DUTY) / (1 - DUTY);
    return { swing: -1 + 2 * s, lift: Math.sin(s * Math.PI) }; // 摆动相：后 → 前 + 抬
  };

  const updateGait = (dt: number) => {
    const dragging = Math.abs(input.vx) + Math.abs(input.vy) + Math.abs(input.turn);
    const moving = !input.stop && dragging > 0.02;
    const spd = input.speed * (0.4 + 0.9 * Math.min(1, dragging));
    if (moving) gaitPhase += dt * (0.9 + 2.6 * spd);

    const legPhaseSpread = input.gait === 0 ? 0 : Math.PI / 3;

    legs.forEach((leg, i) => {
      const ph =
        (gaitPhase + leg.phaseOffset + (input.gait ? i * legPhaseSpread : 0)) %
        (Math.PI * 2);
      const p = (ph / (Math.PI * 2)) % 1;
      const g = gaitAt(p);

      const amp = moving ? 1 : 0;
      const swingAmp = CFG.swingDeg * input.speed * amp;
      const liftAmp = CFG.liftDeg * input.lift * amp;

      let femurDeg = CFG.femurBaseDeg + g.lift * liftAmp;
      let tibiaDeg = CFG.tibiaRelDeg - g.lift * liftAmp * 1.15;

      femurDeg += input.height * 14;
      tibiaDeg += input.height * -8;

      let coxaDeg = g.swing * swingAmp;
      coxaDeg += input.vy * 12; // 横移
      coxaDeg += input.turn * 14; // 转向

      // ★ 被调试台接管：直接覆盖成滑块给的角度
      const mo = manual[leg.idx];
      if (mo) {
        coxaDeg = mo.c - 90;
        femurDeg = CFG.femurBaseDeg + (mo.f - 90);
        tibiaDeg = CFG.tibiaRelDeg + (mo.t - 90);
      }

      leg.a.coxa = coxaDeg;
      leg.a.femur = femurDeg;
      leg.a.tibia = tibiaDeg;

      // 平滑过渡：跟真舵机的缓动一致，避免硬跳
      const k = 1 - Math.pow(0.001, dt);
      leg.coxaPivot.rotation.y += (D2R(coxaDeg) - leg.coxaPivot.rotation.y) * k;
      leg.femurPivot.rotation.z += (D2R(femurDeg) - leg.femurPivot.rotation.z) * k;
      leg.tibiaPivot.rotation.z += (D2R(tibiaDeg) - leg.tibiaPivot.rotation.z) * k;
    });

    // 机体随速度轻微俯仰
    rootGroup.rotation.x = THREE.MathUtils.lerp(
      rootGroup.rotation.x, input.vx * 0.045, 1 - Math.pow(0.002, dt));
    rootGroup.rotation.z = THREE.MathUtils.lerp(
      rootGroup.rotation.z, -input.vy * 0.045, 1 - Math.pow(0.002, dt));
  };

  /* ───────── 读数面板（直接改 DOM） ───────── */
  const cellRefs: Record<string, { bar: HTMLElement; val: HTMLElement }> = {};
  legs.forEach((leg) => {
    JOINTS.forEach((j) => {
      const bar = servosEl.querySelector<HTMLElement>(
        `[data-bar="leg${leg.idx}-${j}"]`);
      const val = servosEl.querySelector<HTMLElement>(
        `[data-val="leg${leg.idx}-${j}"]`);
      if (bar && val) cellRefs[`${leg.idx}-${j}`] = { bar, val };
    });
  });

  /** 各关节的站立基准角：舵机角 = 90 + (当前角 - 基准角) */
  const BASE_DEG: Record<Joint, number> = {
    coxa: 0,
    femur: CFG.femurBaseDeg,
    tibia: CFG.tibiaRelDeg,
  };

  const updateReadout = () => {
    legs.forEach((leg) => {
      JOINTS.forEach((j) => {
        // 相对站立位的偏角（真机装配好后这里就是舵机相对中位的偏移）
        const rel = leg.a[j] - BASE_DEG[j];
        const servo = 90 + rel;
        const r = cellRefs[`${leg.idx}-${j}`];
        if (!r) return;
        const off = Math.max(-1, Math.min(1, rel / 60));
        r.bar.style.width = `${Math.abs(off) * 50}%`;
        r.bar.style.left = off < 0 ? "auto" : "50%";
        r.bar.style.right = off < 0 ? "50%" : "auto";
        r.val.textContent = `${servo.toFixed(1)}°`;
        r.val.classList.toggle("text-[rgb(var(--color-accent))]", Math.abs(rel) > 12);
      });
    });
  };

  /* ───────── 尺寸自适应 ───────── */
  const resize = () => {
    const w = stage.clientWidth || 1;
    const h = stage.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(stage);
  resize();

  /* ───────── 主循环 ───────── */
  let raf = 0;
  let last = performance.now();
  let frames = 0;
  let fpsT = last;
  let alive = true;

  const tick = (now: number) => {
    if (!alive) return;
    raf = requestAnimationFrame(tick);

    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    readPad();
    updateGait(dt);
    updateReadout();
    controls.update();
    renderer.render(scene, camera);

    frames++;
    if (now - fpsT > 600) {
      const fps = Math.round((frames * 1000) / (now - fpsT));
      frames = 0;
      fpsT = now;
      fpsEl.textContent = `${fps} fps · 18 舵机`;
      padEl.innerHTML = input.padConnected
        ? `<b class="text-[rgb(var(--color-accent))]">手柄已连接</b><br>${
            input.stop ? "急停中" : "运行中"
          }`
        : `<span class="opacity-70">未检测到手柄</span><br>键盘 WASD / QE 也能控`;
    }
  };
  raf = requestAnimationFrame(tick);

  /* ───────── 对外 API + 清理 ───────── */
  return {
    input,
    legs: legs.map((l) => ({ name: l.name })),
    get gaitPhase() { return gaitPhase; },
    setGait: (g: number) => { input.gait = g % 2; },
    toggleStop: () => { input.stop = !input.stop; },
    toggleAuto: () => {
      input.autoDemo = !input.autoDemo;
      if (input.autoDemo) { input.vx = 0.7; input.vy = 0; input.turn = 0; }
      else { input.vx = 0; }
    },
    setSpeed: (v: number) => { input.speed = v; },
    setLift: (v: number) => { input.lift = v; },
    setLegManual: (leg: number, c: number, f: number, t: number) => {
      if (leg >= 0 && leg < 6) manual[leg] = { c, f, t };
    },
    clearLegManual: (leg: number) => {
      if (leg >= 0 && leg < 6) manual[leg] = null;
    },
    clearAllManual: () => {
      for (let i = 0; i < 6; i++) manual[i] = null;
    },
    dispose: () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      controls.dispose();
      ALL_MATS.forEach((m) => m.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === stage) {
        stage.removeChild(renderer.domElement);
      }
    },
  };
}
