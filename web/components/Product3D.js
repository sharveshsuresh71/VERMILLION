"use client";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

// Brushed-metal micro texture so the hub catches light like real anodised aluminium.
function brushedTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = "#808080";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) {
    const y = Math.random() * 512;
    const v = 110 + Math.random() * 60;
    g.strokeStyle = `rgba(${v},${v},${v},${0.15 + Math.random() * 0.25})`;
    g.lineWidth = 0.6 + Math.random() * 1.2;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(512, y + (Math.random() - 0.5) * 2);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  return t;
}

export default function Product3D() {
  const mount = useRef(null);
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    const el = mount.current;
    if (!el) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setStatus("nogl");
      return;
    }
    setStatus("ready");

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = null;
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    camera.position.set(3.2, 2.1, 5.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 3.5;
    controls.maxDistance = 9;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.target.set(0, 0.5, 0);
    controls.autoRotate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    controls.autoRotateSpeed = 0.6;

    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(4, 7, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -3;
    key.shadow.camera.right = 3;
    key.shadow.camera.top = 3;
    key.shadow.camera.bottom = -3;
    key.shadow.bias = -0.0005;
    key.shadow.radius = 4;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xff4a5a, 1.6);
    rim.position.set(-5, 3, -4);
    scene.add(rim);

    // ---- the hub: lathe-turned body with a rounded shoulder ----
    const body = new THREE.Group();
    scene.add(body);

    const brushed = brushedTexture();
    const anodised = new THREE.MeshPhysicalMaterial({
      color: 0x1b1c1f,
      metalness: 0.9,
      roughness: 0.32,
      roughnessMap: brushed,
      clearcoat: 0.6,
      clearcoatRoughness: 0.2,
    });
    const hubPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(R - 0.18, 0),
      new THREE.Vector2(R, 0.08),
      new THREE.Vector2(R, H - 0.18),
      new THREE.Vector2(R - 0.12, H),
      new THREE.Vector2(0, H),
    ];
    const hubGeo = new THREE.LatheGeometry(
      new THREE.SplineCurve(hubPts).getPoints(60),
      128
    );
    const hub = new THREE.Mesh(hubGeo, anodised);
    hub.castShadow = true;
    hub.receiveShadow = true;
    body.add(hub);

    // ---- glowing red light ring around the waist ----
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xe0313f,
      emissive: 0xe0313f,
      emissiveIntensity: 2.2,
      roughness: 0.25,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R + 0.01, 0.028, 24, 180), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.45;
    body.add(ring);

    // ---- glass dome with real transmission and refraction ----
    const glass = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0,
      roughness: 0.04,
      transmission: 1,
      thickness: 0.35,
      ior: 1.45,
      transparent: true,
      opacity: 1,
      clearcoat: 1,
      envMapIntensity: 1.2,
    });
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.72, 96, 64, 0, Math.PI * 2, 0, Math.PI / 2),
      glass
    );
    dome.position.y = H;
    dome.castShadow = false;
    body.add(dome);

    // ---- an inner core, the agent's brain, glowing red behind the glass ----
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.26, 2),
      new THREE.MeshStandardMaterial({
        color: 0xe0313f,
        emissive: 0xff3b4b,
        emissiveIntensity: 1.4,
        roughness: 0.4,
        metalness: 0,
      })
    );
    core.position.y = H + 0.12;
    body.add(core);

    // ---- four status LEDs on the top shoulder, two lit (approved gates) ----
    const ledOn = new THREE.MeshStandardMaterial({ color: 0x9be3b1, emissive: 0x3dbf6c, emissiveIntensity: 2 });
    const ledOff = new THREE.MeshStandardMaterial({ color: 0x2a2b2f, roughness: 0.5 });
    for (let i = 0; i < 4; i++) {
      const a = -0.9 + i * 0.6;
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 24, 16), i < 2 ? ledOn : ledOff);
      led.position.set(Math.cos(a) * 0.95, 0.2, Math.sin(a) * 0.95);
      body.add(led);
    }

    // ---- floor: soft contact shadow, no hard edges ----
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(4.5, 64),
      new THREE.ShadowMaterial({ opacity: 0.22 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.001;
    floor.receiveShadow = true;
    scene.add(floor);

    function resize() {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    let raf = 0;
    const clock = new THREE.Clock();
    const loop = () => {
      const t = clock.getElapsedTime();
      ringMat.emissiveIntensity = 2 + Math.sin(t * 1.6) * 0.25;
      core.rotation.y = t * 0.4;
      core.rotation.x = t * 0.25;
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      pmrem.dispose();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div className="product-stage" ref={mount} aria-label="Interactive 3D model of the Vermillion hub">
      {status === "nogl" && (
        <p className="product-note">3D view needs WebGL. Your browser does not support it.</p>
      )}
    </div>
  );
}
