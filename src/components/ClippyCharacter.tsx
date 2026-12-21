import React, { useEffect, useId, useState } from 'react';
import type { CompanionMood } from '../../shared/types';

interface ClippyCharacterProps {
  mood: CompanionMood;
  hovered?: boolean;
  busy?: boolean;
  size?: number;
  className?: string;
}

/**
 * Animated Clippy character modeled after the classic 3D metallic paperclip on a ruled yellow notepad.
 * Features natural in-place breathing/bobbing, periodic eye blinking, subtle glancing,
 * and expressive eye/eyebrow states driven by interaction and Gemini responses.
 */
export const ClippyCharacter: React.FC<ClippyCharacterProps> = ({
  mood,
  hovered = false,
  busy = false,
  size = 96,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const id = (name: string) => `clippy-${name}-${uid}`;
  const [blinking, setBlinking] = useState(false);
  const [glance, setGlance] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [scanStep, setScanStep] = useState(0);

  // Natural periodic eye blinking
  useEffect(() => {
    let alive = true;
    let blinkTimeout: number;
    let openTimeout: number;

    const scheduleBlink = () => {
      const nextDelay = 2400 + Math.random() * 3600;
      blinkTimeout = window.setTimeout(() => {
        if (!alive) return;
        setBlinking(true);
        openTimeout = window.setTimeout(() => {
          if (!alive) return;
          setBlinking(false);
          scheduleBlink();
        }, 135);
      }, nextDelay);
    };

    scheduleBlink();
    return () => {
      alive = false;
      window.clearTimeout(blinkTimeout);
      window.clearTimeout(openTimeout);
    };
  }, []);

  // Gentle idle pupil glancing
  useEffect(() => {
    if (busy || mood === 'thinking') return;
    const timer = window.setInterval(() => {
      const picks = [
        { x: 0, y: 0 },
        { x: -2.4, y: -1.4 },
        { x: 2.2, y: -1.0 },
        { x: -1.8, y: 0.6 },
        { x: 0, y: -2.2 },
        { x: 1.5, y: 0.8 },
      ];
      setGlance(picks[Math.floor(Math.random() * picks.length)]);
    }, 2600);
    return () => window.clearInterval(timer);
  }, [busy, mood]);

  // Active eye scanning animation when thinking / inspecting the screen
  useEffect(() => {
    if (!busy && mood !== 'thinking') return;
    const timer = window.setInterval(() => {
      setScanStep((s) => (s + 1) % 6);
    }, 260);
    return () => window.clearInterval(timer);
  }, [busy, mood]);

  const effectiveMood: CompanionMood = busy ? 'thinking' : hovered && mood === 'idle' ? 'curious' : mood;

  // Compute pupil offsets based on expression
  let pupilX = glance.x;
  let pupilY = glance.y;
  let pupilScale = 1;

  if (effectiveMood === 'thinking') {
    const scanCoords = [
      { x: -3.2, y: -2.4 },
      { x: 0, y: -2.8 },
      { x: 3.2, y: -2.2 },
      { x: 2.6, y: -0.4 },
      { x: -0.5, y: -0.8 },
      { x: -3.0, y: -1.2 },
    ];
    pupilX = scanCoords[scanStep].x;
    pupilY = scanCoords[scanStep].y;
    pupilScale = 0.94;
  } else if (effectiveMood === 'curious') {
    pupilX = -0.8;
    pupilY = -1.2;
    pupilScale = 1.08;
  } else if (effectiveMood === 'surprised') {
    pupilX = 0;
    pupilY = -0.5;
    pupilScale = 1.15;
  } else if (effectiveMood === 'concerned') {
    pupilX = -1.2;
    pupilY = 1.2;
    pupilScale = 0.96;
  } else if (effectiveMood === 'happy' || effectiveMood === 'idea') {
    pupilX = 0;
    pupilY = -1.4;
    pupilScale = 1.06;
  }

  // Eyebrow transforms for each expression (left brow center ~42,27 | right brow center ~71,33)
  let leftBrowTransform = 'translate(0, 0) rotate(0 42 27)';
  let rightBrowTransform = 'translate(0, 0) rotate(0 71 33)';

  switch (effectiveMood) {
    case 'curious':
      leftBrowTransform = 'translate(0, -3.5) rotate(-8 42 27)';
      rightBrowTransform = 'translate(0, 1.5) rotate(6 71 33)';
      break;
    case 'thinking':
      leftBrowTransform = 'translate(0, 1.5) rotate(12 42 27)';
      rightBrowTransform = 'translate(0, -2.5) rotate(-10 71 33)';
      break;
    case 'happy':
      leftBrowTransform = 'translate(0, -3) rotate(-6 42 27)';
      rightBrowTransform = 'translate(0, -3) rotate(6 71 33)';
      break;
    case 'idea':
      leftBrowTransform = 'translate(0, -4.5) rotate(-10 42 27)';
      rightBrowTransform = 'translate(0, -4.5) rotate(10 71 33)';
      break;
    case 'concerned':
      leftBrowTransform = 'translate(0, 1.5) rotate(-16 42 27)';
      rightBrowTransform = 'translate(0, 1.5) rotate(16 71 33)';
      break;
    case 'surprised':
      leftBrowTransform = 'translate(0, -5.5) rotate(-4 42 27)';
      rightBrowTransform = 'translate(0, -5.5) rotate(4 71 33)';
      break;
    case 'idle':
    default:
      break;
  }

  const animClass =
    effectiveMood === 'thinking'
      ? 'clippy-anim-think'
      : effectiveMood === 'idea' || effectiveMood === 'happy'
        ? 'clippy-anim-happy'
        : hovered
          ? 'clippy-anim-hover'
          : 'clippy-anim-idle';

  const height = Math.round(size * 1.15);

  return (
    <svg
      width={size}
      height={height}
      viewBox="0 0 120 138"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`select-none overflow-visible ${animClass} ${className}`}
      style={{ filter: 'drop-shadow(0 5px 8px rgba(0, 0, 0, 0.34))' }}
    >
      <defs>
        {/* Classic ruled yellow notepad gradient */}
        <linearGradient id={id('Paper')} x1="16" y1="36" x2="108" y2="132" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#efe89b" />
          <stop offset="55%" stopColor="#dcd279" />
          <stop offset="100%" stopColor="#bdb35c" />
        </linearGradient>

        {/* 3D tubular metallic lavender-silver wire gradient (matches classic Clippy image) */}
        <linearGradient id={id('WireBase')} x1="25" y1="10" x2="90" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#c5c2de" />
          <stop offset="35%" stopColor="#8d8ab0" />
          <stop offset="70%" stopColor="#656185" />
          <stop offset="100%" stopColor="#3f3c59" />
        </linearGradient>

        <linearGradient id={id('WireSpec')} x1="28" y1="8" x2="82" y2="115" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f4f3ff" stopOpacity="0.95" />
          <stop offset="45%" stopColor="#d2d0ec" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#a09cc4" stopOpacity="0.25" />
        </linearGradient>

        {/* Glossy 3D spherical eyeball shading */}
        <radialGradient id={id('EyeBall')} cx="35%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="68%" stopColor="#f0f0f6" />
          <stop offset="100%" stopColor="#b5b6c8" />
        </radialGradient>

        {/* Idea golden glow */}
        <radialGradient id={id('IdeaGlow')} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fde047" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>

        <clipPath id={id('LeftEyeClip')}>
          <ellipse cx="42" cy="46" rx="13.8" ry="12.6" />
        </clipPath>
        <clipPath id={id('RightEyeClip')}>
          <ellipse cx="70" cy="51.5" rx="13.2" ry="12.2" />
        </clipPath>
      </defs>

      {/* Subtle Idea Sparkle above Clippy when presenting a solution */}
      {effectiveMood === 'idea' && (
        <g className="animate-pulse">
          <circle cx="96" cy="18" r="11" fill={`url(#${id('IdeaGlow')})`} />
          <path
            d="M96 9 L98 16 L105 18 L98 20 L96 27 L94 20 L87 18 L94 16 Z"
            fill="#fef08a"
            stroke="#b45309"
            strokeWidth="0.9"
          />
        </g>
      )}

      {/* Subtle Thinking Dots above Clippy while scanning */}
      {effectiveMood === 'thinking' && (
        <g>
          <circle cx="92" cy="21" r="3" fill="#fef08a" stroke="#475569" strokeWidth="1" className="animate-bounce" />
          <circle
            cx="101"
            cy="15"
            r="3.8"
            fill="#fde047"
            stroke="#475569"
            strokeWidth="1"
            className="animate-pulse"
          />
        </g>
      )}

      {/* Classic curved yellow ruled notepad behind Clippy */}
      <g opacity="0.95">
        <path
          d="M28 43 Q68 38 111 40 Q94 82 95 129 Q54 134 11 124 Q20 82 28 43 Z"
          fill={`url(#${id('Paper')})`}
          stroke="#998f46"
          strokeWidth="1"
        />
        {/* Ruled horizontal lines */}
        {[53, 62, 71, 80, 89, 98, 107, 116].map((y, idx) => (
          <path
            key={y}
            d={`M${25 - idx * 1.4} ${y} Q63 ${y - 2} ${105 - idx * 1.5} ${y - 1}`}
            stroke="#8a967a"
            strokeWidth="0.9"
            strokeOpacity="0.55"
          />
        ))}
        {/* Soft cast shadow of Clippy onto the yellow notepad */}
        <path
          d="M47 45 C46 72 44 102 52 117 C59 126 74 124 78 111 C82 96 81 74 79 62"
          stroke="rgba(45, 42, 20, 0.28)"
          strokeWidth="9"
          strokeLinecap="round"
          fill="none"
        />
      </g>

      {/* ===================================================================
          CLIPPY 3D METALLIC PAPERCLIP BODY
         =================================================================== */}
      <g>
        {/* Outer dark contour for crisp 3D tubular depth */}
        <path
          d="M50 76
             L47 93
             C46 105 63 107 65 94
             L69 30
             C71 12 45 10 42 29
             L38 102
             C36 126 73 128 76 103
             L80 68"
          stroke="#35324d"
          strokeWidth="10.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        {/* Main metallic purple-silver tube */}
        <path
          d="M50 76
             L47 93
             C46 105 63 107 65 94
             L69 30
             C71 12 45 10 42 29
             L38 102
             C36 126 73 128 76 103
             L80 68"
          stroke={`url(#${id('WireBase')})`}
          strokeWidth="7.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        {/* Crisp 3D specular highlight along the wire */}
        <path
          d="M49.2 76
             L46.2 93
             C45.3 104 61.5 106 63.6 93.5
             L67.6 30
             C69.4 13.5 46.2 11.5 43.2 29
             L39.2 102
             C37.4 124 71.5 126 74.6 102.5
             L78.6 68"
          stroke={`url(#${id('WireSpec')})`}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </g>

      {/* ===================================================================
          EXPRESSIVE 3D EYES + BLINKING EYELIDS
         =================================================================== */}
      {/* LEFT EYE */}
      <g>
        <ellipse
          cx="42"
          cy="46"
          rx="14"
          ry="12.8"
          fill={`url(#${id('EyeBall')})`}
          stroke="#6b6c80"
          strokeWidth="1"
        />
        <g clipPath={`url(#${id('LeftEyeClip')})`}>
          <g
            style={{
              transform: `translate(${pupilX}px, ${pupilY}px) scale(${pupilScale})`,
              transformOrigin: '42px 46px',
              transition: 'transform 160ms ease-out',
            }}
          >
            <ellipse cx="42.5" cy="46.5" rx="6.2" ry="6.6" fill="#111118" />
            {/* Glossy eye highlights */}
            <ellipse cx="40.3" cy="43.6" rx="2.3" ry="1.9" fill="#ffffff" />
            <circle cx="45.2" cy="49.2" r="1.0" fill="#ffffff" opacity="0.65" />
          </g>

          {/* Happy bottom cheek arc */}
          {(effectiveMood === 'happy' || effectiveMood === 'idea') && !blinking && (
            <path d="M27 57 Q42 49 57 57 L57 62 L27 62 Z" fill="#dcdcf0" stroke="#7d7e94" strokeWidth="0.8" />
          )}

          {/* Blinking upper eyelid */}
          <rect
            x="26"
            y="31"
            width="32"
            height={blinking ? 30 : effectiveMood === 'concerned' ? 5 : 0}
            fill="#d9d8eb"
            stroke={blinking ? '#5a5a72' : 'none'}
            strokeWidth="1"
            style={{ transition: 'height 75ms ease-in-out' }}
          />
        </g>
      </g>

      {/* RIGHT EYE */}
      <g>
        <ellipse
          cx="70"
          cy="51.5"
          rx="13.4"
          ry="12.4"
          fill={`url(#${id('EyeBall')})`}
          stroke="#6b6c80"
          strokeWidth="1"
        />
        <g clipPath={`url(#${id('RightEyeClip')})`}>
          <g
            style={{
              transform: `translate(${pupilX}px, ${pupilY}px) scale(${pupilScale})`,
              transformOrigin: '70px 51.5px',
              transition: 'transform 160ms ease-out',
            }}
          >
            <ellipse cx="69.5" cy="52" rx="6.0" ry="6.4" fill="#111118" />
            <ellipse cx="67.4" cy="49.2" rx="2.2" ry="1.8" fill="#ffffff" />
            <circle cx="72.2" cy="54.6" r="0.95" fill="#ffffff" opacity="0.65" />
          </g>

          {/* Happy bottom cheek arc */}
          {(effectiveMood === 'happy' || effectiveMood === 'idea') && !blinking && (
            <path d="M55 62 Q70 54.5 85 62 L85 67 L55 67 Z" fill="#dcdcf0" stroke="#7d7e94" strokeWidth="0.8" />
          )}

          {/* Blinking upper eyelid */}
          <rect
            x="55"
            y="37"
            width="30"
            height={blinking ? 30 : effectiveMood === 'concerned' ? 5 : 0}
            fill="#d9d8eb"
            stroke={blinking ? '#5a5a72' : 'none'}
            strokeWidth="1"
            style={{ transition: 'height 75ms ease-in-out' }}
          />
        </g>
      </g>

      {/* ===================================================================
          THICK EXPRESSIVE BLACK EYEBROWS
         =================================================================== */}
      <g
        transform={leftBrowTransform}
        style={{ transition: 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)' }}
      >
        <path
          d="M28 32 C33 24 44 23 53 26.5 C55 27.5 54 30.5 51.5 30.2 C43 28.2 35 28.8 30 33.8 C28.2 35.2 26.8 33.8 28 32 Z"
          fill="#111115"
          stroke="#000000"
          strokeWidth="0.8"
        />
      </g>

      <g
        transform={rightBrowTransform}
        style={{ transition: 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)' }}
      >
        <path
          d="M62.5 32.5 C69.5 30.8 78.5 34.2 84.5 41.8 C85.4 43.2 83.6 44.4 82.2 43.2 C76.8 37.8 70 35.8 63 36.2 C60.8 36.3 60.4 33.1 62.5 32.5 Z"
          fill="#111115"
          stroke="#000000"
          strokeWidth="0.8"
        />
      </g>
    </svg>
  );
};
