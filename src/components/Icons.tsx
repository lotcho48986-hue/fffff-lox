import type { AbilitySlot, ElementType } from '../game/types';

export function TitleEmblem({ isCel }: { isCel: boolean }) {
  const stroke = isCel ? '#1d222d' : '#0b0e14';
  const frame = isCel ? '#b8893e' : '#d6a856';
  const fillBg = isCel ? '#f5efe2' : '#1b212e';
  return (
    <svg
      viewBox="0 0 76 76"
      className="w-16 h-16 shrink-0"
      aria-hidden="true"
    >
      <polygon
        points="38,3 73,38 38,73 3,38"
        fill={fillBg}
        stroke={stroke}
        strokeWidth="3.5"
      />
      <polygon
        points="38,9 67,38 38,67 9,38"
        fill="none"
        stroke={frame}
        strokeWidth="1.8"
      />
      {/* Four cardinal elemental diamond shards */}
      <polygon points="38,14 44,27 38,33 32,27" fill="#ff5d22" stroke={stroke} strokeWidth="1.6" />
      <polygon points="62,38 49,44 43,38 49,32" fill="#35d9cc" stroke={stroke} strokeWidth="1.6" />
      <polygon points="38,62 32,49 38,43 44,49" fill="#d4943a" stroke={stroke} strokeWidth="1.6" />
      <polygon points="14,38 27,32 33,38 27,44" fill="#18a8e8" stroke={stroke} strokeWidth="1.6" />
      <circle cx="38" cy="38" r="4.5" fill={frame} stroke={stroke} strokeWidth="1.5" />
    </svg>
  );
}

export function ElementIcon({
  element,
  className = 'w-6 h-6',
}: {
  element: ElementType;
  className?: string;
}) {
  if (element === 'fire') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <path
          d="M12.5 2.5C12.5 2.5 18 6.4 18 12.2C18 16.5 15.2 20 11.8 20C8.4 20 6 17.2 6 13.7C6 11.1 7.4 8.9 9 7.6C9 9.2 9.8 10.1 10.7 10.3C10.1 7.5 11.2 4.4 12.5 2.5Z"
          fill="#ff5d22"
          stroke="#191c24"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path
          d="M12.3 10.6C12.3 10.6 15 12.6 15 15.2C15 17.2 13.6 18.6 12 18.6C10.4 18.6 9.3 17.3 9.3 15.6C9.3 14.3 10.2 13.1 11.1 12.6C11 13.4 11.4 13.9 11.8 14C11.6 12.7 11.9 11.5 12.3 10.6Z"
          fill="#ffd966"
        />
      </svg>
    );
  }
  if (element === 'air') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <path
          d="M3 10.5H15.2C17.2 10.5 18.8 9.1 18.8 7.3C18.8 5.5 17.2 4.2 15.4 4.2C13.9 4.2 12.8 5 12.3 6.2"
          fill="none"
          stroke="#191c24"
          strokeWidth="3.8"
          strokeLinecap="round"
        />
        <path
          d="M3 10.5H15.2C17.2 10.5 18.8 9.1 18.8 7.3C18.8 5.5 17.2 4.2 15.4 4.2C13.9 4.2 12.8 5 12.3 6.2"
          fill="none"
          stroke="#5af0e3"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M4.5 14.2H18.2C19.9 14.2 21.2 15.4 21.2 17C21.2 18.6 19.9 19.8 18.2 19.8C16.9 19.8 15.9 19 15.5 18"
          fill="none"
          stroke="#191c24"
          strokeWidth="3.8"
          strokeLinecap="round"
        />
        <path
          d="M4.5 14.2H18.2C19.9 14.2 21.2 15.4 21.2 17C21.2 18.6 19.9 19.8 18.2 19.8C16.9 19.8 15.9 19 15.5 18"
          fill="none"
          stroke="#c8fff9"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (element === 'stone') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <polygon
          points="12,3 20,9 17.5,19.5 6.5,19.5 4,9"
          fill="#c9872e"
          stroke="#191c24"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <polygon points="12,3 20,9 12,11.5 4,9" fill="#f0c778" />
        <polygon points="12,11.5 20,9 17.5,19.5 12,19.5" fill="#9c661f" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M12 2.8C12 2.8 18.6 10.2 18.6 14.6C18.6 18.4 15.6 21.2 12 21.2C8.4 21.2 5.4 18.4 5.4 14.6C5.4 10.2 12 2.8 12 2.8Z"
        fill="#18a8e8"
        stroke="#191c24"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M9.6 14.2C9.6 16.1 10.8 17.6 12.6 18C10.5 18.4 8.2 16.9 8.2 14.4C8.2 12.6 9.3 10.4 10.5 8.7C9.9 10.6 9.6 12.7 9.6 14.2Z"
        fill="#b8f1ff"
      />
    </svg>
  );
}

export function AbilityGlyph({
  slot,
  color,
  className = 'w-5 h-5',
}: {
  slot: AbilitySlot;
  color: string;
  className?: string;
}) {
  if (slot === 'primary') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <path
          d="M5 19L19 5M19 5H11.5M19 5V12.5"
          fill="none"
          stroke={color}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="8" cy="16" r="2.2" fill={color} />
      </svg>
    );
  }
  if (slot === 'burst') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <circle cx="12" cy="12" r="7.5" fill="none" stroke={color} strokeWidth="2.2" />
        <polygon points="12,3 14.4,9.6 21,12 14.4,14.4 12,21 9.6,14.4 3,12 9.6,9.6" fill={color} />
      </svg>
    );
  }
  if (slot === 'ultimate') {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <polygon
          points="12,2 15.2,8.4 22,9.4 17,14.2 18.2,21 12,17.8 5.8,21 7,14.2 2,9.4 8.8,8.4"
          fill={color}
          stroke="#181c24"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M4 12H16M12.5 7.5L17.5 12L12.5 16.5M20 7V17"
        fill="none"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
