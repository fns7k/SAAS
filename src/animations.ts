import { useLayoutEffect, type RefObject } from 'react';
import { gsap } from 'gsap';

const motionPreference = '(prefers-reduced-motion: no-preference)';

export function enter(target: gsap.TweenTarget, options: {
  x?: number; y?: number; duration?: number; stagger?: number;
} = {}) {
  const { x = 0, y = 10, duration = 0.32, stagger = 0.045 } = options;
  return gsap.fromTo(target, { opacity: 0.45, x, y }, {
    opacity: 1, x: 0, y: 0, duration, stagger, ease: 'power2.out',
    overwrite: 'auto', clearProps: 'opacity,transform',
  });
}

export function useEntrance(ref: RefObject<HTMLElement | null>, selector: string, revision?: unknown, enabled = true) {
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !enabled) return;
    const media = gsap.matchMedia();
    media.add(motionPreference, () => {
      const targets = selector ? Array.from(root.querySelectorAll(selector)) : [root];
      if (targets.length) enter(targets);
    });
    return () => media.revert();
  }, [ref, selector, revision, enabled]);
}

export function usePanelTransition(ref: RefObject<HTMLElement | null>, revision?: unknown) {
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const media = gsap.matchMedia();
    media.add(motionPreference, () => {
      const page = root.querySelector('.vz-page-content');
      if (!page) return;
      const transition = gsap.fromTo(page, { autoAlpha: 0.72, y: 10 }, {
        autoAlpha: 1, y: 0, duration: 0.36, ease: 'power3.out',
        clearProps: 'opacity,visibility,transform',
      });
      return () => transition.kill();
    });
    return () => media.revert();
  }, [ref, revision]);
}

export function usePanelScrollMotion(ref: RefObject<HTMLElement | null>, revision?: unknown) {
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const media = gsap.matchMedia();
    media.add(motionPreference, () => {
      const progress = gsap.quickTo(root, '--vz-scroll-progress', { duration: 0.2, ease: 'power2.out' });
      const hero = root.querySelector<HTMLElement>('.vz-inbox-hero img');
      const parallax = hero
        ? gsap.quickSetter(hero, '--vz-hero-parallax', 'px')
        : undefined;
      const update = () => {
        const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
        progress(maxScroll > 0 ? gsap.utils.clamp(0, 1, window.scrollY / maxScroll) : 0);
        if (hero && parallax) {
          const heroTop = hero.parentElement?.getBoundingClientRect().top ?? 0;
          parallax(gsap.utils.clamp(-5, 5, -heroTop * 0.035));
        }
      };
      const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
      resize?.observe(root);
      window.addEventListener('scroll', update, { passive: true });
      window.addEventListener('resize', update);
      update();

      return () => {
        window.removeEventListener('scroll', update);
        window.removeEventListener('resize', update);
        resize?.disconnect();
        gsap.killTweensOf(root, '--vz-scroll-progress');
        root.style.removeProperty('--vz-scroll-progress');
        if (hero) {
          gsap.killTweensOf(hero, '--vz-hero-parallax');
          hero.style.removeProperty('--vz-hero-parallax');
        }
      };
    });
    return () => media.revert();
  }, [ref, revision]);
}

function enterViewport(targets: Element[]) {
  return enter(targets, { duration: 0.42, stagger: Math.min(0.055, 0.22 / targets.length) });
}

export function useViewportEntrance(
  ref: RefObject<HTMLElement | null>,
  selector: string,
  revision?: unknown,
  animate: (targets: Element[]) => gsap.core.Animation = enterViewport,
) {
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const media = gsap.matchMedia();
    media.add(motionPreference, () => {
      if (!('IntersectionObserver' in window)) {
        const targets = selector ? Array.from(root.querySelectorAll(selector)) : [root];
        if (root.matches(selector)) targets.unshift(root);
        if (targets.length) enterViewport(targets);
        return;
      }
      const observed = new WeakSet<Element>();
      const playing = new Set<gsap.core.Animation>();
      const observer = new IntersectionObserver(entries => {
        const targets = entries.filter(entry => entry.isIntersecting && entry.target.isConnected).map(entry => entry.target);
        targets.forEach(target => observer.unobserve(target));
        if (!targets.length) return;
        const tween = animate(targets);
        playing.add(tween);
        tween.eventCallback('onComplete', () => playing.delete(tween));
      }, { threshold: 0.05 });

      function scan(container: Element) {
        const targets = Array.from(container.querySelectorAll(selector));
        if (container.matches(selector)) targets.unshift(container);
        for (const target of targets) {
          if (observed.has(target)) continue;
          observed.add(target);
          observer.observe(target);
        }
      }

      scan(root);
      const changes = new MutationObserver(records => {
        for (const record of records) {
          for (const node of record.addedNodes) if (node instanceof Element) scan(node);
          for (const node of record.removedNodes) {
            if (!(node instanceof Element) || root.contains(node)) continue;
            observer.unobserve(node);
            node.querySelectorAll(selector).forEach(target => observer.unobserve(target));
          }
        }
      });
      changes.observe(root, { childList: true, subtree: true });

      return () => {
        observer.disconnect();
        changes.disconnect();
        playing.forEach(tween => tween.revert());
      };
    });
    return () => media.revert();
  }, [ref, selector, revision, animate]);
}

export function useDisclosureEntrance(ref: RefObject<HTMLElement | null>, selector: string, revision?: unknown) {
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const media = gsap.matchMedia();
    media.add(motionPreference, () => {
      const playing = new Map<HTMLDetailsElement, gsap.core.Tween>();
      function onToggle(event: Event) {
        const details = event.target;
        if (!(details instanceof HTMLDetailsElement)) return;
        playing.get(details)?.revert();
        playing.delete(details);
        const panel = details.querySelector(selector);
        if (!details.open || !panel) return;
        const tween = enter(panel, { y: -4, duration: 0.24 });
        playing.set(details, tween);
        tween.eventCallback('onComplete', () => playing.delete(details));
      }
      root.addEventListener('toggle', onToggle, true);
      return () => {
        root.removeEventListener('toggle', onToggle, true);
        playing.forEach(tween => tween.revert());
      };
    });
    return () => media.revert();
  }, [ref, selector, revision]);
}
