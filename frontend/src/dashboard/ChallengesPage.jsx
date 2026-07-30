import React, { useCallback, useEffect, useMemo, useState } from 'react';
import './challenges.css';
import { api } from '../lib/api';
import { auth } from '../lib/firebase';
import { subscribeSquadLive } from '../lib/liveTeam';
import { loadMyTeam } from './teamStore';

/** Module cache — paint instantly on remount */
let lastChallenges = null;

const PPT_ACCEPT =
  '.ppt,.pptx,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation';

function formatDate(value) {
  if (!value) return '';
  try {
    return new Date(value).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function defaultPptMime(file) {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.ppt')) return 'application/vnd.ms-powerpoint';
  return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
}

/** Matches GET /problem-statements order (live, createdAt desc). */
function orderedLiveItems(items) {
  return items
    .filter((ps) => ps.status !== 'DRAFT')
    .sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta || String(a.title).localeCompare(String(b.title));
    });
}

function formatPsNumber(value) {
  if (typeof value === 'number' && value > 0) return String(value).padStart(2, '0');
  return null;
}

/**
 * Challenges — problem statements posted by admin.
 * Team lead selects one brief; members see only the chosen brief after confirmation.
 */
export default function ChallengesPage() {
  const [items, setItems] = useState(() => lastChallenges || []);
  const [loading, setLoading] = useState(!lastChallenges);
  const [error, setError] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [myTeam, setMyTeam] = useState(() => loadMyTeam());
  const [teamSnapshot, setTeamSnapshot] = useState(null);
  const [confirmPs, setConfirmPs] = useState(null);
  const [selecting, setSelecting] = useState(false);
  const [selectError, setSelectError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [downloading, setDownloading] = useState(false);

  const isLeader = myTeam?.role === 'leader' && myTeam?.status === 'active';
  const isTeamMember = myTeam?.status === 'active';
  const teamId = myTeam?.teamId || teamSnapshot?.id;
  const selectedPsId = teamSnapshot?.problemStatementId ?? null;
  const storedPsNumber = teamSnapshot?.problemStatementNumber ?? null;

  const orderedItems = useMemo(() => orderedLiveItems(items), [items]);
  const numberById = useMemo(() => {
    const map = new Map();
    orderedItems.forEach((ps, index) => {
      map.set(ps.id, String(index + 1).padStart(2, '0'));
    });
    return map;
  }, [orderedItems]);

  const selectedInList = selectedPsId
    ? orderedItems.find((ps) => ps.id === selectedPsId)
    : null;
  const hasActiveSelection = Boolean(selectedInList);
  const selectionStale = Boolean(selectedPsId) && !selectedInList;
  const presentation = hasActiveSelection ? teamSnapshot?.presentation ?? null : null;

  const load = useCallback(async ({ quiet } = {}) => {
    if (!quiet) setLoading(true);
    setError('');
    try {
      const data = await api.getProblemStatements();
      const list = Array.isArray(data) ? data : [];
      lastChallenges = list;
      setItems(list);
    } catch (err) {
      if (!lastChallenges) {
        setError(err?.message || 'Could not load challenges.');
        setItems([]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const email = auth.currentUser?.email?.trim().toLowerCase();
    if (!email) return undefined;

    return subscribeSquadLive(email, ({ myTeam: nextMy, team }) => {
      if (nextMy) setMyTeam(nextMy);
      if (team) setTeamSnapshot(team);
    });
  }, []);

  useEffect(() => {
    if (!myTeam?.teamId) return undefined;
    let cancelled = false;
    api.getMyTeam()
      .then((data) => {
        if (!cancelled && data?.team) setTeamSnapshot(data.team);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [myTeam?.teamId]);

  useEffect(() => {
    if (!selectionStale || !myTeam?.teamId) return undefined;
    let cancelled = false;
    api.getMyTeam()
      .then((data) => {
        if (!cancelled && data?.team) setTeamSnapshot(data.team);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectionStale, myTeam?.teamId]);

  useEffect(() => {
    if (hasActiveSelection && selectedPsId) setExpandedId(selectedPsId);
  }, [hasActiveSelection, selectedPsId]);

  const visibleItems =
    isTeamMember && hasActiveSelection ? [selectedInList] : orderedItems;

  function displayNumber(ps) {
    if (hasActiveSelection && ps.id === selectedPsId) {
      const stored = formatPsNumber(storedPsNumber);
      if (stored) return stored;
    }
    return numberById.get(ps.id) || '--';
  }

  function toggleExpand(id) {
    if (isTeamMember && hasActiveSelection) return;
    setExpandedId((prev) => (prev === id ? null : id));
  }

  async function confirmSelection() {
    if (!confirmPs || !teamId || selecting) return;
    setSelecting(true);
    setSelectError('');
    try {
      const updated = await api.selectProblemStatement(teamId, confirmPs.id);
      setTeamSnapshot((prev) => ({ ...(prev || {}), ...updated }));
      setConfirmPs(null);
      setExpandedId(confirmPs.id);
    } catch (err) {
      setSelectError(err?.message || 'Could not confirm selection.');
    } finally {
      setSelecting(false);
    }
  }

  async function handleUpload(file) {
    if (!file || !teamId || uploading || !hasActiveSelection) return;
    setUploadError('');

    const mimeType = defaultPptMime(file);
    if (
      !PPT_ACCEPT.includes(mimeType) &&
      !file.name.toLowerCase().endsWith('.ppt') &&
      !file.name.toLowerCase().endsWith('.pptx')
    ) {
      setUploadError('Only PowerPoint files (.ppt, .pptx) are allowed.');
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      setUploadError('File is too large. Maximum size is 25 MB.');
      return;
    }

    setUploading(true);
    try {
      const { uploadUrl, storagePath } = await api.getPresentationUploadUrl(teamId, {
        fileName: file.name,
        mimeType,
        sizeBytes: file.size,
      });

      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': mimeType },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error('Upload to storage failed.');
      }

      const updated = await api.confirmPresentationUpload(teamId, {
        storagePath,
        fileName: file.name,
        mimeType,
        sizeBytes: file.size,
      });
      setTeamSnapshot((prev) => ({ ...(prev || {}), ...updated }));
    } catch (err) {
      setUploadError(err?.message || 'Could not upload presentation.');
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload() {
    if (!teamId || downloading) return;
    setDownloading(true);
    try {
      const data = await api.getPresentationDownloadUrl(teamId);
      if (data?.downloadUrl) {
        window.open(data.downloadUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setUploadError(err?.message || 'Could not download presentation.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="ch-shell">
      <div className="ch-bg" />

      <header className="ch-topbar">
        <div className="ch-title-block">
          <span className="eyebrow">// Challenges</span>
          <h1>Problem Statements</h1>
        </div>
        <div className="ch-topbar-right">
          <button type="button" className="ch-refresh" onClick={() => load()} disabled={loading}>
            Refresh
          </button>
        </div>
      </header>

      <main className="ch-list">
        {isTeamMember && !hasActiveSelection && !selectionStale && !isLeader && (
          <div className="ch-hint ch-hint--member">
            Your team lead will choose one problem statement. You can browse all briefs until then.
          </div>
        )}
        {isLeader && !hasActiveSelection && !selectionStale && (
          <div className="ch-hint ch-hint--leader">
            Select one problem statement for your squad. Confirm your choice when ready.
          </div>
        )}
        {isLeader && selectionStale && (
          <div className="ch-hint ch-hint--leader">
            Your previous problem statement was removed or reset. Select a new brief for your squad.
          </div>
        )}
        {isTeamMember && !isLeader && selectionStale && (
          <div className="ch-hint ch-hint--member">
            Your team&apos;s problem statement was removed. Your lead must select a new brief.
          </div>
        )}
        {isTeamMember && hasActiveSelection && (
          <div className="ch-hint ch-hint--locked">
            // Squad brief locked — showing your team&apos;s selected problem statement.
          </div>
        )}

        {loading && <div className="ch-empty">Loading challenges…</div>}
        {!loading && error && <div className="ch-empty ch-empty--error">{error}</div>}
        {!loading && !error && visibleItems.length === 0 && (
          <div className="ch-empty">
            {items.length === 0
              ? 'No problem statements posted yet. Check back after admin publishes briefs.'
              : 'No problem statements available right now.'}
          </div>
        )}

        {!loading &&
          !error &&
          visibleItems.map((ps) => {
            const isOpen = expandedId === ps.id || (hasActiveSelection && ps.id === selectedPsId);
            const num = displayNumber(ps);
            const lockedOpen = isTeamMember && hasActiveSelection;
            return (
              <article
                key={ps.id}
                className={`ch-card${isOpen ? ' is-expanded' : ''}${lockedOpen ? ' is-locked' : ''}`}
              >
                <button
                  type="button"
                  className="ch-card-head"
                  onClick={() => toggleExpand(ps.id)}
                  aria-expanded={isOpen}
                  disabled={lockedOpen}
                >
                  <span className="ch-card-index">{num}</span>
                  <div className="ch-card-titles">
                    <h2>{ps.title}</h2>
                    <p className="ch-card-meta">
                      {formatDate(ps.createdAt)
                        ? `Posted ${formatDate(ps.createdAt)}`
                        : 'Problem statement'}
                      {lockedOpen
                        ? ' · Squad brief'
                        : isOpen
                          ? ' · Tap to collapse'
                          : ' · Tap to read brief'}
                    </p>
                  </div>
                  {!lockedOpen && (
                    <span className={`ch-card-chevron${isOpen ? ' is-open' : ''}`} aria-hidden>
                      ▾
                    </span>
                  )}
                </button>

                {isOpen && (
                  <div className="ch-card-body">
                    <span className="ch-body-label">// Brief</span>
                    <p className="ch-body-text">{ps.description}</p>
                    {isLeader && !hasActiveSelection && (
                      <button
                        type="button"
                        className="ch-select-btn"
                        onClick={() => {
                          setSelectError('');
                          setConfirmPs(ps);
                        }}
                      >
                        Select this brief
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}

        {isLeader && hasActiveSelection && (
          <section className="ch-upload" aria-label="Presentation upload">
            <div className="ch-upload-head">
              <span className="ch-upload-eyebrow">// Presentation</span>
              <h3>Upload squad PPT</h3>
              <p>Upload your team presentation after locking a problem statement.</p>
            </div>

            {presentation && (
              <div className="ch-upload-file">
                <span className="ch-upload-name">{presentation.fileName}</span>
                <span className="ch-upload-size">{formatFileSize(presentation.sizeBytes)}</span>
              </div>
            )}

            {uploadError && <p className="ch-upload-error">{uploadError}</p>}

            <label className={`ch-upload-btn${uploading ? ' is-busy' : ''}`}>
              <input
                type="file"
                accept={PPT_ACCEPT}
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) handleUpload(file);
                }}
              />
              {uploading ? 'Uploading…' : presentation ? 'Replace PPT' : 'Upload PPT'}
            </label>
          </section>
        )}

        {isTeamMember && !isLeader && hasActiveSelection && presentation && (
          <section className="ch-upload ch-upload--view" aria-label="Team presentation">
            <div className="ch-upload-head">
              <span className="ch-upload-eyebrow">// Presentation</span>
              <h3>Team presentation</h3>
              <p>Uploaded by your team lead.</p>
            </div>
            <div className="ch-upload-file">
              <span className="ch-upload-name">{presentation.fileName}</span>
              <span className="ch-upload-size">{formatFileSize(presentation.sizeBytes)}</span>
            </div>
            <button
              type="button"
              className="ch-download-btn"
              onClick={handleDownload}
              disabled={downloading}
            >
              {downloading ? 'Opening…' : 'Download PPT'}
            </button>
          </section>
        )}
      </main>

      {confirmPs && (
        <div className="ch-overlay" role="dialog" aria-modal="true" aria-labelledby="ch-confirm-title">
          <div className="ch-confirm-panel">
            <span className="ch-confirm-eyebrow">// Confirm selection</span>
            <h2 id="ch-confirm-title">Lock this problem statement?</h2>
            <p className="ch-confirm-copy">
              Your squad will only see the PS <strong>{confirmPs.title}</strong> after you
              confirm.
            </p>
            <p className="ch-confirm-note">
              Note: Once selected, you cannot change your problem statement. This choice is
              final for your squad.
            </p>
            {selectError && <p className="ch-confirm-error">{selectError}</p>}
            <div className="ch-confirm-actions">
              <button
                type="button"
                className="ch-confirm-btn ch-confirm-btn--ghost"
                onClick={() => {
                  setConfirmPs(null);
                  setSelectError('');
                }}
                disabled={selecting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ch-confirm-btn ch-confirm-btn--primary"
                onClick={confirmSelection}
                disabled={selecting}
              >
                {selecting ? 'Confirming…' : 'Confirm selection'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
