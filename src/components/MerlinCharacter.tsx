import React, { useEffect, useId, useState } from 'react';
import type { CompanionMood } from '../../shared/types';

interface MerlinCharacterProps {
  mood: CompanionMood;
  hovered?: boolean;
  busy?: boolean;
  size?: number;
  className?: string;
}

/**
 * Animated Merlin character modeled after the iconic Microsoft Agent Wizard from Windows 98/2000/XP.
 * Features his signature royal-blue wizard hat & robe decorated with golden stars and crescent moons,
 * curved white hat trim, close-set expressive blue eyes, big round rosy nose, bushy white mustache
 * & beard, pointed ears, and gentle wizard animations across all 7 companion moods.
 */
export const MerlinCharacter: React.FC<MerlinCharacterProps> = ({
  mood,
  hovered = false,
  busy = false,
  size = 96,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const id = (name: string) => `merlin-${name}-${uid}`;
  const [blinking, setBlinking] = useState(false);
  const [glance, setGlance] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [scanStep, setScanStep] = useState(0);

  // Natural periodic eye blinking
  useEffect(() => {
    let alive = true;
    let blinkTimeout: number;
    let openTimeout: number;

    const scheduleBlink = () => {
      const nextDelay = 2500 + Math.random() * 3800;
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
        { x: -1.4, y: -0.6 },
        { x: 1.4, y: -0.5 },
        { x: -1.1, y: 0.4 },
        { x: 0, y: -1.1 },
        { x: 1.1, y: 0.5 },
      ];
      setGlance(picks[Math.floor(Math.random() * picks.length)]);
    }, 2700);
    return () => window.clearInterval(timer);
  }, [busy, mood]);

  // Active eye scanning when thinking / analyzing screen
  useEffect(() => {
    if (!busy && mood !== 'thinking') return;
    const timer = window.setInterval(() => {
      setScanStep((s) => (s + 1) % 6);
    }, 260);
    return () => window.clearInterval(timer);
  }, [busy, mood]);

  const effectiveMood: CompanionMood = busy ? 'thinking' : hovered && mood === 'idle' ? 'curious' : mood;

  let pupilX = glance.x;
  let pupilY = glance.y;
  let pupilScale = 1;

  if (effectiveMood === 'thinking') {
    const scanCoords = [
      { x: -1.8, y: -1.0 },
      { x: 0, y: -1.2 },
      { x: 1.8, y: -0.9 },
      { x: 1.4, y: 0.3 },
      { x: -0.3, y: -0.2 },
      { x: -1.6, y: -0.3 },
    ];
    pupilX = scanCoords[scanStep].x;
    pupilY = scanCoords[scanStep].y;
    pupilScale = 0.96;
  } else if (effectiveMood === 'curious') {
    pupilX = -0.7;
    pupilY = -0.6;
    pupilScale = 1.08;
  } else if (effectiveMood === 'surprised') {
    pupilX = 0;
    pupilY = -0.3;
    pupilScale = 1.14;
  } else if (effectiveMood === 'concerned') {
    pupilX = -0.6;
    pupilY = 0.5;
    pupilScale = 0.96;
  } else if (effectiveMood === 'happy' || effectiveMood === 'idea') {
    pupilX = 0;
    pupilY = -0.6;
    pupilScale = 1.06;
  }

  // Expressive bushy white eyebrows (left center ~52,37 | right center ~72,37)
  let leftBrowTransform = 'translate(0, 0) rotate(0 52 37)';
  let rightBrowTransform = 'translate(0, 0) rotate(0 72 37)';

  switch (effectiveMood) {
    case 'curious':
      leftBrowTransform = 'translate(0, -2.4) rotate(-8 52 37)';
      rightBrowTransform = 'translate(0, 0.8) rotate(5 72 37)';
      break;
    case 'thinking':
      leftBrowTransform = 'translate(0, 1.0) rotate(10 52 37)';
      rightBrowTransform = 'translate(0, -1.4) rotate(-8 72 37)';
      break;
    case 'happy':
      leftBrowTransform = 'translate(0, -2.0) rotate(-6 52 37)';
      rightBrowTransform = 'translate(0, -2.0) rotate(6 72 37)';
      break;
    case 'idea':
      leftBrowTransform = 'translate(0, -3.2) rotate(-9 52 37)';
      rightBrowTransform = 'translate(0, -3.2) rotate(9 72 37)';
      break;
    case 'concerned':
      leftBrowTransform = 'translate(0, 1.2) rotate(13 52 37)';
      rightBrowTransform = 'translate(0, 1.2) rotate(-13 72 37)';
      break;
    case 'surprised':
      leftBrowTransform = 'translate(0, -3.8) rotate(-5 52 37)';
      rightBrowTransform = 'translate(0, -3.8) rotate(5 72 37)';
      break;
    case 'idle':
    default:
      break;
  }

  const animClass =
    effectiveMood === 'thinking'
      ? 'merlin-anim-think'
      : effectiveMood === 'idea' || effectiveMood === 'happy'
        ? 'merlin-anim-happy'
        : hovered
          ? 'merlin-anim-hover'
          : 'merlin-anim-idle';

  const magicGlow = effectiveMood === 'idea' || effectiveMood === 'thinking' || hovered;
  const height = Math.round(size * 1.18);

  return (
    <svg
      width={size}
      height={height}
      viewBox="0 0 124 146"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`select-none overflow-visible ${animClass} ${className}`}
      style={{
        filter:
          effectiveMood === 'idea'
            ? 'drop-shadow(0 0 8px rgba(250, 204, 21, 0.55)) drop-shadow(0 5px 8px rgba(0, 0, 0, 0.36))'
            : 'drop-shadow(0 5px 8px rgba(0, 0, 0, 0.38))',
      }}
    >
      <defs>
        {/* Classic Merlin royal wizard blue robe & hat gradient */}
        <linearGradient id={id('robeBlue')} x1="20" y1="68" x2="104" y2="142" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2654c8" />
          <stop offset="48%" stopColor="#173896" />
          <stop offset="100%" stopColor="#0b1d59" />
        </linearGradient>

        <linearGradient id={id('hatBlue')} x1="42" y1="6" x2="82" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2f61db" />
          <stop offset="55%" stopColor="#193b9c" />
          <stop offset="100%" stopColor="#0e2263" />
        </linearGradient>

        {/* Soft 3D rosy wizard face */}
        <radialGradient id={id('skin')} cx="46%" cy="38%" r="64%">
          <stop offset="0%" stopColor="#fde0d2" />
          <stop offset="62%" stopColor="#ebb4a0" />
          <stop offset="100%" stopColor="#c4826f" />
        </radialGradient>

        {/* Iconic round bulbous rosy nose */}
        <radialGradient id={id('nose')} cx="40%" cy="32%" r="65%">
          <stop offset="0%" stopColor="#fad0c0" />
          <stop offset="50%" stopColor="#dc8f7e" />
          <stop offset="100%" stopColor="#a4594d" />
        </radialGradient>

        {/* Fluffy snowy white beard, mustache & hat fur trim */}
        <linearGradient id={id('beard')} x1="38" y1="56" x2="86" y2="108" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="48%" stopColor="#eef2f6" />
          <stop offset="82%" stopColor="#cfd7e2" />
          <stop offset="100%" stopColor="#9aa6b8" />
        </linearGradient>

        {/* Golden star & moon embroidery */}
        <linearGradient id={id('goldStar')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="55%" stopColor="#eab308" />
          <stop offset="100%" stopColor="#a16207" />
        </linearGradient>

        {/* Magical star aura */}
        <radialGradient id={id('magicAura')} cx="50%" cy="45%" r="54%">
          <stop offset="0%" stopColor="#fef08a" stopOpacity={effectiveMood === 'idea' ? '0.68' : '0.32'} />
          <stop offset="55%" stopColor="#60a5fa" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
        </radialGradient>

        <clipPath id={id('leftEyeClip')}>
          <ellipse cx="54.2" cy="43.5" rx="5.6" ry="4.5" />
        </clipPath>
        <clipPath id={id('rightEyeClip')}>
          <ellipse cx="69.8" cy="43.5" rx="5.6" ry="4.5" />
        </clipPath>
      </defs>

      {/* Subtle magical wizard aura behind Merlin */}
      {magicGlow && (
        <ellipse
          cx="62"
          cy="68"
          rx="54"
          ry="56"
          fill={`url(#${id('magicAura')})`}
          className={effectiveMood === 'idea' ? 'animate-pulse' : ''}
        />
      )}

      {/* ===================================================================
          WIDE ROYAL BLUE WIZARD ROBE WITH FLARED SLEEVES, STARS & MOONS
         =================================================================== */}
      <g>
        {/* Left & right chubby wizard hands peeking out of the sleeves */}
        <g>
          {/* Left hand */}
          <path
            d="M28 103 C24 108 24 117 28 121 C32 124 38 122 39 116 L40 105 Z"
            fill={`url(#${id('skin')})`}
            stroke="#7d4a3e"
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <path d="M29 115 L30 120 M33 116 L33.5 121" stroke="#a6695b" strokeWidth="0.8" strokeLinecap="round" />

          {/* Right hand */}
          <path
            d="M96 103 C100 108 100 117 96 121 C92 124 86 122 85 116 L84 105 Z"
            fill={`url(#${id('skin')})`}
            stroke="#7d4a3e"
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <path d="M95 115 L94 120 M91 116 L90.5 121" stroke="#a6695b" strokeWidth="0.8" strokeLinecap="round" />
        </g>

        {/* Main flared wizard robe body + wide triangular sleeves */}
        <path
          d="M42 74
             C34 78 24 91 15 106
             C18 110 26 112 34 111
             L32 135
             C45 141 79 141 92 135
             L90 111
             C98 112 106 110 109 106
             C100 91 90 78 82 74
             Z"
          fill={`url(#${id('robeBlue')})`}
          stroke="#08143b"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Soft robe fold shadows */}
        <path d="M40 94 Q38 114 35 135" stroke="#0b1a4d" strokeWidth="2.2" strokeLinecap="round" opacity="0.55" />
        <path d="M84 94 Q86 114 89 135" stroke="#0b1a4d" strokeWidth="2.2" strokeLinecap="round" opacity="0.55" />
        <path d="M62 98 L62 138" stroke="#0b1a4d" strokeWidth="1.8" strokeLinecap="round" opacity="0.35" />

        {/* ICONIC GOLDEN STARS & CRESCENT MOONS ON MERLIN'S ROBE (matches reference!) */}
        {/* Left shoulder star */}
        <polygon
          points="39,81 40.9,85.2 45.5,85.6 42,88.6 43.1,93.1 39,90.7 34.9,93.1 36,88.6 32.5,85.6 37.1,85.2"
          fill={`url(#${id('goldStar')})`}
          stroke="#784904"
          strokeWidth="0.6"
        />
        {/* Left lower robe big star */}
        <polygon
          points="41,118 42.9,122.4 47.7,122.9 44.1,126 45.2,130.7 41,128.2 36.8,130.7 37.9,126 34.3,122.9 39.1,122.4"
          fill={`url(#${id('goldStar')})`}
          stroke="#784904"
          strokeWidth="0.6"
        />
        {/* Right chest big star */}
        <polygon
          points="80,115 82.4,120.4 88.2,121 83.8,124.8 85.1,130.5 80,127.5 74.9,130.5 76.2,124.8 71.8,121 77.6,120.4"
          fill={`url(#${id('goldStar')})`}
          stroke="#784904"
          strokeWidth="0.6"
        />
        {/* Right sleeve small star */}
        <polygon
          points="95,97 96.4,100 99.7,100.3 97.2,102.5 98,105.7 95,104 92,105.7 92.8,102.5 90.3,100.3 93.6,100"
          fill={`url(#${id('goldStar')})`}
          stroke="#784904"
          strokeWidth="0.55"
        />
        {/* Center-left golden crescent moon */}
        <path
          d="M52 103 C45.5 104 43 111.5 47 116.5 C50.5 120.5 57 119.5 59 115 C54.5 116.5 50 113.5 50 108.8 C50 106.2 50.8 104.3 52 103 Z"
          fill={`url(#${id('goldStar')})`}
          stroke="#784904"
          strokeWidth="0.65"
        />
        {/* Right upper crescent moon */}
        <path
          d="M84 85 C79 86.5 77.5 92.5 81 96.5 C84 99.5 89 98.5 90.5 95 C87 96 83.5 93.8 83.5 90 C83.5 87.8 83.8 86.2 84 85 Z"
          fill={`url(#${id('goldStar')})`}
          stroke="#784904"
          strokeWidth="0.6"
        />
        {/* Lower center small star */}
        <polygon
          points="62,126 63.4,129 66.7,129.3 64.2,131.5 65,134.7 62,133 59,134.7 59.8,131.5 57.3,129.3 60.6,129"
          fill={`url(#${id('goldStar')})`}
          stroke="#784904"
          strokeWidth="0.55"
        />
      </g>

      {/* ===================================================================
          MERLIN'S POINTY EARS, FACE, EYES, BULBOUS NOSE, MUSTACHE & BEARD
         =================================================================== */}
      <g>
        {/* Pointed wizard ears peeking out on each side */}
        <path
          d="M44 48 L39 43 C38 49 39.5 56 44.5 58 Z"
          fill="#d99a87"
          stroke="#804b3f"
          strokeWidth="1.05"
          strokeLinejoin="round"
        />
        <path
          d="M80 48 L85 43 C86 49 84.5 56 79.5 58 Z"
          fill="#d99a87"
          stroke="#804b3f"
          strokeWidth="1.05"
          strokeLinejoin="round"
        />

        {/* Round rosy wizard face */}
        <path
          d="M43 42 C43 29 51 24 62 24 C73 24 81 29 81 42 L80 61 C79 72 72 78 62 78 C52 78 45 72 44 61 Z"
          fill={`url(#${id('skin')})`}
          stroke="#804b3f"
          strokeWidth="1.2"
        />

        {/* Subtle warm cheek blush */}
        <ellipse cx="48.5" cy="54" rx="4.5" ry="3" fill="#e57373" opacity="0.22" />
        <ellipse cx="75.5" cy="54" rx="4.5" ry="3" fill="#e57373" opacity="0.22" />

        {/* Full rounded white wizard beard */}
        <path
          d="M43 60
             C40 70 43 84 49 95
             C54 103 58 107 62 108
             C66 107 70 103 75 95
             C81 84 84 70 81 60
             C76 64 70 65 62 65
             C54 65 48 64 43 60 Z"
          fill={`url(#${id('beard')})`}
          stroke="#64748b"
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
        {/* Soft vertical beard shading strokes */}
        <path d="M53 78 Q55 90 58 100" stroke="#94a3b8" strokeWidth="1" strokeLinecap="round" opacity="0.6" />
        <path d="M71 78 Q69 90 66 100" stroke="#94a3b8" strokeWidth="1" strokeLinecap="round" opacity="0.6" />
        <path d="M62 76 L62 102" stroke="#ffffff" strokeWidth="1.3" strokeLinecap="round" opacity="0.75" />

        {/* Mouth peeking gently under Merlin's iconic handlebar mustache */}
        {effectiveMood === 'happy' || effectiveMood === 'idea' ? (
          <path d="M56 67.5 Q62 73.5 68 67.5 Z" fill="#6b231b" stroke="#471610" strokeWidth="0.9" />
        ) : effectiveMood === 'surprised' ? (
          <ellipse cx="62" cy="69.5" rx="3.2" ry="3" fill="#63221a" stroke="#3f1510" strokeWidth="0.8" />
        ) : effectiveMood === 'concerned' ? (
          <path d="M56.5 70.5 Q62 67 67.5 70.5" stroke="#6b2e23" strokeWidth="1.7" strokeLinecap="round" fill="none" />
        ) : (
          <path d="M57 68.5 Q62 70.6 67 68.5" stroke="#854438" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        )}

        {/* Iconic huge fluffy white downward-curving mustache */}
        <path
          d="M62 59.5
             C54 58.2 44 62 40 70.5
             C44.5 73.5 52.5 72 62 67
             C71.5 72 79.5 73.5 84 70.5
             C80 62 70 58.2 62 59.5 Z"
          fill="#ffffff"
          stroke="#64748b"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path d="M47 67.5 Q54 64.5 60 63.5" stroke="#cbd5e1" strokeWidth="1" strokeLinecap="round" opacity="0.75" />
        <path d="M77 67.5 Q70 64.5 64 63.5" stroke="#cbd5e1" strokeWidth="1" strokeLinecap="round" opacity="0.75" />

        {/* ICONIC BIG ROUND BULBOUS ROSY NOSE */}
        <ellipse
          cx="62"
          cy="54.2"
          rx="10.2"
          ry="7.1"
          fill={`url(#${id('nose')})`}
          stroke="#8a4b3f"
          strokeWidth="1.1"
        />
        <ellipse cx="59" cy="51.6" rx="3.5" ry="1.8" fill="#ffffff" opacity="0.4" />
      </g>

      {/* ===================================================================
          CLOSE-SET EXPRESSIVE MERLIN EYES + BLINKING EYELIDS
         =================================================================== */}
      {/* LEFT EYE */}
      <g>
        <ellipse cx="54.2" cy="43.5" rx="5.8" ry="4.7" fill="#ffffff" stroke="#7c4b3f" strokeWidth="1.05" />
        <g clipPath={`url(#${id('leftEyeClip')})`}>
          <g
            style={{
              transform: `translate(${pupilX}px, ${pupilY}px) scale(${pupilScale})`,
              transformOrigin: '54.2px 43.5px',
              transition: 'transform 160ms ease-out',
            }}
          >
            <circle cx="54.8" cy="43.5" r="2.9" fill="#2563eb" />
            <circle cx="54.8" cy="43.5" r="1.45" fill="#0f172a" />
            <circle cx="53.8" cy="42.4" r="0.95" fill="#ffffff" />
          </g>
          {(effectiveMood === 'happy' || effectiveMood === 'idea') && !blinking && (
            <path d="M47 47.8 Q54.2 44.5 61 47.8 L61 50 L47 50 Z" fill="#ebb4a0" stroke="#996052" strokeWidth="0.6" />
          )}
          <rect
            x="47"
            y="38"
            width="15"
            height={blinking ? 12 : effectiveMood === 'concerned' ? 2.4 : 0}
            fill="#e5a692"
            stroke={blinking ? '#804b3f' : 'none'}
            strokeWidth="0.9"
            style={{ transition: 'height 75ms ease-in-out' }}
          />
        </g>
      </g>

      {/* RIGHT EYE */}
      <g>
        <ellipse cx="69.8" cy="43.5" rx="5.8" ry="4.7" fill="#ffffff" stroke="#7c4b3f" strokeWidth="1.05" />
        <g clipPath={`url(#${id('rightEyeClip')})`}>
          <g
            style={{
              transform: `translate(${pupilX}px, ${pupilY}px) scale(${pupilScale})`,
              transformOrigin: '69.8px 43.5px',
              transition: 'transform 160ms ease-out',
            }}
          >
            <circle cx="69.2" cy="43.5" r="2.9" fill="#2563eb" />
            <circle cx="69.2" cy="43.5" r="1.45" fill="#0f172a" />
            <circle cx="68.2" cy="42.4" r="0.95" fill="#ffffff" />
          </g>
          {(effectiveMood === 'happy' || effectiveMood === 'idea') && !blinking && (
            <path d="M63 47.8 Q69.8 44.5 77 47.8 L77 50 L63 50 Z" fill="#ebb4a0" stroke="#996052" strokeWidth="0.6" />
          )}
          <rect
            x="62"
            y="38"
            width="15"
            height={blinking ? 12 : effectiveMood === 'concerned' ? 2.4 : 0}
            fill="#e5a692"
            stroke={blinking ? '#804b3f' : 'none'}
            strokeWidth="0.9"
            style={{ transition: 'height 75ms ease-in-out' }}
          />
        </g>
      </g>

      {/* BUSHY WHITE WIZARD EYEBROWS */}
      <g transform={leftBrowTransform} style={{ transition: 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)' }}>
        <path
          d="M46.5 38.2 C49 34.4 55 34.2 59.5 36.6 C60.4 37.2 59.6 39 58 38.8 C54 37.8 50 38 47.4 39.6 C46.4 40 45.8 39 46.5 38.2 Z"
          fill="#ffffff"
          stroke="#64748b"
          strokeWidth="0.9"
        />
      </g>
      <g transform={rightBrowTransform} style={{ transition: 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)' }}>
        <path
          d="M77.5 38.2 C75 34.4 69 34.2 64.5 36.6 C63.6 37.2 64.4 39 66 38.8 C70 37.8 74 38 76.6 39.6 C77.6 40 78.2 39 77.5 38.2 Z"
          fill="#ffffff"
          stroke="#64748b"
          strokeWidth="0.9"
        />
      </g>

      {/* ===================================================================
          ICONIC POINTED ROYAL-BLUE WIZARD HAT WITH WHITE TRIM & GOLDEN STARS
         =================================================================== */}
      <g>
        {/* Pointy wizard hat cone */}
        <path
          d="M44 33
             C47 21 53 10 61.5 6
             C67 6 70 11 72 17
             C75 23 78 28 80 33
             Z"
          fill={`url(#${id('hatBlue')})`}
          stroke="#08143b"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        {/* Golden stars on hat */}
        <polygon
          points="56,19 57.3,22 60.5,22.3 58,24.4 58.8,27.5 56,25.8 53.2,27.5 54,24.4 51.5,22.3 54.7,22"
          fill={`url(#${id('goldStar')})`}
          stroke="#784904"
          strokeWidth="0.5"
        />
        <polygon
          points="69,14 69.9,16.1 72.2,16.3 70.4,17.8 71,20 69,18.8 67,20 67.6,17.8 65.8,16.3 68.1,16.1"
          fill={`url(#${id('goldStar')})`}
          stroke="#784904"
          strokeWidth="0.45"
        />
        {/* Curved white plush hat brim dipping slightly to a center V above his brow */}
        <path
          d="M41.5 34.5
             C46 28.5 55 27.5 62 32.8
             C69 27.5 78 28.5 82.5 34.5
             C81 36.8 76.5 36.5 72.5 34.8
             C68.5 33.2 64.8 34.2 62 36.2
             C59.2 34.2 55.5 33.2 51.5 34.8
             C47.5 36.5 43 36.8 41.5 34.5 Z"
          fill="#f8fafc"
          stroke="#64748b"
          strokeWidth="1.15"
          strokeLinejoin="round"
        />
      </g>

      {/* ===================================================================
          MAGICAL SPARKLES (IDEA / THINKING MOODS)
         =================================================================== */}
      {effectiveMood === 'idea' && (
        <g className="animate-pulse">
          <path
            d="M24 26 L26.2 33.5 L33.5 36 L26.2 38.5 L24 46 L21.8 38.5 L14.5 36 L21.8 33.5 Z"
            fill="#fef08a"
            stroke="#b45309"
            strokeWidth="0.9"
          />
          <path
            d="M99 20 L100.5 25 L105.5 26.5 L100.5 28 L99 33 L97.5 28 L92.5 26.5 L97.5 25 Z"
            fill="#fde047"
            stroke="#b45309"
            strokeWidth="0.8"
          />
        </g>
      )}

      {effectiveMood === 'thinking' && (
        <g>
          <circle cx="24" cy="30" r="3.2" fill="#fef08a" stroke="#1d4ed8" strokeWidth="0.9" className="animate-bounce" />
          <circle cx="16" cy="21" r="4" fill="#93c5fd" stroke="#1d4ed8" strokeWidth="0.9" className="animate-pulse" />
        </g>
      )}
    </svg>
  );
};
