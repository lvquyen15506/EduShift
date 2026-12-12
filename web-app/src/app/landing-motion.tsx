'use client';

import { useEffect } from 'react';

// Page-level motion for the landing page:
// - blocks fade up as they scroll into view, siblings one after another;
// - the header gets a backdrop and a reading-progress bar once the page scrolls;
// - on a mouse, the hero lights up under the pointer and its cards shift a little.
// Reduced-motion visitors get the header state only.
export default function LandingMotion() {
  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cleanups: Array<() => void> = [];

    const header = document.querySelector<HTMLElement>('.landing-header');
    if (header) {
      let frame = 0;
      const update = () => {
        frame = 0;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        header.classList.toggle('is-scrolled', window.scrollY > 8);
        header.style.setProperty('--progress', String(max > 0 ? Math.min(1, window.scrollY / max) : 0));
      };
      const onScroll = () => {
        if (!frame) frame = requestAnimationFrame(update);
      };
      update();
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('resize', onScroll);
      cleanups.push(() => {
        window.removeEventListener('scroll', onScroll);
        window.removeEventListener('resize', onScroll);
        cancelAnimationFrame(frame);
      });
    }

    if (!reduceMotion && 'IntersectionObserver' in window) {
      const elements = document.querySelectorAll<HTMLElement>('.landing-reveal');
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible');
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.08, rootMargin: '0px 0px -30px 0px' },
      );
      elements.forEach((element) => {
        const siblings = element.parentElement
          ? Array.from(element.parentElement.children).filter((child) =>
              child.classList.contains('landing-reveal'),
            )
          : [];
        const index = Math.max(0, siblings.indexOf(element));
        element.style.setProperty('--reveal-delay', `${index * 90}ms`);
        element.classList.add('will-reveal');
        observer.observe(element);
      });
      cleanups.push(() => observer.disconnect());
    }

    const hero = document.querySelector<HTMLElement>('.landing-hero');
    if (hero && !reduceMotion && window.matchMedia('(pointer: fine)').matches) {
      let frame = 0;
      let last: PointerEvent | null = null;
      const apply = () => {
        frame = 0;
        if (!last) return;
        const rect = hero.getBoundingClientRect();
        const x = (last.clientX - rect.left) / rect.width;
        const y = (last.clientY - rect.top) / rect.height;
        hero.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
        hero.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
        hero.style.setProperty('--px', (x * 2 - 1).toFixed(3));
        hero.style.setProperty('--py', (y * 2 - 1).toFixed(3));
      };
      const onMove = (event: PointerEvent) => {
        last = event;
        hero.classList.add('is-pointer');
        if (!frame) frame = requestAnimationFrame(apply);
      };
      const onLeave = () => {
        hero.classList.remove('is-pointer');
        hero.style.setProperty('--px', '0');
        hero.style.setProperty('--py', '0');
      };
      hero.addEventListener('pointermove', onMove);
      hero.addEventListener('pointerleave', onLeave);
      cleanups.push(() => {
        hero.removeEventListener('pointermove', onMove);
        hero.removeEventListener('pointerleave', onLeave);
        cancelAnimationFrame(frame);
      });
    }

    return () => cleanups.forEach((cleanup) => cleanup());
  }, []);
  return null;
}
