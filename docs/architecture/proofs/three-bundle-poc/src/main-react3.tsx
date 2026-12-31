// React + three.js with no React Three Fiber: the imperative wrapper that the proposed architecture uses.
import { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';

function ThreeView() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(320, 240, false);
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.DirectionalLight(0xffffff, 2)); scene.add(new THREE.AmbientLight(0xffffff, 1.5));
    const camera = new THREE.PerspectiveCamera(50, 320 / 240, 0.1, 100);
    camera.position.set(0, 0, 3);
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x3399aa })));
    renderer.render(scene, camera);
    return () => {
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);
  return <div ref={ref} style={{ width: 320, height: 240 }} />;
}

createRoot(document.getElementById('root')!).render(<ThreeView />);
