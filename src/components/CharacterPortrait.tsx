import React, { useState } from 'react';
import type { StoryCharacterId } from '../game/rpgTypes';
import portraitAwakened from '../assets/images/portrait_awakened_1797026919862.jpg';
import portraitAuren from '../assets/images/portrait_auren_1797026921192.jpg';
import portraitLyra from '../assets/images/portrait_lyra_1797026922620.jpg';
import portraitDrakon from '../assets/images/portrait_drakon_1797026924185.jpg';
import portraitMalakor from '../assets/images/portrait_malakor_1797026924105.jpg';

const PORTRAIT_MAP: Partial<Record<StoryCharacterId, { src: string; alt: string }>> = {
  awakened: { src: portraitAwakened, alt: 'The Awakened' },
  auren: { src: portraitAuren, alt: 'Auren, The Last Sage' },
  lyra: { src: portraitLyra, alt: 'Lyra, The Lost Guardian' },
  drakon: { src: portraitDrakon, alt: 'Drakon, The Fallen Commander' },
  malakor: { src: portraitMalakor, alt: 'Malakor, The Eternal King' },
};

interface CharacterPortraitProps {
  id: StoryCharacterId;
  accentHex?: string;
  className?: string;
}

export const CharacterPortrait: React.FC<CharacterPortraitProps> = ({
  id,
  accentHex = '#c9a66b',
  className = 'w-20 h-20',
}) => {
  const [failed, setFailed] = useState(false);
  const entry = PORTRAIT_MAP[id];

  if (!entry || failed) {
    return (
      <div
        className={`relative shrink-0 overflow-hidden bg-slate-900 border flex items-center justify-center ${className}`}
        style={{ borderColor: accentHex }}
      >
        <svg viewBox="0 0 64 64" className="w-full h-full">
          <rect width="64" height="64" fill="#121621" />
          <circle cx="32" cy="24" r="10" fill={accentHex} fillOpacity="0.35" stroke={accentHex} strokeWidth="2" />
          <path d="M16 54c2-11 10-16 16-16s14 5 16 16" fill={accentHex} fillOpacity="0.24" stroke={accentHex} strokeWidth="2" />
        </svg>
      </div>
    );
  }

  return (
    <div
      className={`relative shrink-0 overflow-hidden bg-black border shadow-lg ${className}`}
      style={{ borderColor: accentHex }}
    >
      <img
        src={entry.src}
        alt={entry.alt}
        onError={() => setFailed(true)}
        className="w-full h-full object-cover object-top"
        draggable={false}
      />
      <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_16px_rgba(0,0,0,0.62)]" />
    </div>
  );
};
