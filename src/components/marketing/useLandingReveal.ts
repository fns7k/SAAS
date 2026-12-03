import { useLayoutEffect, type RefObject } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useDisclosureEntrance, useEntrance, useViewportEntrance } from '../../animations';

gsap.registerPlugin(ScrollTrigger);

function revealSection(targets: Element[]) {
  const timeline = gsap.timeline({ defaults: { ease: 'power3.out' } });
  const gap = Math.min(0.1, 0.25 / targets.length);
  const clearProps = 'opacity,transform';

  targets.forEach((target, index) => {
    const start = index * gap;
    const children = gsap.utils.selector(target);

    if (target.matches('.cd-section-heading')) {
      timeline.from(children('.cd-site-kicker'), { opacity: 0.25, x: -12, duration: 0.36, clearProps }, start)
        .fromTo(children('h2'), { clipPath: 'inset(0 0 100% 0)', y: 9 }, {
          clipPath: 'inset(0 0 0% 0)', y: 0, duration: 0.62, clearProps: 'clipPath,transform',
        }, start + 0.07);
    } else if (target.matches('.cd-steps > div')) {
      timeline.from(target, { opacity: 0.2, x: 20, duration: 0.48, clearProps }, start)
        .from(children('b'), { opacity: 0.2, yPercent: 55, duration: 0.38, clearProps }, start + 0.1);
    } else if (target.matches('.cd-plans article')) {
      timeline.from(target, { opacity: 0.25, y: 15, duration: 0.48, clearProps }, start)
        .fromTo(children('.cd-price'), { clipPath: 'inset(0 100% 0 0)' }, {
          clipPath: 'inset(0 0% 0 0)', duration: 0.65, clearProps: 'clipPath',
        }, start + 0.1);
      const badge = children('.cd-plan-badge');
      if (badge.length) {
        timeline.from(badge, { opacity: 0, scale: 0.65, duration: 0.48, ease: 'back.out(2)', clearProps }, start + 0.28);
      }
    } else if (target.matches('.cd-faq-item')) {
      timeline.from(target, { '--cd-faq-rule': 0, duration: 0.48, clearProps: '--cd-faq-rule' }, start)
        .from(children('summary'), { opacity: 0.2, x: -9, duration: 0.35, clearProps }, start + 0.06);
    } else if (target.matches('.cd-footer-inner > *')) {
      timeline.from(target, { opacity: 0.2, x: index % 2 === 0 ? -12 : 12, duration: 0.5, clearProps }, start);
    } else {
      timeline.from(target, { opacity: 0.15, y: 13, duration: 0.46, clearProps }, start);
    }
  });

  return timeline;
}

function revealFeatureCard(timeline: gsap.core.Timeline, card: HTMLElement, start: number) {
  const icon = card.querySelector('.cd-feature-icon');
  timeline
    .from(card, { opacity: 0.22, y: 12, duration: 0.45, clearProps: 'opacity,transform' }, start)
    .from(icon, { scale: 0.68, duration: 0.42, ease: 'back.out(1.7)', clearProps: 'transform' }, start + 0.04)
    .from(card.querySelectorAll('h3, p'), {
      opacity: 0.3, x: -5, duration: 0.32, stagger: 0.05, clearProps: 'opacity,transform',
    }, start + 0.12);
}

function addFeatureGridMotion(root: HTMLElement, media: gsap.MatchMedia) {
  const grid = root.querySelector('.cd-feature-grid-light');
  if (!grid) return;
  const cards = Array.from(grid.querySelectorAll<HTMLElement>('article'));
  const lines = Array.from(grid.querySelectorAll('.cd-feature-connections span'));

  media.add('(min-width: 921px) and (prefers-reduced-motion: no-preference)', () => {
    const [chat, ai, team, whatsapp, branding, management] = cards;
    const sequence = [chat, ai, team, management, branding, whatsapp];
    const timeline = gsap.timeline({
      defaults: { ease: 'power2.out' },
      scrollTrigger: { trigger: grid, start: 'top 87%', once: true },
    });
    lines.forEach((line, index) => {
      timeline.from(line, {
        [index === 2 ? 'scaleY' : 'scaleX']: 0, duration: 0.19, clearProps: 'transform',
      }, index * 0.14 + 0.04);
    });
    sequence.forEach((card, index) => revealFeatureCard(timeline, card, index * 0.14));
  });

  media.add('(max-width: 920px) and (prefers-reduced-motion: no-preference)', () => {
    cards.forEach(card => {
      const timeline = gsap.timeline({
        defaults: { ease: 'power2.out' },
        scrollTrigger: { trigger: card, start: 'top 94%', once: true },
      });
      revealFeatureCard(timeline, card, 0);
    });
  });
}

export function useLandingReveal(site: RefObject<HTMLDivElement | null>, mockup: RefObject<HTMLDivElement | null>, menuOpen: boolean) {
  useEntrance(site, '.cd-navigation nav a, .cd-site-actions > *', menuOpen, menuOpen);
  useViewportEntrance(site, '[data-reveal]', undefined, revealSection);
  useDisclosureEntrance(site, ':scope > p');

  useLayoutEffect(() => {
    const root = site.current;
    const product = mockup.current;
    const hero = product?.closest<HTMLElement>('.cd-site-hero');
    if (!root || !product || !hero) return;

    const select = gsap.utils.selector(root);
    const media = gsap.matchMedia();
    addFeatureGridMotion(root, media);
    media.add('(prefers-reduced-motion: no-preference)', () => {
      const intro = gsap.timeline({ defaults: { ease: 'power3.out' } });
      intro
        .from(select('.cd-header-inner > *'), { opacity: 0, y: -7, duration: 0.32, stagger: 0.05, clearProps: 'opacity,transform' }, 0)
        .from(select('.cd-site-hero-copy > .cd-site-kicker'), { opacity: 0, y: 12, duration: 0.4, clearProps: 'opacity,transform' }, 0.06)
        .from(select('.cd-hero-line > span'), { yPercent: 105, duration: 0.68, stagger: 0.12, clearProps: 'transform' }, 0.12)
        .from(select('.cd-site-hero-copy > p:not(.cd-site-kicker), .cd-site-hero-actions > *, .cd-trust'), {
          opacity: 0, y: 15, duration: 0.5, stagger: 0.07, clearProps: 'opacity,transform',
        }, 0.28)
        .from(select('.cd-hero-scene'), { opacity: 0, y: 28, scale: 0.94, duration: 0.75, clearProps: 'opacity,transform' }, 0.15)
        .from(select('.cd-mockup-top i, .cd-demo-options button'), {
          opacity: 0, scale: 0.45, duration: 0.36, stagger: 0.055, clearProps: 'opacity,transform',
        }, 0.43)
        .from(select('.cd-demo-question'), { opacity: 0, x: -12, duration: 0.4, clearProps: 'opacity,transform' }, 0.62)
        .from(select('.cd-chat-card'), {
          opacity: 0, x: 16, scale: 0.96, duration: 0.48, ease: 'back.out(1.35)', clearProps: 'opacity,transform',
        }, 0.81);

      gsap.fromTo(select('.cd-reading-progress'), { scaleX: 0 }, {
        scaleX: 1,
        ease: 'none',
        scrollTrigger: { start: 0, end: 'max', scrub: 0.25 },
      });
      gsap.fromTo(select('.cd-steps'), { '--cd-step-progress': 0 }, {
        '--cd-step-progress': 1,
        ease: 'none',
        scrollTrigger: { trigger: select('.cd-steps')[0], start: 'top 86%', end: 'center 48%', scrub: 0.35 },
      });
      root.querySelectorAll('.cd-section-heading').forEach(heading => {
        gsap.fromTo(heading, { '--cd-heading-progress': 0 }, {
          '--cd-heading-progress': 1,
          ease: 'none',
          scrollTrigger: { trigger: heading, start: 'top 88%', end: 'top 53%', scrub: 0.4 },
        });
      });

      const main = root.querySelector('main');
      let refreshFrame = 0;
      const resize = main && new ResizeObserver(() => {
        cancelAnimationFrame(refreshFrame);
        refreshFrame = requestAnimationFrame(() => ScrollTrigger.refresh());
      });
      if (main && resize) resize.observe(main);
      return () => {
        resize?.disconnect();
        cancelAnimationFrame(refreshFrame);
      };
    });

    media.add('(min-width: 701px) and (prefers-reduced-motion: no-preference)', () => {
      gsap.fromTo(product, { '--cd-parallax-y': '-6px' }, {
        '--cd-parallax-y': '22px',
        ease: 'none',
        scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: 0.55 },
      });
      gsap.fromTo(select('.cd-scene-halo'), { scale: 0.96, rotation: -12 }, {
        scale: 1.13,
        rotation: 20,
        ease: 'none',
        scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: 0.7 },
      });
    });

    media.add('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)', () => {
      const scene = product.parentElement;
      if (!scene) return;
      const x = gsap.quickTo(scene, 'rotationY', { duration: 0.55, ease: 'power3.out' });
      const y = gsap.quickTo(scene, 'rotationX', { duration: 0.55, ease: 'power3.out' });
      gsap.set(scene, { transformPerspective: 1050 });
      const controller = new AbortController();
      const events = { passive: true, signal: controller.signal };

      scene.addEventListener('pointermove', event => {
        const { left, top, width, height } = hero.getBoundingClientRect();
        x(gsap.utils.clamp(-6, 6, ((event.clientX - left) / width - 0.67) * 16));
        y(gsap.utils.clamp(-6, 6, (0.5 - (event.clientY - top) / height) * 11));
      }, events);
      scene.addEventListener('pointerleave', () => { x(0); y(0); }, events);

      function pointAtCard(event: PointerEvent) {
        if (!(event.target instanceof Element)) return;
        const card = event.target.closest<HTMLElement>('.cd-feature-grid-light article, .cd-plans article, .cd-steps > div');
        if (!card) return;
        const bounds = card.getBoundingClientRect();
        card.style.setProperty('--cd-glow-x', (event.clientX - bounds.left) + 'px');
        card.style.setProperty('--cd-glow-y', (event.clientY - bounds.top) + 'px');
      }
      root.addEventListener('pointermove', pointAtCard, events);
      return () => {
        controller.abort();
        root.querySelectorAll<HTMLElement>('.cd-feature-grid-light article, .cd-plans article, .cd-steps > div').forEach(card => {
          card.style.removeProperty('--cd-glow-x');
          card.style.removeProperty('--cd-glow-y');
        });
      };
    });
    return () => media.revert();
  }, [site, mockup]);
}
