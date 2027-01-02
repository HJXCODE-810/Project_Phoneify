import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { CanvasTexture, SRGBColorSpace } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

function Phone({ surfaces, angle, dents }) {
  const { scene } = useLoader(GLTFLoader, '/phoneify-hero/preview.glb');
  const phone = useRef();
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => { invalidate(); }, [angle, invalidate]);
  const maps = useMemo(() => surfaces.map(surface => {
    const texture = new CanvasTexture(surface);
    texture.flipY = false;
    texture.colorSpace = SRGBColorSpace;
    return texture;
  }), [surfaces]);
  useEffect(() => () => maps.forEach(texture => texture.dispose()), [maps]);
  useFrame(({ invalidate }, dt) => {
    const rotation = phone.current.rotation;
    const difference = angle - rotation.y;
    const gap = Math.atan2(Math.sin(difference), Math.cos(difference));
    if (Math.abs(gap) < .002 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      rotation.y = angle;
    } else {
      rotation.y += gap * (1 - Math.exp(-16 * Math.min(dt, .05)));
      invalidate();
    }
  });
  return <group ref={phone} rotation={[-.07, 0, -.055]}>
    {scene.children.map(part => {
      const frame = part.name === 'Frame';
      const metal = frame || part.name.startsWith('Button');
      const map = maps[part.name === 'Display' ? 0 : 1];
      return <mesh key={part.uuid} geometry={part.geometry} position={part.position}
        quaternion={part.quaternion} scale={part.scale}
        morphTargetInfluences={frame ? [Number(dents === 1), Number(dents === 2)] : undefined}>
        {metal ? <meshStandardMaterial color="#90899c" metalness={.56} roughness={.34} /> :
          <meshStandardMaterial map={map} emissiveMap={map} emissive="white" emissiveIntensity={.65}
            color="#737373" roughness={.29} metalness={.18} />}
      </mesh>;
    })}
  </group>;
}

export default function TradeInViewer({ onLost, ...props }) {
  return <Canvas frameloop="demand" dpr={[1, 1.75]} camera={{ position: [0, 0, 7], fov: 35 }}
    onCreated={({ gl }) => gl.domElement.addEventListener('webglcontextlost', onLost, { once: true })}>
    <ambientLight intensity={1.3} />
    <directionalLight position={[-4, 5, 3]} intensity={2.2} color="#ded3ff" />
    <directionalLight position={[3, 1, -3]} intensity={2.6} color="#a0ffeb" />
    <directionalLight position={[4, -2, 4]} intensity={1.3} />
    <Phone {...props} />
  </Canvas>;
}
