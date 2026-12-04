import { useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import { MathUtils, type Group } from 'three';
import type { MotionValue } from 'framer-motion';

type StageProps = { progress: MotionValue<number>; reduced: boolean; architecture?: boolean };

function Sculpture({ progress, reduced, architecture }: StageProps) {
  const group = useRef<Group>(null);
  const width = useThree(state => state.viewport.width);
  useFrame(({ pointer, clock }, delta) => {
    const object = group.current;
    if (!object || reduced) return;
    object.rotation.y = MathUtils.damp(object.rotation.y, progress.get() * 1.6 - 0.8 + pointer.x * 0.22, 5, delta);
    object.rotation.x = MathUtils.damp(object.rotation.x, -0.14 - pointer.y * 0.18, 5, delta);
    object.position.y = Math.sin(clock.elapsedTime * 1.15) * 0.09;
  });
  return <group ref={group} scale={Math.min(1, width / 5)} rotation={architecture ? [0.22, -0.38, 0.05] : [-0.14, -0.32, 0]}>
    {architecture ? <>
      {[-0.48, 0, 0.48].map((height, index) => <RoundedBox key={height} args={[2.45, 0.24, 1.65]}
        position={[0, height, 0]} rotation={[0, index * 0.19, 0]} radius={0.09} smoothness={3}>
        <meshPhysicalMaterial color={['#1945a2', '#d9eaff', '#689fff'][index]} metalness={0.28} roughness={0.32} clearcoat={0.45} />
      </RoundedBox>)}
      {[-0.68, 0.68].map(x => <mesh key={x} position={[x, 0.66, 0.28]}>
        <sphereGeometry args={[0.105, 18, 12]} />
        <meshStandardMaterial color="#e7f5ff" emissive="#4b99ff" emissiveIntensity={0.65} />
      </mesh>)}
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
  return <Canvas camera={{ position: props.architecture ? [0, 1.05, 4.6] : [0, 0, 5.8], fov: 43 }}
    dpr={[1, props.architecture ? 1.25 : 1.5]} frameloop={props.reduced ? 'demand' : 'always'} fallback={null}>
    <ambientLight intensity={0.65} /><directionalLight position={[3, 4, 5]} color={props.architecture ? '#f1f7ff' : '#ffddad'} intensity={3} />
    <pointLight position={[-3, 1, 1]} color={props.architecture ? '#7cb8ff' : '#86d8ae'} intensity={23} />
    <Sculpture {...props} />
  </Canvas>;
}
