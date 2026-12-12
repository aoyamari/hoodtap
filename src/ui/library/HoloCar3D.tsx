// 3D hologram car scanner — Three.js WebGL + UnrealBloomPass. Lazy-loaded by the scan phase.
// Shows a short "3D unavailable" note (the 2D Map toggle stays) when WebGL is missing or init fails.
import { memo, useEffect, useRef, useState, type CSSProperties } from "react";
import type * as T3 from "three";
import type { EvidenceIndex } from "../../domain/evidence";
import type { Body } from "../../domain/request";
import { heatColor, type Zone } from "./silhouettes";
import { titleCase } from "./context";

type ThreeNS = typeof import("three");
type V3 = [number, number, number];
type P2 = [number, number];

// ─────────────────────────────────────────────────────────────────────────────
// Body specs. Units are metres. The car faces +X, its right side is +Z, ground is Y = 0.
// ─────────────────────────────────────────────────────────────────────────────
type Spec = {
  L: number; W: number; yb: number; r: number; wb: [number, number];
  noseY: number; hoodY: number; cowlX: number; beltY: number; roofY: number;
  roofFX: number; roofRX: number; deckX: number; deckY: number;
  pillars: number[]; inset: number; bed?: boolean;
};

const SPECS: Record<Body, Spec> = {
  sedan: { L: 4.75, W: 1.82, yb: 0.2, r: 0.33, wb: [-1.38, 1.42], noseY: 0.74, hoodY: 0.92, cowlX: 0.62, beltY: 0.97, roofY: 1.44, roofFX: -0.12, roofRX: -1.0, deckX: -1.68, deckY: 1.0, pillars: [-0.42], inset: 0.13 },
  hatch: { L: 4.1, W: 1.78, yb: 0.2, r: 0.31, wb: [-1.24, 1.3], noseY: 0.74, hoodY: 0.9, cowlX: 0.72, beltY: 0.96, roofY: 1.47, roofFX: 0.02, roofRX: -1.45, deckX: -1.86, deckY: 0.96, pillars: [-0.38], inset: 0.12 },
  wagon: { L: 4.85, W: 1.84, yb: 0.2, r: 0.33, wb: [-1.42, 1.45], noseY: 0.74, hoodY: 0.92, cowlX: 0.68, beltY: 0.98, roofY: 1.48, roofFX: -0.08, roofRX: -2.0, deckX: -2.24, deckY: 0.98, pillars: [-0.45, -1.3], inset: 0.12 },
  suv: { L: 4.75, W: 1.92, yb: 0.32, r: 0.39, wb: [-1.42, 1.42], noseY: 0.98, hoodY: 1.12, cowlX: 0.78, beltY: 1.17, roofY: 1.76, roofFX: 0.02, roofRX: -2.02, deckX: -2.2, deckY: 1.17, pillars: [-0.5, -1.4], inset: 0.11 },
  minivan: { L: 5.1, W: 1.98, yb: 0.25, r: 0.36, wb: [-1.55, 1.5], noseY: 0.86, hoodY: 1.0, cowlX: 1.25, beltY: 1.07, roofY: 1.78, roofFX: 0.15, roofRX: -2.22, deckX: -2.38, deckY: 1.07, pillars: [-0.22, -1.45], inset: 0.11 },
  pickup: { L: 5.4, W: 1.95, yb: 0.35, r: 0.4, wb: [-1.85, 1.55], noseY: 1.05, hoodY: 1.18, cowlX: 0.95, beltY: 1.2, roofY: 1.88, roofFX: 0.3, roofRX: -0.92, deckX: -1.0, deckY: 1.2, pillars: [-0.32], inset: 0.1, bed: true },
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));

function derive(s: Spec) {
  const xF = s.L / 2;
  const xR = -s.L / 2;
  const A = (t: number): P2 => [lerp(s.cowlX, s.roofFX, t), lerp(s.hoodY, s.roofY, t)];
  const R = (t: number): P2 => [lerp(s.roofRX, s.deckX, t), lerp(s.roofY, s.beltY, t)];
  const baseY = (x: number) => lerp(s.hoodY, s.beltY, (s.cowlX - x) / (s.cowlX - s.deckX));
  return { xF, xR, A, R, baseY, ar: s.r + 0.07, cw: s.W - 2 * s.inset };
}

function zonePos(s: Spec, zone: Zone): V3 {
  const { xF, xR } = derive(s);
  const hoodL = xF - s.cowlX;
  const midW = (s.wb[0] + s.wb[1]) / 2;
  const midRoof = (s.roofFX + s.roofRX) / 2;
  const side = (s.yb + s.beltY) / 2 + 0.05;
  switch (zone) {
    case "hood": return [s.cowlX + hoodL * 0.3, lerp(s.hoodY, s.noseY, 0.3) + 0.08, 0];
    case "engine": return [s.cowlX + hoodL * 0.62, (s.noseY + s.yb) / 2 + 0.1, 0.32];
    case "battery": return [s.cowlX + hoodL * 0.42, s.hoodY - 0.2, -0.5];
    case "front": return [xF + 0.16, (s.yb + s.noseY) / 2, 0];
    case "rear": return [xR - 0.16, (s.yb + s.deckY) / 2, 0];
    case "trunk": return s.bed ? [xR + 0.7, s.beltY - 0.12, 0] : [xR + 0.45, s.deckY + 0.08, 0];
    case "roof": return [midRoof, s.roofY + 0.12, 0];
    case "cabin": return [midRoof - 0.1, (s.beltY + s.roofY) / 2, -0.3];
    case "dash": return [s.cowlX - 0.22, s.hoodY + 0.1, 0.35];
    case "left": return [midW - 0.3, side, -(s.W / 2 + 0.14)];
    case "right": return [midW + 0.3, side, s.W / 2 + 0.14];
    case "wheels": return [s.wb[1], s.r, s.W / 2 + 0.14];
    case "underbody": return [midW, s.yb * 0.45, 0];
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Hologram shell shader: fresnel rim glow + fine scanlines + a sweeping scan band.
// ─────────────────────────────────────────────────────────────────────────────
const VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec3 vW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec4 mv = viewMatrix * wp;
  vW = wp.xyz;
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uBase;
uniform float uRim;
uniform float uTime;
uniform float uScanX;
varying vec3 vN;
varying vec3 vV;
varying vec3 vW;
void main() {
  float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
  float lines = smoothstep(0.92, 1.0, sin(vW.y * 90.0 - uTime * 1.5) * 0.5 + 0.5) * 0.05;
  float band = exp(-pow((vW.x - uScanX) * 7.0, 2.0));
  float a = uBase + fres * uRim + lines + band * 0.18;
  vec3 col = uColor * (0.55 + fres * 0.8 + band * 0.5);
  gl_FragColor = vec4(col, clamp(a, 0.0, 0.8));
}`;

type Holo = (color: number, base: number, rim: number) => T3.Material;

// ─────────────────────────────────────────────────────────────────────────────
// Car geometry
// ─────────────────────────────────────────────────────────────────────────────
function lowerShape(THREE: ThreeNS, s: Spec): T3.Shape {
  const { xF, xR, ar } = derive(s);
  const th = Math.asin(Math.max(-1, Math.min(1, (s.yb - s.r) / ar)));
  const sh = new THREE.Shape();
  sh.moveTo(xR + 0.14, s.yb);
  for (const cx of s.wb) {
    sh.lineTo(cx - ar * Math.cos(th), s.yb);
    sh.absarc(cx, s.r, ar, Math.PI - th, th, true);
  }
  sh.lineTo(xF - 0.16, s.yb);
  sh.quadraticCurveTo(xF, s.yb, xF, s.yb + 0.16);
  sh.lineTo(xF, s.noseY - 0.12);
  sh.quadraticCurveTo(xF, s.noseY, xF - 0.2, s.noseY + 0.01);
  sh.quadraticCurveTo((xF + s.cowlX) / 2, s.hoodY + 0.02, s.cowlX, s.hoodY);
  sh.lineTo(s.deckX, s.beltY);
  sh.lineTo(xR + 0.16, s.deckY);
  sh.quadraticCurveTo(xR, s.deckY, xR, s.deckY - 0.16);
  sh.lineTo(xR, s.yb + 0.16);
  sh.quadraticCurveTo(xR, s.yb, xR + 0.14, s.yb);
  return sh;
}

function cabinShape(THREE: ThreeNS, s: Spec): T3.Shape {
  const { A, R } = derive(s);
  const sh = new THREE.Shape();
  sh.moveTo(s.cowlX + 0.02, s.hoodY - 0.03);
  const a85 = A(0.85);
  sh.lineTo(a85[0], a85[1]);
  sh.quadraticCurveTo(s.roofFX, s.roofY, s.roofFX - 0.22, s.roofY);
  sh.lineTo(s.roofRX + 0.18, s.roofY - 0.01);
  const r18 = R(0.18);
  sh.quadraticCurveTo(s.roofRX, s.roofY - 0.01, r18[0], r18[1]);
  sh.lineTo(s.deckX - 0.02, s.beltY - 0.03);
  sh.closePath();
  return sh;
}

function lineSegments(THREE: ThreeNS, arr: number[], mat: T3.Material, order = 3): T3.LineSegments {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
  const l = new THREE.LineSegments(g, mat);
  l.renderOrder = order;
  return l;
}

function buildCar(THREE: ThreeNS, s: Spec, holo: Holo): T3.Group {
  const d = derive(s);
  const { xF, xR } = d;
  const car = new THREE.Group();
  car.name = "car";

  const edgeMat = new THREE.LineBasicMaterial({ color: 0x66efff, transparent: true, opacity: 0.95, depthWrite: false });
  const extrude = (shape: T3.Shape, width: number, bt: number, bs: number, mat: T3.Material, name: string) => {
    const depth = width - 2 * bt;
    const geom = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bt, bevelSize: bs, bevelSegments: 2, curveSegments: 20 });
    geom.translate(0, 0, -depth / 2);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = name;
    mesh.renderOrder = 1;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geom, 28), edgeMat);
    edges.renderOrder = 2;
    car.add(mesh, edges);
  };
  extrude(lowerShape(THREE, s), s.W, 0.06, 0.05, holo(0x22c9ef, 0.05, 0.55), "carbody");
  extrude(cabinShape(THREE, s), d.cw, 0.05, 0.04, holo(0x6fe6ff, 0.03, 0.5), "greenhouse");

  const det: number[] = [];
  const hi: number[] = [];
  const seg = (arr: number[], a: V3, b: V3) => arr.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  const both = (arr: number[], a: P2, b: P2, z: number) => {
    for (const sz of [-1, 1]) seg(arr, [a[0], a[1], sz * z], [b[0], b[1], sz * z]);
  };
  const loop2 = (arr: number[], pts: P2[], z: number) => pts.forEach((p, i) => both(arr, p, pts[(i + 1) % pts.length], z));
  const circle = (arr: number[], cx: number, cy: number, z: number, rad: number, n = 40) => {
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      seg(arr, [cx + Math.cos(a0) * rad, cy + Math.sin(a0) * rad, z], [cx + Math.cos(a1) * rad, cy + Math.sin(a1) * rad, z]);
    }
  };

  const zc = d.cw / 2 + 0.006;
  const fbX = d.A(0.12)[0] - 0.14;
  const rbX = d.R(0.86)[0] + 0.14;
  const fb: P2 = [fbX, d.baseY(fbX) + 0.05];
  const ft: P2 = [d.A(0.88)[0] - 0.1, s.roofY - 0.09];
  const rt: P2 = [d.R(0.14)[0] + 0.1, s.roofY - 0.09];
  const rb: P2 = [rbX, d.baseY(rbX) + 0.05];
  loop2(hi, [fb, ft, rt, rb], zc);
  for (const px of s.pillars) {
    for (const off of [0, -0.08]) both(hi, [px + off, d.baseY(px + off) + 0.05], [px + off - 0.05, s.roofY - 0.09], zc);
  }

  const glassFrame = (P: (t: number) => P2, t0: number, t1: number) => {
    const p0 = P(0);
    const p1 = P(1);
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
    const n: P2 = [(p1[1] - p0[1]) / len, -(p1[0] - p0[0]) / len];
    const a = P(t0);
    const b = P(t1);
    const q0: P2 = [a[0] + n[0] * 0.05, a[1] + n[1] * 0.05];
    const q1: P2 = [b[0] + n[0] * 0.05, b[1] + n[1] * 0.05];
    const zw = d.cw / 2 - 0.1;
    seg(hi, [q0[0], q0[1], -zw], [q1[0], q1[1], -zw]);
    seg(hi, [q1[0], q1[1], -zw], [q1[0], q1[1], zw]);
    seg(hi, [q1[0], q1[1], zw], [q0[0], q0[1], zw]);
    seg(hi, [q0[0], q0[1], zw], [q0[0], q0[1], -zw]);
  };
  glassFrame(d.A, 0.1, 0.88);
  glassFrame(d.R, 0.14, 0.85);

  const zs = s.W / 2 + 0.006;
  const archTop = (x: number) => {
    let top = -Infinity;
    for (const cx of s.wb) {
      const dx = Math.abs(x - cx);
      const rr = d.ar + 0.04;
      if (dx < rr) top = Math.max(top, s.r + Math.sqrt(rr * rr - dx * dx));
    }
    return top;
  };
  const sideLine = (y: number, x0: number, x1: number) => {
    const n = 120;
    let start: number | null = null;
    let prev = x0;
    for (let i = 0; i <= n; i++) {
      const x = lerp(x0, x1, i / n);
      const ok = archTop(x) < y;
      if (ok && start === null) start = x;
      if (start !== null && (!ok || i === n)) {
        const end = ok ? x : prev;
        if (end - start > 0.05) both(det, [start, y], [end, y], zs);
        start = null;
      }
      prev = x;
    }
  };
  sideLine(s.noseY - 0.04, xR + 0.18, xF - 0.22);
  sideLine(s.yb + 0.09, xR + 0.2, xF - 0.2);
  const doorXs = [s.cowlX - 0.06, ...s.pillars, ...(s.pillars.length < 2 ? [rbX + 0.02] : [])];
  for (const x of doorXs) {
    const top = d.baseY(x) - 0.03;
    const bot = Math.max(s.yb + 0.08, archTop(x) + 0.03);
    if (top - bot > 0.1) both(det, [x, top], [x, bot], zs);
  }
  circle(det, s.wb[0], s.r + d.ar + 0.12, zs, 0.06, 24);

  const gy0 = s.yb + 0.22;
  const gy1 = s.noseY - 0.17;
  if (gy1 - gy0 > 0.08) {
    const gz = s.W / 2 - 0.55;
    const gx = xF + 0.056;
    seg(det, [gx, gy0, -gz], [gx, gy0, gz]);
    seg(det, [gx, gy1, -gz], [gx, gy1, gz]);
    seg(det, [gx, gy0, -gz], [gx, gy1, -gz]);
    seg(det, [gx, gy0, gz], [gx, gy1, gz]);
  }
  const headMat = new THREE.MeshBasicMaterial({ color: 0xc8f8ff, transparent: true, opacity: 0.95, depthWrite: false });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff3d61, transparent: true, opacity: 0.95, depthWrite: false });
  const headGeom = new THREE.BoxGeometry(0.08, 0.055, 0.38);
  const tailGeom = new THREE.BoxGeometry(0.06, 0.06, 0.32);
  for (const sz of [-1, 1]) {
    const head = new THREE.Mesh(headGeom, headMat);
    head.position.set(xF + 0.02, s.noseY - 0.08, sz * (s.W / 2 - 0.3));
    head.renderOrder = 4;
    const tail = new THREE.Mesh(tailGeom, tailMat);
    tail.position.set(xR - 0.02, s.deckY - 0.12, sz * (s.W / 2 - 0.24));
    tail.renderOrder = 4;
    car.add(head, tail);
  }
  seg(hi, [xF + 0.062, s.noseY - 0.08, -(s.W / 2 - 0.5)], [xF + 0.062, s.noseY - 0.08, s.W / 2 - 0.5]);

  const tw = 0.24;
  const tireGeom = new THREE.CylinderGeometry(s.r, s.r, tw, 40, 1);
  tireGeom.rotateX(Math.PI / 2);
  const tireEdges = new THREE.EdgesGeometry(tireGeom, 30);
  const tireMat = holo(0x1aa6c8, 0.1, 0.45);
  for (const cx of s.wb) {
    for (const sz of [-1, 1]) {
      const zC = sz * (s.W / 2 - tw / 2 - 0.02);
      const tire = new THREE.Mesh(tireGeom, tireMat);
      tire.position.set(cx, s.r, zC);
      tire.renderOrder = 1;
      const te = new THREE.LineSegments(tireEdges, edgeMat);
      te.position.copy(tire.position);
      te.renderOrder = 2;
      car.add(tire, te);
      const zf = zC + sz * (tw / 2 + 0.004);
      circle(hi, cx, s.r, zf, s.r * 0.66);
      circle(hi, cx, s.r, zf, s.r * 0.18, 20);
      circle(det, cx, s.r, zC + sz * (tw / 2 - 0.06), s.r * 0.46, 32);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.26;
        seg(hi, [cx + Math.cos(a) * s.r * 0.2, s.r + Math.sin(a) * s.r * 0.2, zf], [cx + Math.cos(a) * s.r * 0.64, s.r + Math.sin(a) * s.r * 0.64, zf]);
      }
    }
    seg(det, [cx, s.r, -(s.W / 2 - 0.15)], [cx, s.r, s.W / 2 - 0.15]);
  }

  for (const sz of [-1, 1]) seg(det, [s.wb[0] - 0.3, s.yb + 0.03, sz * (s.W / 2 - 0.35)], [s.wb[1] + 0.3, s.yb + 0.03, sz * (s.W / 2 - 0.35)]);
  seg(det, [s.wb[0], s.r, 0], [s.wb[1], s.r, 0]);

  if (s.bed) {
    const bz = s.W / 2 - 0.1;
    const x0 = s.deckX - 0.08;
    const x1 = xR + 0.08;
    for (const y of [s.beltY + 0.004, s.beltY - 0.45]) {
      const arr = y > s.beltY ? hi : det;
      seg(arr, [x0, y, -bz], [x1, y, -bz]);
      seg(arr, [x1, y, -bz], [x1, y, bz]);
      seg(arr, [x1, y, bz], [x0, y, bz]);
      seg(arr, [x0, y, bz], [x0, y, -bz]);
    }
  }

  car.add(lineSegments(THREE, det, new THREE.LineBasicMaterial({ color: 0x3cc8e8, transparent: true, opacity: 0.55, depthWrite: false })));
  car.add(lineSegments(THREE, hi, new THREE.LineBasicMaterial({ color: 0x9af4ff, transparent: true, opacity: 0.85, depthWrite: false })));
  return car;
}

// ─────────────────────────────────────────────────────────────────────────────
// Circular holographic scanner floor
// ─────────────────────────────────────────────────────────────────────────────
function buildFloor(THREE: ThreeNS, s: Spec): { group: T3.Group; radar: T3.Object3D } {
  const group = new THREE.Group();
  group.name = "floor";
  const Rf = s.L * 0.62;
  const base = new THREE.Color(0x2bbfe6);
  const pos: number[] = [];
  const col: number[] = [];
  const push = (x1: number, z1: number, x2: number, z2: number, k: number) => {
    pos.push(x1, 0, z1, x2, 0, z2);
    col.push(base.r * k, base.g * k, base.b * k, base.r * k, base.g * k, base.b * k);
  };
  for (const [f, k] of [[0.3, 0.5], [0.5, 0.42], [0.7, 0.36], [0.88, 0.3], [1, 0.6]] as const) {
    const n = 96;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      push(Math.cos(a0) * Rf * f, Math.sin(a0) * Rf * f, Math.cos(a1) * Rf * f, Math.sin(a1) * Rf * f, k);
    }
  }
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    push(Math.cos(a) * Rf * 0.3, Math.sin(a) * Rf * 0.3, Math.cos(a) * Rf, Math.sin(a) * Rf, 0.16);
  }
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2;
    const len = i % 5 === 0 ? 1.06 : 1.03;
    push(Math.cos(a) * Rf, Math.sin(a) * Rf, Math.cos(a) * Rf * len, Math.sin(a) * Rf * len, 0.5);
  }
  const gridGeom = new THREE.BufferGeometry();
  gridGeom.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  gridGeom.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const grid = new THREE.LineSegments(gridGeom, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  grid.position.y = 0.002;
  group.add(grid);

  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(60,200,240,0.45)");
    grad.addColorStop(0.6, "rgba(30,140,200,0.12)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const discGeom = new THREE.CircleGeometry(Rf * 1.05, 64);
    discGeom.rotateX(-Math.PI / 2);
    const disc = new THREE.Mesh(discGeom, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    disc.position.y = 0.001;
    group.add(disc);
  }

  const segs = 40;
  const wedge = new THREE.CircleGeometry(Rf, segs, 0, 0.8);
  const wc: number[] = [];
  for (let i = 0; i < wedge.attributes.position.count; i++) {
    const k = i === 0 ? 0 : 0.32 * Math.pow((i - 1) / segs, 2);
    wc.push(base.r * k, base.g * k, base.b * k);
  }
  wedge.setAttribute("color", new THREE.Float32BufferAttribute(wc, 3));
  wedge.rotateX(-Math.PI / 2);
  const radar = new THREE.Mesh(wedge, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  radar.position.y = 0.003;
  group.add(radar);
  return { group, radar };
}

// ─────────────────────────────────────────────────────────────────────────────
// Props
// ─────────────────────────────────────────────────────────────────────────────
export type HoloCarProps = {
  body: Body;
  zones: Array<{ zone: Zone; family: string | null; heat: number; count: number; on: boolean; action?: unknown }>;
  ix: EvidenceIndex | null;
  onSelectZone: (zone: Zone, label: string, action?: unknown) => void;
  onToggle2D: () => void;
};

type SceneApi = { setZones: (zs: HoloCarProps["zones"]) => void; dispose: () => void };

type Beacon = {
  group: T3.Group;
  core: T3.Mesh;
  rings: T3.Mesh[];
  zone: Zone;
  label: string;
  count: number;
  action?: unknown;
  on: boolean;
  baseR: number;
  phase: number;
  hover: number;
};

const TIP_STYLE: CSSProperties = {
  position: "absolute",
  left: 0,
  top: 0,
  pointerEvents: "none",
  opacity: 0,
  transition: "opacity 120ms ease",
  padding: "3px 8px",
  borderRadius: 6,
  font: "600 12px/1.3 system-ui, sans-serif",
  color: "#dffaff",
  background: "rgba(6, 24, 34, 0.85)",
  border: "1px solid rgba(98, 236, 255, 0.5)",
  whiteSpace: "nowrap",
  zIndex: 1,
};

// ─────────────────────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────────────────────
const HoloCar3D = memo(function HoloCar3D({ body, zones, onSelectZone, onToggle2D }: HoloCarProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<SceneApi | null>(null);
  const zonesRef = useRef(zones);
  zonesRef.current = zones;
  const selectRef = useRef(onSelectZone);
  selectRef.current = onSelectZone;
  const [webglOk, setWebglOk] = useState<boolean | null>(null);

  useEffect(() => {
    let disposed = false;
    let local: SceneApi | null = null;
    const host = stageRef.current;
    if (!host) return;
    if (!webglAvailable()) {
      setWebglOk(false);
      return;
    }

    const trash: Array<() => void> = [];
    const disposeAll = () => {
      while (trash.length) {
        try { trash.pop()!(); } catch { /* keep tearing down */ }
      }
    };

    const init = async () => {
      try {
        const [THREE, { OrbitControls }, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
          import("three"),
          import("three/examples/jsm/controls/OrbitControls.js"),
          import("three/examples/jsm/postprocessing/EffectComposer.js"),
          import("three/examples/jsm/postprocessing/RenderPass.js"),
          import("three/examples/jsm/postprocessing/UnrealBloomPass.js"),
          import("three/examples/jsm/postprocessing/OutputPass.js"),
        ]);
        if (disposed) return;

        const spec = SPECS[body];
        const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const isAndroid = /Android/i.test(typeof navigator !== "undefined" ? navigator.userAgent : "");
        const pr = Math.min(window.devicePixelRatio || 1, isAndroid ? 1.5 : 2);

        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
        renderer.setPixelRatio(pr);
        renderer.setClearColor(0x000000, 0);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        const canvas = renderer.domElement;
        canvas.className = "ht-holo-canvas";
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", `3D hologram view of a ${body}`);
        Object.assign(canvas.style, { display: "block", width: "100%", height: "100%", cursor: "grab" });
        host.appendChild(canvas);
        trash.push(() => { renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); });

        const scene = new THREE.Scene();
        const initialW = Math.max(1, host.clientWidth || 390);
        const initialH = Math.max(1, host.clientHeight || Math.round(initialW * 0.6));
        const camera = new THREE.PerspectiveCamera(32, initialW / initialH, 0.1, 100);
        const target = new THREE.Vector3(0, spec.roofY * 0.45, 0);
        const shared = { uTime: { value: 0 }, uScanX: { value: -99 } };
        const holo: Holo = (color, base, rim) =>
          new THREE.ShaderMaterial({
            uniforms: { uColor: { value: new THREE.Color(color) }, uBase: { value: base }, uRim: { value: rim }, uTime: shared.uTime, uScanX: shared.uScanX },
            vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
          });

        scene.add(buildCar(THREE, spec, holo));
        const floor = buildFloor(THREE, spec);
        scene.add(floor.group);

        // ── Remove scan plane box: the GLSL shader sweep band (uScanX) looks cleaner cross-platform.
        // ── post-processing: MSAA render target → subtle bloom. On Android / missing half-float
        //     support, fall back to unsigned byte without MSAA for reliable 60fps bloom.
        const halfFloatOk = !isAndroid && (() => { try { const gl = renderer.getContext(); return !!(gl.getExtension("EXT_color_buffer_half_float") || gl.getExtension("EXT_color_buffer_float")); } catch { return false; } })();
        const rt = halfFloatOk ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }) : undefined;
        const composer = new EffectComposer(renderer, rt);
        composer.setPixelRatio(pr);
        composer.addPass(new RenderPass(scene, camera));
        const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, halfFloatOk ? 0.35 : 0.6, 0.62);
        composer.addPass(bloom);
        composer.addPass(new OutputPass());
        trash.push(() => { bloom.dispose(); composer.dispose(); });

        const az = THREE.MathUtils.degToRad(38);
        const el = THREE.MathUtils.degToRad(14);
        camera.position.copy(target).add(new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).multiplyScalar(10));
        const controls = new OrbitControls(camera, canvas);
        controls.target.copy(target);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.enablePan = false;
        controls.rotateSpeed = 0.7;
        controls.zoomSpeed = 0.6;
        controls.minPolarAngle = Math.PI * 0.18;
        controls.maxPolarAngle = Math.PI * 0.49;
        controls.autoRotate = true;
        controls.autoRotateSpeed = reduced ? 0.35 : 0.7;
        let idleTimer = 0;
        const onStart = () => { controls.autoRotate = false; window.clearTimeout(idleTimer); };
        const onEnd = () => {
          window.clearTimeout(idleTimer);
          idleTimer = window.setTimeout(() => (controls.autoRotate = true), 2500);
        };
        controls.addEventListener("start", onStart);
        controls.addEventListener("end", onEnd);
        trash.push(() => { window.clearTimeout(idleTimer); controls.removeEventListener("start", onStart); controls.removeEventListener("end", onEnd); controls.dispose(); });

        const corners: T3.Vector3[] = [];
        for (const x of [-spec.L / 2 - 0.05, spec.L / 2 + 0.05])
          for (const y of [0, spec.roofY])
            for (const z of [-spec.W / 2 - 0.05, spec.W / 2 + 0.05]) corners.push(new THREE.Vector3(x, y, z).sub(target));
        const fitDistance = (dir: T3.Vector3) => {
          const right = new THREE.Vector3().crossVectors(camera.up, dir).normalize();
          const up = new THREE.Vector3().crossVectors(dir, right).normalize();
          const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
          const tanH = tanV * camera.aspect;
          let dist = 0;
          for (const c of corners) {
            const depth = c.dot(dir);
            dist = Math.max(dist, Math.abs(c.dot(right)) / (tanH * 0.75) + depth, Math.abs(c.dot(up)) / (tanV * 0.85) + depth);
          }
          return dist;
        };
        let lastW = -1;
        const resize = () => {
          const w = Math.max(1, host.clientWidth || 390);
          const h = Math.max(1, host.clientHeight || Math.round(w * 0.6));
          if (w === lastW) return;
          lastW = w;
          renderer.setSize(w, h, false);
          composer.setSize(w, h);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          const dir = camera.position.clone().sub(controls.target).normalize();
          const dist = fitDistance(dir);
          camera.position.copy(controls.target).addScaledVector(dir, dist);
          controls.minDistance = dist * 0.55;
          controls.maxDistance = dist * 1.8;
          controls.update();
        };
        resize();
        if (typeof ResizeObserver !== "undefined") {
          const ro = new ResizeObserver(resize);
          ro.observe(host);
          trash.push(() => ro.disconnect());
        } else {
          window.addEventListener("resize", resize);
          trash.push(() => window.removeEventListener("resize", resize));
        }
        let onScreen = true;
        if (typeof IntersectionObserver !== "undefined") {
          const io = new IntersectionObserver((entries) => { onScreen = entries.some((e) => e.isIntersecting); });
          io.observe(host);
          trash.push(() => io.disconnect());
        }

        const coreGeom = new THREE.SphereGeometry(1, 20, 14);
        const ringGeom = new THREE.RingGeometry(0.1, 0.115, 48);
        const hitGeom = new THREE.SphereGeometry(0.24, 10, 8);
        const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
        const beaconRoot = new THREE.Group();
        beaconRoot.name = "beacons";
        scene.add(beaconRoot);
        let beacons: Beacon[] = [];
        let hits: T3.Mesh[] = [];
        let hovered: Beacon | null = null;
        let lastZones: HoloCarProps["zones"] | null = null;
        const tipEl = tipRef.current;
        const showTip = (b: Beacon) => {
          if (!tipEl) return;
          tipEl.textContent = b.count > 0 ? `${b.label} · ${b.count}` : b.label;
          tipEl.style.opacity = "1";
        };
        const hideTip = () => { if (tipEl) tipEl.style.opacity = "0"; };
        const clearBeacons = () => {
          for (const b of beacons) {
            (b.core.material as T3.Material).dispose();
            for (const r of b.rings) (r.material as T3.Material).dispose();
            beaconRoot.remove(b.group);
          }
          beacons = [];
          hits = [];
          hovered = null;
          hideTip();
        };
        const setZones = (zs: HoloCarProps["zones"]) => {
          if (zs === lastZones) return;
          lastZones = zs;
          clearBeacons();
          const seen = new Map<Zone, number>();
          zs.forEach((z, i) => {
            const k = seen.get(z.zone) ?? 0;
            seen.set(z.zone, k + 1);
            const [x, y, zz] = zonePos(spec, z.zone);
            const heat = clamp01(z.heat);
            const color = new THREE.Color(heatColor(0.28 + heat * 0.7));
            const group = new THREE.Group();
            group.position.set(x, y + k * 0.26, zz);
            const core = new THREE.Mesh(coreGeom, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: z.on ? 1 : 0.85, depthTest: false, depthWrite: false }));
            core.renderOrder = 20;
            const rings = [0, 1].map((idx) => {
              const ringColor = z.on && idx === 0 ? new THREE.Color(0xffffff) : color;
              const m = new THREE.Mesh(ringGeom, new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0, side: THREE.DoubleSide, depthTest: false, depthWrite: false }));
              m.renderOrder = 19;
              group.add(m);
              return m;
            });
            const hit = new THREE.Mesh(hitGeom, hitMat);
            hit.userData.idx = beacons.length;
            group.add(core, hit);
            group.name = `hotspot-${z.zone}`;
            beaconRoot.add(group);
            beacons.push({
              group, core, rings, zone: z.zone,
              label: z.family ? titleCase(z.family) : z.zone,
              count: z.count, action: z.action, on: z.on,
              baseR: z.on ? 0.08 + heat * 0.02 : 0.055 + heat * 0.02,
              phase: (i * 0.37) % 1, hover: 1,
            });
            hits.push(hit);
          });
        };
        trash.push(() => {
          clearBeacons();
          coreGeom.dispose(); ringGeom.dispose(); hitGeom.dispose(); hitMat.dispose();
          scene.traverse((o) => {
            const m = o as T3.Mesh;
            m.geometry?.dispose?.();
            const mat = m.material as T3.Material | T3.Material[] | undefined;
            for (const x of Array.isArray(mat) ? mat : mat ? [mat] : []) {
              (x as T3.MeshBasicMaterial).map?.dispose();
              x.dispose();
            }
          });
        });

        const ray = new THREE.Raycaster();
        const ndc = new THREE.Vector2();
        const pick = (e: PointerEvent): Beacon | null => {
          const rect = canvas.getBoundingClientRect();
          if (!rect.width || !rect.height) return null;
          ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
          ray.setFromCamera(ndc, camera);
          const h = ray.intersectObjects(hits, false)[0];
          return h ? beacons[h.object.userData.idx as number] ?? null : null;
        };
        let down: { x: number; y: number; id: number } | null = null;
        const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY, id: e.pointerId }; };
        const onUp = (e: PointerEvent) => {
          if (!down || down.id !== e.pointerId) return;
          const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
          down = null;
          if (moved > 6) return;
          const b = pick(e);
          if (b) selectRef.current(b.zone, b.label, b.action);
        };
        const onMove = (e: PointerEvent) => {
          if (e.pointerType !== "mouse") return;
          const b = pick(e);
          if (b !== hovered) { hovered = b; if (b) showTip(b); else hideTip(); }
          canvas.style.cursor = b ? "pointer" : "grab";
        };
        const onLeave = () => { hovered = null; hideTip(); };
        canvas.addEventListener("pointerdown", onDown);
        canvas.addEventListener("pointerup", onUp);
        canvas.addEventListener("pointermove", onMove);
        canvas.addEventListener("pointerleave", onLeave);
        trash.push(() => {
          canvas.removeEventListener("pointerdown", onDown);
          canvas.removeEventListener("pointerup", onUp);
          canvas.removeEventListener("pointermove", onMove);
          canvas.removeEventListener("pointerleave", onLeave);
        });

        const start = performance.now();
        let last = start;
        const tmp = new THREE.Vector3();
        const scanSpan = spec.L / 2 + 0.6;
        let raf = 0;
        const loop = () => {
          raf = requestAnimationFrame(loop);
          const now = performance.now();
          const dt = Math.min((now - last) / 1000, 0.1);
          last = now;
          if (!onScreen) return;
          const t = (now - start) / 1000;
          controls.update();
          shared.uTime.value = t;
          if (!reduced) {
            const cyc = (t % 5) / 5;
            const sx = cyc < 0.6 ? lerp(-scanSpan, scanSpan, cyc / 0.6) : -99;
            shared.uScanX.value = sx;
            floor.radar.rotation.y -= dt * 0.9;
          }
          for (const b of beacons) {
            const goal = b === hovered ? 1.6 : 1;
            b.hover += (goal - b.hover) * Math.min(1, dt * 12);
            const pulse = reduced ? 1 + Math.sin(t * 1.5 + b.phase * Math.PI * 2) * 0.04 : 1 + Math.sin(t * 4 + b.phase * Math.PI * 2) * (b.on ? 0.15 : 0.05);
            b.core.scale.setScalar(b.baseR * pulse * b.hover);
            b.rings.forEach((r, k) => {
              r.quaternion.copy(camera.quaternion);
              const p = reduced ? (t * 0.35 + b.phase + k * 0.5) % 1 : (t * 0.7 + b.phase + k * 0.5) % 1;
              r.scale.setScalar((1 + p * 2.2) * b.hover);
              (r.material as T3.MeshBasicMaterial).opacity = (1 - p) * (b.on ? 0.85 : 0.3);
            });
          }
          if (hovered && tipEl) {
            hovered.group.getWorldPosition(tmp).project(camera);
            const x = ((tmp.x + 1) / 2) * canvas.clientWidth;
            const y = ((1 - tmp.y) / 2) * canvas.clientHeight;
            tipEl.style.transform = `translate(${x}px, ${y}px) translate(-50%, -160%)`;
          }
          composer.render(dt);
        };
        loop();
        trash.push(() => cancelAnimationFrame(raf));

        local = { setZones, dispose: disposeAll };
        apiRef.current = local;
        setZones(zonesRef.current);
        setWebglOk(true);
      } catch (e) {
        console.warn("HoloCar3D: WebGL init failed, falling back to 2D", e);
        disposeAll();
        if (!disposed) setWebglOk(false);
      }
    };

    void init();
    return () => {
      disposed = true;
      local?.dispose();
      if (apiRef.current === local) apiRef.current = null;
    };
  }, [body]);

  useEffect(() => {
    apiRef.current?.setZones(zones);
  }, [zones, webglOk]);

  return (
    <div className="ht-holo-wrap" data-testid="holocar">
      {webglOk !== false ? (
        <div ref={stageRef} className="ht-holo-stage" style={{ position: "relative", width: "100%", overflow: "hidden" }}>
          <div ref={tipRef} className="ht-holo-tip" aria-hidden="true" style={TIP_STYLE} />
        </div>
      ) : (
        <p className="ht-holo-fallback" role="status">
          3D view isn't available on this device. Use the 2D map instead.
        </p>
      )}
      <button type="button" className="ht-holo-toggle" onClick={onToggle2D}>
        2D Map
      </button>
    </div>
  );
});

export default HoloCar3D;

export function holoZonePosition(body: Body, zone: Zone): [number, number, number] {
  return zonePos(SPECS[body], zone);
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") || c.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}