import { useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { MathUtils, type Group } from 'three';
import type { MotionValue } from 'framer-motion';

function Sculpture({ progress, reduced }: { progress: MotionValue<number>; reduced: boolean }) {
  const group = useRef<Group>(null);
  const width = useThree(state => state.viewport.width);
  useFrame(({ pointer, clock }, delta) => {
    const object = group.current;
    if (!object || reduced) return;
    object.rotation.y = MathUtils.damp(object.rotation.y, progress.get() * 1.6 - 0.8 + pointer.x * 0.22, 5, delta);
    object.rotation.x = MathUtils.damp(object.rotation.x, -0.14 - pointer.y * 0.18, 5, delta);
    object.position.y = Math.sin(clock.elapsedTime * 1.15) * 0.09;
  });
  return <group ref={group} scale={Math.min(1, width / 5)} rotation={[-0.14, -0.32, 0]}>
    <RoundedBox args={[3, 2.15, 0.2]} radius={0.11} smoothness={4}>
      <meshPhysicalMaterial color="#273b2d" metalness={0.5} roughness={0.32} clearcoat={0.35} />
    </RoundedBox>
    {[0.36, 0.59, 0.83].map((radius, index) => <mesh key={radius} position={[0, 0, 0.16 + index * 0.04]}>
      <torusGeometry args={[radius, 0.023, 12, 96]} />
      <meshStandardMaterial color={index === 1 ? '#e2b672' : '#73927b'} metalness={0.68} roughness={0.33} />
    </mesh>)}
    <mesh position={[0, 0, 0.21]}><sphereGeometry args={[0.18, 24, 16]} /><meshStandardMaterial color="#f0bc74" emissive="#a46a30" emissiveIntensity={0.45} /></mesh>
  </group>;
}

export default function ProductStage3D(props: { progress: MotionValue<number>; reduced: boolean }) {
  return <Canvas camera={{ position: [0, 0, 5.8], fov: 43 }} dpr={[1, 1.5]} frameloop={props.reduced ? 'demand' : 'always'} fallback={null}>
    <ambientLight intensity={0.65} /><directionalLight position={[3, 4, 5]} color="#ffddad" intensity={3} />
    <pointLight position={[-3, 1, 1]} color="#86d8ae" intensity={23} />
    <Sculpture {...props} />
  </Canvas>;
}
