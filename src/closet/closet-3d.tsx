// @ts-nocheck
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "./ui/button";
import { closetScene } from "./engine/closet-scene.js";

export default function Closet3D({ project }: { project: any }) {
  const host = useRef<HTMLDivElement>(null);
  const actions = useRef<any>(null);
  const [status, setStatus] = useState("Loading 3D view…");
  const [showOutline, setShowOutline] = useState(false);
  const [retry, setRetry] = useState(0);
  const model = useMemo(() => closetScene(project), [project]);
  const validRoom = Object.values(project.room).every(value => Number.isFinite(value) && Number(value) > 0);

  useEffect(() => {
    if (!host.current || !validRoom) return;
    let cancelled = false;
    let dispose = () => {};
    setStatus("Loading 3D view…");
    Promise.all([import("three"), import("three/addons/controls/OrbitControls.js")]).then(([T, { OrbitControls }]) => {
      if (cancelled || !host.current) return;
      const container = host.current;
      const renderer = new T.WebGLRenderer({ antialias: true, alpha: false });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setClearColor(0xf0f3f5);
      renderer.domElement.setAttribute("aria-label", "Interactive 3D closet. Drag to rotate; scroll or pinch to zoom. Use the buttons for keyboard control.");
      renderer.domElement.setAttribute("role", "img");
      container.appendChild(renderer.domElement);
      const scene = new T.Scene();
      const camera = new T.PerspectiveCamera(40, 1, .1, 10000);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.maxPolarAngle = Math.PI / 2 - .02;
      controls.minDistance = 10;
      const resources: any[] = [];
      const remember = (value: any) => { resources.push(value); return value; };
      const white = remember(new T.MeshStandardMaterial({ color: 0xf8f6ef, roughness: .7 }));
      const drawerMaterial = remember(new T.MeshStandardMaterial({ color: 0xe4ddce, roughness: .65 }));
      const metal = remember(new T.MeshStandardMaterial({ color: 0x84929c, metalness: .65, roughness: .3 }));
      const fixedMaterial = remember(new T.MeshStandardMaterial({ color: 0x7e9eac, roughness: .65 }));
      const edgeMaterial = remember(new T.LineBasicMaterial({ color: 0x68737a, transparent: true, opacity: .45 }));
      const contents = new T.Group();
      for (const item of model.boxes) {
        const geometry = remember(new T.BoxGeometry(...item.size));
        const mesh = new T.Mesh(geometry, item.kind === "hardware" ? metal : item.kind === "drawer" ? drawerMaterial : item.kind === "fixed" ? fixedMaterial : white);
        mesh.position.set(...item.center);
        mesh.add(new T.LineSegments(remember(new T.EdgesGeometry(geometry)), edgeMaterial));
        contents.add(mesh);
      }
      for (const rod of model.rods) {
        const start = new T.Vector3(...rod.start), end = new T.Vector3(...rod.end);
        const direction = end.clone().sub(start);
        const mesh = new T.Mesh(remember(new T.CylinderGeometry(rod.radius, rod.radius, direction.length(), 20)), metal);
        mesh.position.copy(start.clone().add(end).multiplyScalar(.5));
        mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), direction.normalize());
        contents.add(mesh);
      }
      scene.add(contents);
      const outlines = new T.Group();
      for (const line of model.outlines) {
        const geometry = remember(new T.BufferGeometry().setFromPoints(line.points.map((point: number[]) => new T.Vector3(...point))));
        const material = remember(new T.LineBasicMaterial({ color: line.kind === "door" ? 0xa77638 : line.kind === "window" ? 0x2483ab : 0x89959e }));
        const mesh = new T.Line(geometry, material);
        if (line.kind) scene.add(mesh); else outlines.add(mesh);
      }
      outlines.visible = showOutline;
      scene.add(outlines);
      const floor = new T.Mesh(remember(new T.PlaneGeometry(project.room.width, project.room.length)), remember(new T.MeshStandardMaterial({ color: 0xd8dfe1, roughness: 1 })));
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(project.room.width / 2, -.05, project.room.length / 2);
      scene.add(floor);
      scene.add(new T.HemisphereLight(0xffffff, 0x687886, 2.3));
      const light = new T.DirectionalLight(0xffffff, 2.7);
      light.position.set(-100, 250, 180);
      scene.add(light);
      const bounds = new T.Box3().setFromObject(contents);
      if (bounds.isEmpty()) bounds.set(new T.Vector3(0, 0, 0), new T.Vector3(project.room.width, project.room.height, project.room.length));
      const center = bounds.getCenter(new T.Vector3());
      const size = bounds.getSize(new T.Vector3());
      const extent = Math.max(size.x, size.y, size.z, 20);
      const render = () => renderer.render(scene, camera);
      const reset = (top = false) => {
        controls.target.copy(center);
        const distance = extent * 1.9 / Math.min(1, camera.aspect);
        camera.position.copy(center).add(top ? new T.Vector3(.01, distance * 1.4, .01) : new T.Vector3(distance * .65, distance * .5, distance));
        camera.far = Math.max(10000, distance * 10);
        camera.updateProjectionMatrix();
        controls.update(); render();
      };
      const rotate = (angle: number) => {
        camera.position.sub(controls.target).applyAxisAngle(new T.Vector3(0, 1, 0), angle).add(controls.target);
        controls.update(); render();
      };
      const zoom = (factor: number) => {
        camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target);
        controls.update(); render();
      };
      actions.current = { reset, rotate, zoom, outline: (visible: boolean) => { outlines.visible = visible; render(); } };
      controls.addEventListener("change", render);
      const resize = () => {
        const width = Math.max(container.clientWidth, 1), height = Math.max(container.clientHeight, 1);
        camera.aspect = width / height; camera.updateProjectionMatrix();
        renderer.setSize(width, height); render();
      };
      const observer = new ResizeObserver(resize);
      observer.observe(container);
      const lost = (event: Event) => { event.preventDefault(); setStatus("3D graphics were interrupted. Reload the view to try again."); };
      renderer.domElement.addEventListener("webglcontextlost", lost);
      dispose = () => {
        observer.disconnect(); controls.dispose();
        renderer.domElement.removeEventListener("webglcontextlost", lost);
        resources.forEach(value => value.dispose()); renderer.dispose(); renderer.domElement.remove();
        actions.current = null;
      };
      resize(); reset(); setStatus("");
    }).catch(() => { if (!cancelled) setStatus("3D is unavailable in this browser. Try enabling hardware acceleration or use another browser. Your design is still available in Room plan and the Detailed editor."); });
    return () => { cancelled = true; dispose(); };
  // The outline toggle updates the existing scene without resetting the camera.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, validRoom, retry]);

  return <section className="closet-3d">
    <div className="three-heading"><div><p className="eyebrow">Your finished layout</p><h2>{project.name} · 3D view</h2><p>Drag to look around. Scroll or pinch to zoom. Right-drag to pan.</p></div>
      <Button variant="outline" onClick={() => actions.current?.reset()}>Reset view</Button></div>
    <div className="three-controls" aria-label="3D view controls">
      <Button variant="outline" onClick={() => actions.current?.rotate(-Math.PI / 8)}>Rotate left</Button>
      <Button variant="outline" onClick={() => actions.current?.rotate(Math.PI / 8)}>Rotate right</Button>
      <Button variant="outline" onClick={() => actions.current?.zoom(.8)}>Zoom in</Button>
      <Button variant="outline" onClick={() => actions.current?.zoom(1.25)}>Zoom out</Button>
      <Button variant="outline" onClick={() => actions.current?.reset(true)}>Top view</Button>
      <Button variant="outline" aria-pressed={showOutline} onClick={() => { setShowOutline(!showOutline); actions.current?.outline(!showOutline); }}>{showOutline ? "Hide" : "Show"} room outline</Button>
    </div>
    {!validRoom ? <p role="status">Enter positive room dimensions to see the 3D view. Your existing sections have not changed.</p> : <>
      <div className="three-canvas" ref={host} />
      {status && <div className="three-status" role="status">{status}{!status.startsWith("Loading") && <Button variant="outline" onClick={() => setRetry(value => value + 1)}>Reload 3D view</Button>}</div>}
      {!model.boxes.length && !model.rods.length && <p>Add sections in Storage needs or the Detailed editor to see your closet here.</p>}
      {model.omitted > 0 && <p role="status">Some parts have invalid dimensions and cannot be shown. Review the geometry warnings in the Detailed editor.</p>}
    </>}
    <p className="three-note">Based on your current saved dimensions. White finish, rod diameter, and solid drawer volumes are visual references; hardware and finishes are not specified. Doors and windows appear as outlines. Written build dimensions and Eigsti field verification govern construction.</p>
  </section>;
}
