import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { gsap } from 'gsap';
import { enter, useViewportEntrance } from '../../animations';

export function Modal({ label, onClose, className, children }: {
  label: string;
  onClose: () => void;
  className: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useViewportEntrance(dialog, '.cd-lead-form > :is(h2, input, select, textarea), .cd-lead-success > *');
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (!element.open) element.showModal();
    const media = gsap.matchMedia();
    media.add('(prefers-reduced-motion: no-preference)', () => {
      const drawer = element.classList.contains('vz-drawer');
      gsap.fromTo(element, { '--dialog-backdrop-opacity': 0 }, {
        '--dialog-backdrop-opacity': 1, duration: 0.26, ease: 'power2.out', clearProps: '--dialog-backdrop-opacity',
      });
      enter(element, drawer ? { x: -24, y: 0, duration: 0.3 } : { y: 12, duration: 0.28 });
    });
    return () => {
      media.revert();
      if (element.open) element.close();
    };
  }, []);

  return <dialog ref={dialog} data-motion-dialog className={className} aria-label={label}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
    }}>
    {children}
  </dialog>;
}
