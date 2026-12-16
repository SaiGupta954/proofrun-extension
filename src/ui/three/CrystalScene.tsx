import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * The "checkmark crystal": a faceted glass gem with a glowing check suspended
 * inside, plus a slow orbit ring. Loaded lazily; only used on onboarding and
 * empty states so the running view never pays for WebGL.
 */
function Crystal({ animate }: { animate: boolean }) {
  const group = useRef<THREE.Group>(null);
  const gem = useMemo(() => new THREE.OctahedronGeometry(1.1, 0), []);
  const edges = useMemo(() => new THREE.EdgesGeometry(gem), [gem]);

  useFrame(({ clock }, delta) => {
    if (!group.current || !animate) return;
    group.current.rotation.y += delta * 0.35;
    group.current.position.y = Math.sin(clock.elapsedTime * 0.9) * 0.06;
  });

  return (
    <group ref={group} rotation={[0.08, 0.6, 0]}>
      <mesh geometry={gem} scale={[1, 1.32, 1]}>
        <meshPhysicalMaterial
          color="#d8d0ff"
          transmission={1}
          thickness={1.4}
          roughness={0.06}
          ior={1.5}
          iridescence={0.9}
          iridescenceIOR={1.3}
          clearcoat={1}
          clearcoatRoughness={0.1}
          attenuationColor="#7c3aed"
          attenuationDistance={2.2}
          flatShading
        />
      </mesh>
      <lineSegments geometry={edges} scale={[1.001, 1.321, 1.001]}>
        <lineBasicMaterial color="#c4b5fd" transparent opacity={0.35} />
      </lineSegments>
      {/* The check, built from two capsules meeting at the elbow. */}
      <group position={[-0.06, -0.08, 0]} rotation={[0, 0, 0]}>
        <mesh position={[-0.2, 0, 0]} rotation={[0, 0, Math.PI / 4]}>
          <capsuleGeometry args={[0.085, 0.36, 8, 16]} />
          <meshStandardMaterial
            color="#ecfdf5"
            emissive="#6ee7b7"
            emissiveIntensity={2.4}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0.17, 0.2, 0]} rotation={[0, 0, -Math.PI / 5.2]}>
          <capsuleGeometry args={[0.085, 0.78, 8, 16]} />
          <meshStandardMaterial
            color="#ecfdf5"
            emissive="#6ee7b7"
            emissiveIntensity={2.4}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  );
}

function Orbit({ animate }: { animate: boolean }) {
  const ring = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (ring.current && animate) ring.current.rotation.z += delta * 0.25;
  });
  return (
    <group rotation={[1.2, 0.2, 0]}>
      <group ref={ring}>
        <mesh>
          <torusGeometry args={[1.95, 0.006, 8, 160]} />
          <meshBasicMaterial color="#8b5cf6" transparent opacity={0.45} />
        </mesh>
        {[0, 2.1, 4.2].map((a, i) => (
          <mesh key={a} position={[Math.cos(a) * 1.95, Math.sin(a) * 1.95, 0]}>
            <sphereGeometry args={[i === 0 ? 0.07 : 0.045, 24, 24]} />
            <meshStandardMaterial
              color={i === 0 ? '#a7f3d0' : '#c4b5fd'}
              emissive={i === 0 ? '#34d399' : '#8b5cf6'}
              emissiveIntensity={2}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}

export default function CrystalScene({ animate }: { animate: boolean }) {
  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [0, 0, 5.2], fov: 38 }}
      gl={{ alpha: true, antialias: true, powerPreference: 'low-power' }}
      frameloop={animate ? 'always' : 'demand'}
    >
      <ambientLight intensity={0.5} />
      <directionalLight position={[3, 4, 5]} intensity={2.4} />
      <pointLight position={[-3, -1, 2]} color="#8b5cf6" intensity={28} />
      <pointLight position={[3, -2, -1.5]} color="#3b82f6" intensity={24} />
      <pointLight position={[0, 0.2, 0.2]} color="#34d399" intensity={3} distance={2} />
      <Crystal animate={animate} />
      <Orbit animate={animate} />
    </Canvas>
  );
}
