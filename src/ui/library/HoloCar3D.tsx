// 3D hologram car scanner — Three.js WebGL + UnrealBloomPass. Lazy-loaded by the scan phase.
// Falls back to the 2D SVG silhouette when WebGL is unavailable or init fails.
import { memo, useEffect, useRef, useState } from "react";
import type { EvidenceIndex } from "../../domain/evidence";
import type { Body } from "../../domain/request";
import { SHAPES, ZONES, heatColor, zoneAt, type Zone } from "./silhouettes";
import { titleCase } from "./context";

// ── 3D coordinate mapping (SVG viewBox 0 0 400 150 → 3D world, car centred) ──
const svgTo3D = (svgX: number, svgY: number): [number, number, number] => [
  (svgX / 400) * 12 - 6,
  (1 - svgY / 150) * 3 - 1.5,
  0,
];

const CAR_DEPTH = 2.8;

const parsePath = (path: string): Array<[number, number]> => {
  const pts: Array<[number, number]> = [];
  const re = /([MLZ])\s*([\d.]+)\s+([\d.]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(path)) !== null) {
    if (m[1] === "Z") continue;
    pts.push([parseFloat(m[2]), parseFloat(m[3])]);
  }
  return pts;
};

// ── Zone ↔ hotspot color from heat ──
const heatColorCss = (t: number): string => heatColor(t);

// ── Props the host passes ──
export type HoloCarProps = {
  body: Body;
  zones: Array<{ zone: Zone; family: string | null; heat: number; count: number; on: boolean; action?: unknown }>;
  ix: EvidenceIndex | null;
  onSelectZone: (zone: Zone, label: string, action?: unknown) => void;
  onToggle2D: () => void;
};

// ── Component ──
const HoloCar3D = memo(function HoloCar3D({ body, zones, ix, onSelectZone, onToggle2D }: HoloCarProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [webglOk, setWebglOk] = useState<boolean | null>(null);
  const sceneRef = useRef<{ dispose: () => void } | null>(null);

  // ── lazy init ──
  useEffect(() => {
    let disposed = false;
    const el = containerRef.current;
    if (!el) return;

    const init = async () => {
      try {
        const [THREE, { OrbitControls }, post] = await Promise.all([
          import("three"),
          import("three/examples/jsm/controls/OrbitControls.js"),
          import("three/examples/jsm/postprocessing/EffectComposer.js").then(async (ec) => {
            const [rp, ubp] = await Promise.all([
              import("three/examples/jsm/postprocessing/RenderPass.js"),
              import("three/examples/jsm/postprocessing/UnrealBloomPass.js"),
            ]);
            return { EffectComposer: ec.EffectComposer, RenderPass: rp.RenderPass, UnrealBloomPass: ubp.UnrealBloomPass };
          }),
        ]);
        if (disposed) return;

        // ── renderer ──
        const w = el.clientWidth || 390;
        const h = Math.round(w * 0.6); // 5:3 aspect
        const renderer = new THREE.WebGLRenderer({ canvas: canvasRef.current!, antialias: true, alpha: true });
        renderer.setSize(w, h, false);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.2;

        // ── scene ──
        const scene = new THREE.Scene();
        scene.background = null;
        scene.fog = new THREE.FogExp2(0x0b0612, 0.0008);

        // ── camera ──
        const camera = new THREE.PerspectiveCamera(45, w / h, 0.5, 40);
        camera.position.set(0, 0.3, 12);
        camera.lookAt(0, -0.2, 0);

        // ── lights ──
        const ambient = new THREE.AmbientLight(0x332266, 0.8);
        scene.add(ambient);
        const rim = new THREE.DirectionalLight(0x4488ff, 1.2);
        rim.position.set(-5, 3, 8);
        scene.add(rim);
        const fill = new THREE.DirectionalLight(0xff6633, 0.5);
        fill.position.set(5, -1, 2);
        scene.add(fill);

        // ── car body (extruded silhouette) ──
        const shape = SHAPES[body];
        const pts = parsePath(shape.path);
        if (pts.length >= 2) {
          const threeShape = new THREE.Shape();
          const [sx0, sy0] = svgTo3D(pts[0][0], pts[0][1]);
          threeShape.moveTo(sx0, sy0);
          for (let i = 1; i < pts.length; i++) {
            const [sx, sy] = svgTo3D(pts[i][0], pts[i][1]);
            threeShape.lineTo(sx, sy);
          }

          const extrudeSettings = { steps: 1, depth: CAR_DEPTH, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.15, bevelSegments: 3 };
          const bodyGeom = new THREE.ExtrudeGeometry(threeShape, extrudeSettings);
          bodyGeom.translate(0, 0, -CAR_DEPTH / 2);
          const bodyMat = new THREE.MeshPhysicalMaterial({
            color: 0x221144, roughness: 0.55, metalness: 0.05, transparent: true, opacity: 0.18,
            envMapIntensity: 0, clearcoat: 0.1,
          });
          const bodyMesh = new THREE.Mesh(bodyGeom, bodyMat);
          bodyMesh.name = "carbody";
          scene.add(bodyMesh);

          // wireframe
          const edges = new THREE.EdgesGeometry(bodyGeom, 15);
          const wire = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x44ccff, transparent: true, opacity: 0.55 }));
          wire.name = "wireframe";
          scene.add(wire);
        }

        // ── wheels (wireframe discs) ──
        const wheelGeom = new THREE.TorusGeometry(0.55, 0.08, 8, 24);
        const wheelMat = new THREE.MeshBasicMaterial({ color: 0x44ccff, transparent: true, opacity: 0.45 });
        for (const wx of shape.wheels) {
          const [wx3] = svgTo3D(wx, 118);
          for (const z of [-CAR_DEPTH / 2 - 0.1, CAR_DEPTH / 2 + 0.1]) {
            const wheel = new THREE.Mesh(wheelGeom, wheelMat);
            wheel.position.set(wx3, svgTo3D(0, 118)[1], z);
            wheel.rotation.y = Math.PI / 2;
            scene.add(wheel);
          }
        }

        // ── hologram grid floor ──
        const gridGeom = new THREE.RingGeometry(3.8, 4.0, 64);
        const gridMat = new THREE.MeshBasicMaterial({ color: 0x2266aa, side: THREE.DoubleSide, transparent: true, opacity: 0.3 });
        const grid = new THREE.Mesh(gridGeom, gridMat);
        grid.rotation.x = -Math.PI / 2;
        grid.position.y = svgTo3D(0, 130)[1];
        grid.name = "grid";
        scene.add(grid);

        // inner sweep ring
        const sweepGeom = new THREE.TorusGeometry(3.9, 0.02, 8, 80);
        const sweepMat = new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: 0.6 });
        const sweep = new THREE.Mesh(sweepGeom, sweepMat);
        sweep.rotation.x = -Math.PI / 2;
        sweep.position.copy(grid.position);
        sweep.name = "sweep";
        scene.add(sweep);

        // ── hotspots ──
        const hotspotMeshes: any[] = [];
        const hotspotData: Array<{ zone: Zone; family: string | null; action?: unknown; label: string }> = [];
        for (const z of zones) {
          const [sx, sy] = zoneAt(body, z.zone);
          const [hx, hy] = svgTo3D(sx, sy);
          const hotGeom = new THREE.SphereGeometry(0.28 + z.heat * 0.4, 16, 16);
          const color = new THREE.Color(heatColorCss(z.heat));
          const hotMat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.8 + z.heat * 1.2, roughness: 0.3 });
          const hotMesh = new THREE.Mesh(hotGeom, hotMat);
          hotMesh.position.set(hx, hy, 0);
          hotMesh.userData = { zone: z.zone, family: z.family, action: z.action, label: z.family ? titleCase(z.family) : z.zone, heat: z.heat, baseY: hy };
          hotMesh.name = `hotspot-${z.zone}`;
          scene.add(hotMesh);
          hotspotMeshes.push(hotMesh);
          hotspotData.push({ zone: z.zone, family: z.family, action: z.action, label: z.family ? titleCase(z.family) : z.zone });
        }

        // ── post-processing ──
        const composer = new post.EffectComposer(renderer);
        composer.addPass(new post.RenderPass(scene, camera));
        const bloomPass = new post.UnrealBloomPass(new THREE.Vector2(w, h), 0.7, 0.4, 0.2);
        composer.addPass(bloomPass);

        // ── controls ──
        const controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.autoRotate = true;
        controls.autoRotateSpeed = 0.25;
        controls.minDistance = 7;
        controls.maxDistance = 18;
        controls.maxPolarAngle = Math.PI * 0.65;
        controls.target.set(0, -0.2, 0);
        controls.update();

        // ── raycaster ──
        const raycaster = new THREE.Raycaster();
        raycaster.params.Points.threshold = 0.5;
        raycaster.params.Line = { threshold: 0.2 } as any;
        const mouse = new THREE.Vector2();
        const onPointer = (e: PointerEvent) => {
          const rect = renderer.domElement.getBoundingClientRect();
          mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(mouse, camera);
          const hits = raycaster.intersectObjects(hotspotMeshes);
          if (hits.length > 0) {
            const ud = hits[0].object.userData as { zone: Zone; action?: unknown; label: string };
            renderer.domElement.style.cursor = "pointer";
          } else {
            renderer.domElement.style.cursor = "grab";
          }
        };
        const onClick = (e: PointerEvent) => {
          const rect = renderer.domElement.getBoundingClientRect();
          mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(mouse, camera);
          const hits = raycaster.intersectObjects(hotspotMeshes);
          if (hits.length > 0) {
            const ud = hits[0].object.userData as { zone: Zone; action?: unknown; label: string };
            onSelectZone(ud.zone, ud.label, ud.action);
          }
        };
        renderer.domElement.addEventListener("pointermove", onPointer);
        renderer.domElement.addEventListener("click", onClick);

        // ── animation loop ──
        let animId = 0;
        const clock = new THREE.Clock();
        const animate = () => {
          animId = requestAnimationFrame(animate);
          const dt = Math.min(clock.getDelta(), 0.1);
          controls.update();

          // pulse hotspots
          const t = performance.now() * 0.001;
          for (const m of hotspotMeshes) {
            const ud = m.userData as { heat: number; baseY: number };
            const pulse = 1 + Math.sin(t * 3 + ud.heat * 10) * 0.15 * ud.heat;
            m.scale.setScalar(pulse);
            m.position.y = ud.baseY + Math.sin(t * 2.5) * 0.08;
          }

          // sweep ring rotation
          sweep.rotation.z += dt * 0.6;

          composer.render();
        };
        animate();

        // ── cleanup ──
        sceneRef.current = {
          dispose() {
            cancelAnimationFrame(animId);
            controls.dispose();
            renderer.domElement.removeEventListener("pointermove", onPointer);
            renderer.domElement.removeEventListener("click", onClick);
            composer.dispose();
            renderer.dispose();
            scene.traverse((obj) => {
              if (obj instanceof THREE.Mesh) {
                obj.geometry?.dispose();
                if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
                else obj.material?.dispose();
              }
            });
          },
        };

        setWebglOk(true);
      } catch (e) {
        console.warn("HoloCar3D: WebGL init failed, falling back to 2D", e);
        if (!disposed) setWebglOk(false);
      }
    };

    init();
    return () => {
      disposed = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [body]);

  // ── resize ──
  useEffect(() => {
    if (!webglOk) return;
    const onResize = () => {
      const el = containerRef.current;
      if (!el) return;
      const w = el.clientWidth || 390;
      const h = Math.round(w * 0.6);
      // canvas size is handled by renderer.setSize in the init block; for simplicity, re-mount on significant resize
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [webglOk]);

  return (
    <div ref={containerRef} className="ht-holo-wrap" data-testid="holocar">
      {webglOk !== false && (
        <canvas ref={canvasRef} className="ht-holo-canvas" aria-label={`3D hologram view of a ${body}`} />
      )}
      <button
        type="button"
        className="ht-holo-toggle"
        onClick={onToggle2D}
      >
        2D Map
      </button>
    </div>
  );
});

export default HoloCar3D;

// ── Zone coordinate mapping for tests ──
export function holoZonePosition(body: Body, zone: Zone): [number, number, number] {
  const [sx, sy] = zoneAt(body, zone);
  return svgTo3D(sx, sy);
}

// ── WebGL availability probe (sync, for initial render decision) ──
export function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}