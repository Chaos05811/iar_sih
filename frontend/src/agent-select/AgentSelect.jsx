import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AGENTS, ROLE_ICONS } from './agents';
import PlayerCard from '../shared/PlayerCard';
import { api } from '../lib/api';
import { cacheProfile } from '../lib/authSession';
import './agentSelect.css';

function getPlayerName() {
  const fromStorage = localStorage.getItem('sihPlayerName');
  if (fromStorage && fromStorage.trim()) return fromStorage.trim();
  return 'AGENT';
}

export default function AgentSelect() {
  const navigate = useNavigate();
  const [selectedId, setSelectedId] = useState(3);
  const [descFade, setDescFade] = useState('fade-in');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [takenIds, setTakenIds] = useState(new Set());
  const playerName = useMemo(() => getPlayerName(), []);

  const agent = AGENTS.find((a) => a.id === selectedId) || AGENTS[2];

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--agent-color', agent.color);
    root.style.setProperty('--agent-color-rgb', agent.colorRgb);
  }, [agent]);

  useEffect(() => {
    let cancelled = false;
    api
      .getAgents()
      .then((data) => {
        if (cancelled) return;
        const taken = new Set(
          (data?.locks || [])
            .filter((lock) => lock.email)
            .map((lock) => Number(lock.cardId))
            .filter((id) => !Number.isNaN(id))
        );
        setTakenIds(taken);
      })
      .catch(() => {
        /* availability is best-effort */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selectAgent = useCallback((id) => {
    setSelectedId((prev) => {
      if (id === prev) return prev;
      setDescFade('fade-out');
      setTimeout(() => {
        setSelectedId(id);
        setDescFade('fade-in');
      }, 120);
      return prev;
    });
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      const idx = AGENTS.findIndex((a) => a.id === selectedId);
      let next = idx;
      switch (e.key) {
        case 'ArrowRight':
          next = Math.min(idx + 1, AGENTS.length - 1);
          break;
        case 'ArrowLeft':
          next = Math.max(idx - 1, 0);
          break;
        case 'ArrowDown':
          next = Math.min(idx + 3, AGENTS.length - 1);
          break;
        case 'ArrowUp':
          next = Math.max(idx - 3, 0);
          break;
        default:
          return;
      }
      if (next !== idx) {
        e.preventDefault();
        selectAgent(AGENTS[next].id);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selectedId, selectAgent]);

  const lockIn = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const user = await api.claimAgent(String(selectedId));
      cacheProfile(user);
      localStorage.setItem('sihSelectedAgent', String(selectedId));
      localStorage.setItem('sihPlayerName', playerName);
      navigate('/menu');
    } catch (err) {
      setError(err.message || 'Could not lock this agent card.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="agent-select"
      style={{
        ['--agent-color']: agent.color,
        ['--agent-color-rgb']: agent.colorRgb,
      }}
    >
      <button
        type="button"
        className="brand-back hoverable"
        title="Return to Landing Page"
        onClick={() => navigate('/')}
      >
        <span className="brand-slash">//</span>SIH SPRINT
        <span className="brand-year"> 2026</span>
      </button>

      <div className="bg-fullbleed">
        {AGENTS.map((a) => (
          <img
            key={a.id}
            src={a.bg}
            alt=""
            className={a.id === selectedId ? 'active' : ''}
          />
        ))}
      </div>
      <div className="bg-scrim" />
      <div className="bg-grid-texture" />

      <div className="page-container">
        <div className="main-layout">
          <div className="left-zone">
            <div className="grid-header">
              <div className="grid-header-label">
                CHOOSE YOUR <span>PROFILE</span>
              </div>
            </div>

            <div className="agent-grid">
              {AGENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`agent-tile hoverable${a.id === selectedId ? ' selected' : ''}${takenIds.has(a.id) ? ' is-taken' : ''}`}
                  aria-label={`Select ${a.name}`}
                  style={{ ['--agent-color']: a.color }}
                  onClick={() => !takenIds.has(a.id) && selectAgent(a.id)}
                >
                  <img src={a.card} alt={a.name} />
                  <span className="tile-num">0{a.id}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="right-zone">
            <div className="agent-info">
              <div className="info-role">
                <svg
                  className="info-role-icon"
                  viewBox="0 0 24 24"
                  dangerouslySetInnerHTML={{ __html: ROLE_ICONS[agent.role] || '' }}
                />
                <span className="info-role-label">{agent.role.toUpperCase()}</span>
              </div>
              <div className="info-agent-name">{agent.name.toUpperCase()}</div>
              <div className="info-divider" />
              <div className={`info-desc ${descFade}`}>{agent.description}</div>
              {error ? (
                <div className="info-desc" style={{ color: '#ff6b6b', marginTop: 12 }}>
                  {error}
                </div>
              ) : null}
            </div>

            <PlayerCard
              playerName={playerName}
              color={agent.color}
              colorRgb={agent.colorRgb}
              agents={AGENTS}
              selectedId={selectedId}
            />
          </div>
        </div>

        <div className="bottom-bar">
          <button
            type="button"
            className="lockin-btn hoverable"
            onClick={lockIn}
            disabled={busy || takenIds.has(selectedId)}
          >
            {busy ? 'LOCKING…' : 'LOCK IN'}
          </button>
        </div>
      </div>
    </div>
  );
}
