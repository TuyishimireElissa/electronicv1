// React Three Fiber variant with the same visible content, for bundle-size comparison only.
import { createRoot } from 'react-dom/client';
import { Canvas } from '@react-three/fiber';

function Scene() {
  return (
    <>
      <directionalLight intensity={2} />
      <mesh>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={0x3399aa} />
      </mesh>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <Canvas style={{ width: 320, height: 240 }} camera={{ position: [0, 0, 3], fov: 50 }}>
    <Scene />
  </Canvas>,
);
