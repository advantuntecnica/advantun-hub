import React, { useEffect, useRef } from 'react';
import {
  playPs4Back,
  playPs4Confirm,
  playPs4NavTick,
  playPs4Startup,
  ps4AmbientMusic,
} from '../utils/ps4Audio';

interface PS4AmbienceProps {
  active: boolean;
  soundEnabled: boolean;
  volume: number;
  /** Set true only on the main window so secondary windows don't double-play ambient music. */
  playAmbientMusic?: boolean;
}

const INTERACTIVE_SELECTOR = 'button:not(:disabled), [role="button"], select, a[href]';

export const PS4Ambience: React.FC<PS4AmbienceProps> = ({
  active,
  soundEnabled,
  volume,
  playAmbientMusic = true,
}) => {
  const prevActiveRef = useRef(false);
  const volumeRef = useRef(volume);
  const soundEnabledRef = useRef(soundEnabled);
  volumeRef.current = volume;
  soundEnabledRef.current = soundEnabled;

  // Startup chime when switching into PS4 theme
  useEffect(() => {
    if (active && !prevActiveRef.current && soundEnabled) {
      playPs4Startup(volume);
    }
    prevActiveRef.current = active;
  }, [active, soundEnabled, volume]);

  // Ambient PS4 Home Menu music lifecycle
  useEffect(() => {
    if (!active || !playAmbientMusic || !soundEnabled) {
      ps4AmbientMusic.stop();
      return;
    }

    ps4AmbientMusic.start(volume);

    const ensureUnlocked = () => {
      if (soundEnabledRef.current) {
        ps4AmbientMusic.start(volumeRef.current);
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        ps4AmbientMusic.stop();
      } else if (soundEnabledRef.current) {
        ps4AmbientMusic.start(volumeRef.current);
      }
    };

    window.addEventListener('pointerdown', ensureUnlocked, { passive: true });
    window.addEventListener('keydown', ensureUnlocked, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('pointerdown', ensureUnlocked);
      window.removeEventListener('keydown', ensureUnlocked);
      document.removeEventListener('visibilitychange', onVisibility);
      ps4AmbientMusic.stop();
    };
  }, [active, playAmbientMusic, soundEnabled]);

  // Live volume updates for ambient pad
  useEffect(() => {
    if (active && playAmbientMusic && soundEnabled) {
      ps4AmbientMusic.setVolume(volume);
    }
  }, [active, playAmbientMusic, soundEnabled, volume]);

  // Global PS4 UI navigation / confirm / back SFX
  useEffect(() => {
    if (!active || !soundEnabled) return;

    let lastHoveredEl: Element | null = null;

    const onPointerOver = (e: PointerEvent) => {
      const target = e.target as Element | null;
      const interactive = target?.closest?.(INTERACTIVE_SELECTOR) ?? null;
      if (interactive && interactive !== lastHoveredEl) {
        lastHoveredEl = interactive;
        playPs4NavTick(volumeRef.current);
      } else if (!interactive) {
        lastHoveredEl = null;
      }
    };

    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      const interactive = target?.closest?.(INTERACTIVE_SELECTOR);
      if (!interactive) return;
      const title = (interactive.getAttribute('title') || '').toLowerCase();
      if (title.includes('cerrar') || title.includes('close') || title.includes('volver') || title.includes('back')) {
        playPs4Back(volumeRef.current);
      } else {
        playPs4Confirm(volumeRef.current);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        playPs4Back(volumeRef.current);
      }
    };

    document.addEventListener('pointerover', onPointerOver, { passive: true, capture: true });
    document.addEventListener('click', onClick, { passive: true, capture: true });
    document.addEventListener('keydown', onKeyDown, { passive: true });

    return () => {
      document.removeEventListener('pointerover', onPointerOver, { capture: true });
      document.removeEventListener('click', onClick, { capture: true });
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [active, soundEnabled]);

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="ps4-flow-backdrop fixed inset-0 pointer-events-none overflow-hidden select-none"
      style={{ zIndex: 0 }}
    >
      {/* Flowing translucent PS4 ribbons */}
      <svg
        className="ps4-wave-svg ps4-wave-1"
        viewBox="0 0 1440 420"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="ps4RibbonA" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(0, 140, 255, 0.0)" />
            <stop offset="30%" stopColor="rgba(64, 196, 255, 0.24)" />
            <stop offset="65%" stopColor="rgba(160, 228, 255, 0.34)" />
            <stop offset="100%" stopColor="rgba(0, 110, 255, 0.0)" />
          </linearGradient>
          <linearGradient id="ps4RibbonB" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(0, 90, 220, 0.0)" />
            <stop offset="35%" stopColor="rgba(36, 150, 255, 0.22)" />
            <stop offset="70%" stopColor="rgba(120, 210, 255, 0.26)" />
            <stop offset="100%" stopColor="rgba(0, 90, 220, 0.0)" />
          </linearGradient>
        </defs>
        <path
          d="M-120,240 C220,110 520,350 860,180 C1140,40 1340,260 1560,150 L1560,420 L-120,420 Z"
          fill="url(#ps4RibbonA)"
        />
        <path
          d="M-120,295 C260,380 580,120 960,250 C1220,330 1380,140 1560,210 L1560,420 L-120,420 Z"
          fill="url(#ps4RibbonB)"
        />
      </svg>

      {/* Luminous floating PS4 bokeh dust particles */}
      <span className="ps4-particle ps4-p1" />
      <span className="ps4-particle ps4-p2" />
      <span className="ps4-particle ps4-p3" />
      <span className="ps4-particle ps4-p4" />
      <span className="ps4-particle ps4-p5" />
      <span className="ps4-particle ps4-p6" />
    </div>
  );
};
