import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { useInView, useReducedMotion, useScroll } from 'framer-motion';

const Stage = lazy(() => import('../canvas/ProductStage3D'));

class StageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

export function MobileArchitectureStage() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    const query = matchMedia('(max-width: 700px)');
    const update = () => setMobile(query.matches);
    update();
    if (query.addEventListener) query.addEventListener('change', update);
    else query.addListener(update);
    return () => {
      if (query.removeEventListener) query.removeEventListener('change', update);
      else query.removeListener(update);
    };
  }, []);

  return <div className="matrix-mobile-stage relative overflow-hidden" ref={ref} aria-hidden="true">
    <div className="matrix-mobile-core"><i /><i /><i /></div>
    {mobile && inView && !reduced && typeof WebGL2RenderingContext !== 'undefined' &&
      <div className="absolute inset-0">
        <StageBoundary><Suspense fallback={null}>
          <Stage architecture progress={scrollYProgress} reduced={false} />
        </Suspense></StageBoundary>
      </div>}
  </div>;
}
