import { useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { MathUtils, type Group } from 'three';
import type { MotionValue } from 'framer-motion';

type StageProps = {
  progress: MotionValue<number>;
  reduced: boolean;
  architecture?: boolean;
  activeHotspot?: number | null;
};

const hotspotNodes: Array<[number, number, number]> = [
  [-1.32, 0.72, 0.56],
  [1.32, 0.72, -0.44],
  [-1.26, -0.58, -0.46],
  [1.28, -0.56, 0.54],
];

const architecturePlates = [
  { y: -0.54, rotY: -0.14, args: [2.55, 0.16, 1.75] as [number, number, number], color: '#1D4ED8', roughness: 0.24, metalness: 0.35 },
  { y: 0, rotY: 0.12, args: [2.72, 0.18, 1.88] as [number, number, number], color: '#FFFFFF', roughness: 0.16, metalness: 0.12 },
  { y: 0.54, rotY: 0.34, args: [2.35, 0.14, 1.62] as [number, number, number], color: '#EBF2FA', roughness: 0.18, metalness: 0.22 },
] as const;

function Sculpture({ progress, reduced, architecture, activeHotspot = null }: StageProps) {
  const group = useRef<Group>(null);
  const rings = useRef<Group>(null);
  const width = useThree(state => state.viewport.width);
  useFrame(({ pointer, clock }, delta) => {
    const object = group.current;
    if (!object) return;
    const scrollProgress = progress.get();
    if (reduced) {
      object.rotation.y = architecture ? scrollProgress * 0.9 - 0.45 : -0.32;
      object.rotation.x = architecture ? 0.22 : -0.14;
      object.position.y = 0;
      return;
    }
    const targetY = (architecture ? -0.48 : -0.8) + scrollProgress * 1.55 + pointer.x * 0.28;
    const targetX = (architecture ? 0.2 : -0.14) - pointer.y * 0.2;
    object.rotation.y = MathUtils.damp(object.rotation.y, targetY, 4.5, delta);
    object.rotation.x = MathUtils.damp(object.rotation.x, targetX, 4.5, delta);
    object.position.y = Math.sin(clock.elapsedTime * 1.05) * 0.08;
    if (rings.current) {
      rings.current.rotation.z = clock.elapsedTime * 0.16;
    }
  });
  return <group ref={group} scale={Math.min(1, width / 4.8)} rotation={architecture ? [0.2, -0.45, 0.04] : [-0.14, -0.32, 0]}>
    {architecture ? <>
      {architecturePlates.map(plate => <RoundedBox key={plate.y} args={plate.args}
        position={[0, plate.y, 0]} rotation={[0, plate.rotY, 0]} radius={0.075} smoothness={4}>
        <meshPhysicalMaterial color={plate.color} metalness={plate.metalness} roughness={plate.roughness}
          clearcoat={0.6} clearcoatRoughness={0.18} />
      </RoundedBox>)}
      <group ref={rings} rotation={[Math.PI / 2.4, 0.22, 0]}>
        <mesh>
          <torusGeometry args={[1.62, 0.018, 16, 112]} />
          <meshStandardMaterial color="#CBD5E1" metalness={0.78} roughness={0.22} />
        </mesh>
        <mesh rotation={[0.48, 0.42, 0]}>
          <torusGeometry args={[1.92, 0.014, 16, 112]} />
          <meshStandardMaterial color="#0284C7" metalness={0.55} roughness={0.25} />
        </mesh>
      </group>
      <mesh position={[0, 0.02, 0]}>
        <sphereGeometry args={[0.28, 32, 24]} />
        <meshPhysicalMaterial color="#FFFFFF" emissive="#0284C7" emissiveIntensity={0.55} metalness={0.2} roughness={0.14} clearcoat={0.8} />
      </mesh>
      {hotspotNodes.map((position, index) => {
        const selected = activeHotspot === index;
        return <mesh key={index} position={position} scale={selected ? 1.38 : 1}>
          <sphereGeometry args={[0.105, 24, 18]} />
          <meshStandardMaterial color={selected ? '#FFFFFF' : '#EBF2FA'}
            emissive={selected ? '#1D4ED8' : '#0284C7'}
            emissiveIntensity={selected ? 1.25 : 0.65}
            metalness={0.25} roughness={0.18} />
        </mesh>;
      })}
    </> : <>
    <RoundedBox args={[3, 2.15, 0.2]} radius={0.11} smoothness={4}>
      <meshPhysicalMaterial color="#273b2d" metalness={0.5} roughness={0.32} clearcoat={0.35} />
    </RoundedBox>
    {[0.36, 0.59, 0.83].map((radius, index) => <mesh key={radius} position={[0, 0, 0.16 + index * 0.04]}>
      <torusGeometry args={[radius, 0.023, 12, 96]} />
      <meshStandardMaterial color={index === 1 ? '#e2b672' : '#73927b'} metalness={0.68} roughness={0.33} />
    </mesh>)}
    <mesh position={[0, 0, 0.21]}><sphereGeometry args={[0.18, 24, 16]} /><meshStandardMaterial color="#f0bc74" emissive="#a46a30" emissiveIntensity={0.45} /></mesh>
    </>}
  </group>;
}

export default function ProductStage3D(props: StageProps) {
  return <Canvas camera={{ position: props.architecture ? [0, 0.95, 5.2] : [0, 0, 5.8], fov: 40 }}
    gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
    dpr={[1, props.architecture ? 1.5 : 1.5]} frameloop={props.reduced ? 'demand' : 'always'} fallback={null}>
    <ambientLight intensity={props.architecture ? 1.05 : 0.65} />
    <directionalLight position={[4, 6, 5]} color={props.architecture ? '#FFFFFF' : '#ffddad'} intensity={props.architecture ? 2.4 : 3} />
    <directionalLight position={[-4, -2, 3]} color={props.architecture ? '#BAE6FD' : '#86d8ae'} intensity={props.architecture ? 1.2 : 0.4} />
    <pointLight position={[-3, 1.5, 2]} color={props.architecture ? '#0284C7' : '#86d8ae'} intensity={props.architecture ? 14 : 23} />
    <pointLight position={[2.8, -1.2, 2]} color={props.architecture ? '#1D4ED8' : '#86d8ae'} intensity={props.architecture ? 10 : 0} />
    <Sculpture {...props} />
  </Canvas>;
}
