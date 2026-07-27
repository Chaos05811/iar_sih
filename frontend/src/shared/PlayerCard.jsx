import React, { useMemo } from 'react';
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
}) {
  const rgb = colorRgb || hexToRgb(color);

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

  return (
    <div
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
          <span>{String(playerName).toUpperCase()}</span>
        </div>
        <div className="player-card__tagline">{tagline}</div>
        <div className="player-card__accents">
          <div className="player-card__accent" />
          <div className="player-card__accent is-right" />
        </div>
      </div>
    </div>
  );
}
