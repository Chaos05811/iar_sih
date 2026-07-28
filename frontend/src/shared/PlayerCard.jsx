import React, { useLayoutEffect, useMemo, useRef } from 'react';
import './playerCard.css';

function hexToRgb(hex) {
  if (!hex || typeof hex !== 'string') return '47,224,201';
  const h = hex.replace('#', '').trim();
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h;
  if (full.length !== 6) return '47,224,201';
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return '47,224,201';
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}

const DENSITY_LIMITS = {
  default: { nameMax: 16, nameMin: 8, tagMax: 10.5, tagMin: 6 },
  podium: { nameMax: 15, nameMin: 7, tagMax: 10, tagMin: 6 },
  compact: { nameMax: 11, nameMin: 5, tagMax: 8, tagMin: 4.5 },
};

function fitLabelSize(text, width, { max, min, charFactor = 0.55 }) {
  const len = Math.max(String(text || '').length, 1);
  const lines = len > 14 ? 2 : 1;
  const perLine = Math.ceil(len / lines);
  const size = Math.min(max, (width - 10) / Math.max(perLine * charFactor, 3));
  return Math.max(min, size);
}

/**
 * Shared Valorant-style player card used on Agent Select and Home.
 * Pass either a single `cardSrc`, or `agents` + `selectedId` for crossfade.
 */
export default function PlayerCard({
  playerName = 'Operative',
  color = '#2fe0c9',
  colorRgb,
  cardSrc = null,
  agents = null,
  selectedId = null,
  tagline = 'SIH Sprint 2026',
  className = '',
  density = 'default',
}) {
  const rgb = colorRgb || hexToRgb(color);
  const cardRef = useRef(null);
  const nameRef = useRef(null);
  const tagRef = useRef(null);
  const limits = DENSITY_LIMITS[density] || DENSITY_LIMITS.default;
  const displayName = useMemo(() => String(playerName || 'Operative').toUpperCase(), [playerName]);
  const displayTagline = useMemo(() => String(tagline || ''), [tagline]);

  const images = useMemo(() => {
    if (Array.isArray(agents) && agents.length) return agents;
    if (cardSrc) {
      return [{ id: 'single', card: cardSrc, name: playerName }];
    }
    return [];
  }, [agents, cardSrc, playerName]);

  const activeId =
    selectedId != null
      ? selectedId
      : images[0]
        ? images[0].id
        : null;

  const isRoster = className.includes('player-card--roster');

  useLayoutEffect(() => {
    if (!isRoster) return undefined;

    const card = cardRef.current;
    const nameEl = nameRef.current;
    const tagEl = tagRef.current;
    if (!card || !nameEl) return undefined;

    const applyFit = () => {
      const width = card.clientWidth;
      if (!width) return;

      const nameSize = fitLabelSize(displayName, width, {
        max: limits.nameMax,
        min: limits.nameMin,
        charFactor: 0.52,
      });
      nameEl.style.fontSize = `${nameSize}px`;
      nameEl.style.letterSpacing = nameSize < 8 ? '0.15px' : `${Math.min(nameSize * 0.08, 1.2)}px`;

      if (tagEl) {
        const tagSize = fitLabelSize(displayTagline, width, {
          max: limits.tagMax,
          min: limits.tagMin,
          charFactor: 0.5,
        });
        tagEl.style.fontSize = `${tagSize}px`;
      }
    };

    applyFit();
    const observer = new ResizeObserver(applyFit);
    observer.observe(card);
    return () => observer.disconnect();
  }, [displayName, displayTagline, isRoster, limits]);

  return (
    <div
      ref={cardRef}
      className={`player-card${className ? ` ${className}` : ''}`}
      style={{
        '--pc-color': color,
        '--pc-color-rgb': rgb,
      }}
    >
      <div className="player-card__top-bar">
        <div className="player-card__top-line" />
        <div className="player-card__top-notch" />
        <div className="player-card__top-line" />
      </div>

      <div
        className="player-card__body"
        style={{
          borderColor: color,
          boxShadow: `0 16px 45px rgba(0,0,0,0.85), 0 0 38px rgba(${rgb}, 0.32), inset 0 0 20px rgba(${rgb}, 0.12)`,
        }}
      >
        <div className="player-card__img">
          {images.map((a) => (
            <img
              key={a.id}
              src={a.card}
              alt={a.name || playerName}
              className={a.id === activeId ? 'is-active' : ''}
            />
          ))}
        </div>
        <div className="player-card__banner" style={{ background: color }}>
          <span ref={nameRef}>{displayName}</span>
        </div>
        <div className="player-card__tagline" ref={tagRef}>
          {displayTagline}
        </div>
        <div className="player-card__accents">
          <div className="player-card__accent" />
          <div className="player-card__accent is-right" />
        </div>
      </div>
    </div>
  );
}
