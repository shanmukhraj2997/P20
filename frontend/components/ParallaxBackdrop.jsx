'use client';

import React, { useEffect, useRef } from 'react';

/**
 * Ambient white-to-orange atmospheric backdrop with multi-layer scroll & pointer parallax.
 * Uses GPU-accelerated translate3d transforms and respects prefers-reduced-motion.
 */
export default function ParallaxBackdrop() {
  const layerSlowRef = useRef(null);
  const layerMidRef = useRef(null);
  const layerFastRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    let rafId = null;
    let pointerX = 0;
    let pointerY = 0;
    let targetX = 0;
    let targetY = 0;
    let scrollY = window.scrollY || 0;

    const updateTransforms = () => {
      pointerX += (targetX - pointerX) * 0.08;
      pointerY += (targetY - pointerY) * 0.08;

      if (layerSlowRef.current) {
        layerSlowRef.current.style.transform = `translate3d(${pointerX * 16}px, ${-scrollY * 0.06 + pointerY * 16}px, 0)`;
      }
      if (layerMidRef.current) {
        layerMidRef.current.style.transform = `translate3d(${-pointerX * 26}px, ${-scrollY * 0.14 + pointerY * 24}px, 0)`;
      }
      if (layerFastRef.current) {
        layerFastRef.current.style.transform = `translate3d(${pointerX * 36}px, ${-scrollY * 0.22 - pointerY * 28}px, 0)`;
      }

      if (Math.abs(targetX - pointerX) > 0.001 || Math.abs(targetY - pointerY) > 0.001) {
        rafId = window.requestAnimationFrame(updateTransforms);
      } else {
        rafId = null;
      }
    };

    const scheduleFrame = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateTransforms);
      }
    };

    const handleScroll = () => {
      scrollY = window.scrollY || 0;
      scheduleFrame();
    };

    const handleMouseMove = (e) => {
      targetX = (e.clientX / window.innerWidth - 0.5) * 2;
      targetY = (e.clientY / window.innerHeight - 0.5) * 2;
      scheduleFrame();
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('mousemove', handleMouseMove, { passive: true });

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('mousemove', handleMouseMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none bg-gradient-to-br from-white via-[#FFF7F0] to-[#FFE0C2]"
    >
      {/* Subtle architectural coordinate grid */}
      <div
        className="absolute inset-0 opacity-[0.35]"
        style={{
          backgroundImage:
            'radial-gradient(rgba(245, 130, 32, 0.16) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      {/* Far parallax layer: large warm atmospheric washes */}
      <div ref={layerSlowRef} className="absolute inset-0 will-change-transform">
        <div className="absolute -top-44 -left-40 w-[34rem] h-[34rem] rounded-full bg-gradient-to-br from-[#FFA952]/30 via-[#F58220]/15 to-transparent blur-3xl" />
        <div className="absolute -bottom-52 -right-36 w-[40rem] h-[40rem] rounded-full bg-gradient-to-tl from-[#F58220]/30 via-[#FFB067]/20 to-transparent blur-3xl" />
      </div>

      {/* Mid parallax layer: soft glass rings and floating amber orbs */}
      <div ref={layerMidRef} className="absolute inset-0 will-change-transform">
        <div className="absolute top-[16%] right-[10%] w-80 h-80 rounded-full bg-gradient-to-br from-orange-300/25 to-amber-100/10 blur-2xl" />
        <div className="absolute bottom-[18%] left-[14%] w-72 h-72 rounded-full bg-gradient-to-tr from-amber-200/35 to-white/20 blur-2xl" />
        <div className="hidden lg:block absolute top-28 right-[14%] w-56 h-56 rounded-full border border-[#F58220]/15 bg-white/10 backdrop-blur-[2px]" />
      </div>

      {/* Foreground parallax layer: crisp accent highlights */}
      <div ref={layerFastRef} className="absolute inset-0 will-change-transform">
        <div className="hidden md:block absolute top-[48%] right-[6%] w-24 h-24 rounded-3xl rotate-12 border border-white/70 bg-white/25 backdrop-blur-md shadow-[0_8px_32px_rgba(245,130,32,0.1)]" />
        <div className="hidden md:block absolute bottom-[12%] left-[26%] w-16 h-16 rounded-2xl -rotate-12 border border-orange-200/60 bg-orange-100/25 backdrop-blur-sm" />
      </div>
    </div>
  );
}
