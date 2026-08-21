import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import './challenges.css';
import { api } from '../lib/api';
import { auth } from '../lib/firebase';
import { subscribeSquadLive } from '../lib/liveTeam';
import { loadMyTeam } from './teamStore';
import { PS_SELECTION_CLOSED, PPT_SUBMISSION_CLOSED } from '../maintenance/enabled';

/** Module cache — paint instantly on remount */
let lastCatalog = null;

const PPT_ACCEPT =
  '.ppt,.pptx,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation';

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

function flattenPs(themes) {
  return (themes || []).flatMap((t) =>
    (t.problemStatements || []).map((ps) => ({
      ...ps,
      themeName: t.name,
      themeCategory: t.category,
    }))
  );
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Opens the system print dialog for the brief only (Save as PDF). No blank tab. */
function downloadPsPdf(ps) {
  const title = String(ps?.title || 'Problem Statement');
  const body = String(ps?.description || '');
  const code = ps?.code ? String(ps.code) : '';
  const metaParts = [code, ps?.themeCategory, ps?.themeName].filter(Boolean);
  const meta = metaParts.join(' · ') || 'Challenge brief';
  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"/><title>${escapeHtml(title)}</title>
<style>
  @page { margin: 16mm; size: auto; }
  html, body { margin: 0; padding: 0; background: #fff; color: #1a1a1a; }
  body { font-family: Georgia, 'Times New Roman', serif; line-height: 1.65; font-size: 14px; }
  .sheet { padding: 0; }
  h1 { font-size: 22px; margin: 0 0 8px; font-family: system-ui, sans-serif; font-weight: 700; }
  .meta { color: #555; font-size: 12px; margin: 0 0 22px; font-family: system-ui, sans-serif; }
  .body { white-space: pre-wrap; word-break: break-word; }
</style></head><body>
<div class="sheet">
  <h1>${escapeHtml(title)}</h1>
  <p class="meta">${escapeHtml(meta)}</p>
  <div class="body">${escapeHtml(body)}</div>
</div>
</body></html>`;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('title', 'Print problem statement');
  iframe.style.cssText =
    'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;';
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  const doc = iframe.contentDocument || win?.document;
  if (!win || !doc) {
    iframe.remove();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    try {
      iframe.remove();
    } catch {
      /* ignore */
    }
  };

  win.onafterprint = cleanup;
  setTimeout(() => {
    try {
      win.focus();
      win.print();
    } catch {
      cleanup();
    }
    // Fallback if onafterprint never fires (some browsers)
    setTimeout(cleanup, 60_000);
  }, 300);
}

/**
 * Challenges — Hardware / Software themes → problem statements → select + PPT.
 */
export default function ChallengesPage() {
  const [catalog, setCatalog] = useState(() => lastCatalog || { themes: [] });
  const [loading, setLoading] = useState(!lastCatalog);
  const [error, setError] = useState('');
  const [myTeam, setMyTeam] = useState(() => loadMyTeam());
  const [teamSnapshot, setTeamSnapshot] = useState(null);
  const [teamReady, setTeamReady] = useState(() => !loadMyTeam()?.teamId);

  const [rulesOpen, setRulesOpen] = useState(false);
  const [category, setCategory] = useState(null); // 'HARDWARE' | 'SOFTWARE' | 'MISC' | null
  const [activeThemeId, setActiveThemeId] = useState(null);
  const [viewerPs, setViewerPs] = useState(null);
  const [confirmPs, setConfirmPs] = useState(null);

  const [selecting, setSelecting] = useState(false);
  const [selectError, setSelectError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [templateBusy, setTemplateBusy] = useState(false);
  const [venueBusy, setVenueBusy] = useState(false);

  const leaderEmail = String(teamSnapshot?.leader?.email || teamSnapshot?.leaderId || '')
    .trim()
    .toLowerCase();
  const myEmail = String(auth.currentUser?.email || myTeam?.playerId || '')
    .trim()
    .toLowerCase();
  const isLeader =
    myTeam?.status === 'active' &&
    (myTeam?.role === 'leader' || (myEmail && leaderEmail === myEmail));
  const isTeamMember = myTeam?.status === 'active';
  const teamId = myTeam?.teamId || teamSnapshot?.id;
  const selectedPsId = teamSnapshot?.problemStatementId ?? null;

  const allPs = useMemo(() => flattenPs(catalog.themes), [catalog.themes]);
  const selectedInList = selectedPsId ? allPs.find((ps) => ps.id === selectedPsId) : null;
  const hasActiveSelection = Boolean(selectedInList);
  const selectionStale = Boolean(selectedPsId) && !selectedInList;
  const presentation = hasActiveSelection ? teamSnapshot?.presentation ?? null : null;

  const hardwareThemes = useMemo(
    () => (catalog.themes || []).filter((t) => t.category === 'HARDWARE'),
    [catalog.themes]
  );
  const softwareThemes = useMemo(
    () => (catalog.themes || []).filter((t) => t.category === 'SOFTWARE'),
    [catalog.themes]
  );
  const miscThemes = useMemo(
    () => (catalog.themes || []).filter((t) => t.category === 'MISC'),
    [catalog.themes]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getProblemStatements();
      const next =
        data && Array.isArray(data.themes)
          ? data
          : { themes: Array.isArray(data) ? [] : data?.themes || [] };
      lastCatalog = next;
      setCatalog(next);
    } catch (err) {
      if (!lastCatalog) {
        setError(err?.message || 'Could not load challenges.');
        setCatalog({ themes: [] });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    document.body.classList.add('ch-has-venue-dock');
    return () => {
      document.body.classList.remove('ch-has-venue-dock');
    };
  }, []);

  useEffect(() => {
    const email = auth.currentUser?.email?.trim().toLowerCase();
    if (!email) return undefined;
    return subscribeSquadLive(email, ({ myTeam: nextMy, team }) => {
      if (nextMy) setMyTeam(nextMy);
      if (team) setTeamSnapshot(team);
      if (team || !nextMy?.teamId) setTeamReady(true);
    });
  }, []);

  useEffect(() => {
    if (!myTeam?.teamId) return undefined;
    let cancelled = false;
    api
      .getMyTeam()
      .then((data) => {
        if (cancelled) return;
        if (data?.team) setTeamSnapshot(data.team);
        setTeamReady(true);
      })
      .catch(() => {
        if (!cancelled) setTeamReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [myTeam?.teamId]);

  useEffect(() => {
    if (!selectionStale || !myTeam?.teamId) return undefined;
    let cancelled = false;
    api
      .getMyTeam()
      .then((data) => {
        if (!cancelled && data?.team) setTeamSnapshot(data.team);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectionStale, myTeam?.teamId]);

  async function confirmSelection(ps) {
    if (PS_SELECTION_CLOSED) {
      setSelectError('Problem statement selection is closed.');
      return;
    }
    if (!ps || !teamId || selecting || hasActiveSelection) return;
    setSelecting(true);
    setSelectError('');
    try {
      const updated = await api.selectProblemStatement(teamId, ps.id);
      setTeamSnapshot((prev) => ({ ...(prev || {}), ...updated }));
      setConfirmPs(null);
      setViewerPs(null);
      // Refresh catalog so selectedByTeamsCount updates
      load();
    } catch (err) {
      setSelectError(err?.message || 'Could not confirm selection.');
    } finally {
      setSelecting(false);
    }
  }

  async function failUpload(message) {
    const msg = message || 'Could not upload presentation.';
    setUploadError(msg);
    window.alert(msg);
  }

  async function handleUpload(file) {
    if (PPT_SUBMISSION_CLOSED) {
      failUpload('PPT submission is closed.');
      return;
    }
    if (!file || !teamId || uploading || !hasActiveSelection) return;
    setUploadError('');
    const mimeType = defaultPptMime(file);
    if (
      !PPT_ACCEPT.includes(mimeType) &&
      !file.name.toLowerCase().endsWith('.ppt') &&
      !file.name.toLowerCase().endsWith('.pptx')
    ) {
      failUpload('Only PowerPoint files (.ppt, .pptx) are allowed.');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      failUpload('File is too large. Maximum size is 25 MB.');
      return;
    }
    setUploading(true);
    try {
      const updated = await api.uploadPresentation(teamId, file);
      setTeamSnapshot((prev) => ({ ...(prev || {}), ...updated }));
    } catch (err) {
      failUpload(err?.message || 'Could not upload presentation.');
    } finally {
      setUploading(false);
    }
  }

  async function handleDownloadPpt() {
    if (!teamId || downloading) return;
    setDownloading(true);
    try {
      const data = await api.getPresentationDownloadUrl(teamId);
      if (data?.downloadUrl) window.open(data.downloadUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setUploadError(err?.message || 'Could not download presentation.');
    } finally {
      setDownloading(false);
    }
  }

  async function handleDownloadTemplate() {
    if (PPT_SUBMISSION_CLOSED || templateBusy) return;
    setTemplateBusy(true);
    try {
      const data = await api.getPptTemplateDownloadUrl();
      if (data?.downloadUrl) {
        window.open(data.downloadUrl, '_blank', 'noopener,noreferrer');
      } else {
        throw new Error('Could not download PPT template.');
      }
    } catch (err) {
      const msg = err?.message || 'Could not download PPT template.';
      setUploadError(msg);
      window.alert(msg);
    } finally {
      setTemplateBusy(false);
    }
  }

  async function handleDownloadVenue() {
    if (venueBusy) return;
    setVenueBusy(true);
    try {
      const data = await api.getVenueSheetDownloadUrl();
      if (data?.downloadUrl) {
        window.open(data.downloadUrl, '_blank', 'noopener,noreferrer');
      } else {
        throw new Error('Could not download venue sheet.');
      }
    } catch (err) {
      const msg = err?.message || 'Could not download venue sheet.';
      setUploadError(msg);
      window.alert(msg);
    } finally {
      setVenueBusy(false);
    }
  }

  function toggleCategory(next) {
    setCategory((cur) => {
      if (cur === next) {
        setActiveThemeId(null);
        return null;
      }
      setActiveThemeId(null);
      return next;
    });
  }

  function toggleTheme(themeId) {
    setActiveThemeId((cur) => (cur === themeId ? null : themeId));
  }

  const browsingLocked = isTeamMember && hasActiveSelection;

  function renderThemeAccordion(themes, tone) {
    const emptyLabel =
      tone === 'hw' ? 'hardware' : tone === 'sw' ? 'software' : 'misc — student innovation';
    if (themes.length === 0) {
      return (
        <div className="ch-empty ch-empty--nested">
          No {emptyLabel} themes live yet.
        </div>
      );
    }

    const isMisc = tone === 'misc';

    return themes.map((theme) => {
      const open = activeThemeId === theme.id;
      const statements = theme.problemStatements || [];
      const briefPs = isMisc ? statements[0] || null : null;
      const teamCount = isMisc
        ? Number(briefPs?.selectedByTeamsCount) || 0
        : null;

      return (
        <article
          key={theme.id}
          className={`ch-card ch-card--theme ch-card--${tone}${open ? ' is-expanded' : ''}`}
        >
          <button
            type="button"
            className="ch-card-head"
            aria-expanded={open}
            onClick={() => toggleTheme(theme.id)}
          >
            <div className="ch-card-titles">
              <h2>{theme.name}</h2>
              <p className="ch-card-meta">
                {isMisc
                  ? `${teamCount} team${teamCount === 1 ? '' : 's'} chose this`
                  : `${statements.length} problem statement${statements.length === 1 ? '' : 's'}`}
              </p>
            </div>
            <span className={`ch-card-chevron${open ? ' is-open' : ''}`} aria-hidden>
              ▾
            </span>
          </button>

          {open && (
            <div className="ch-card-body">
                  {isMisc ? (
                <>
                  {briefPs?.code ? (
                    <p className="ch-misc-code">{briefPs.code}</p>
                  ) : null}
                  {theme.description ? (
                    <p className="ch-body-text ch-theme-desc">{theme.description}</p>
                  ) : (
                    <p className="ch-body-text">No brief text yet.</p>
                  )}
                  <div className="ch-misc-actions">
                    <button
                      type="button"
                      className="ch-download-btn"
                      onClick={() =>
                        downloadPsPdf({
                          id: briefPs?.id,
                          code: briefPs?.code,
                          title: briefPs?.title || theme.name,
                          description: briefPs?.description || theme.description || '',
                          themeName: theme.name,
                          themeCategory: theme.category,
                        })
                      }
                    >
                      Download as PDF
                    </button>
                    {isLeader && !hasActiveSelection && !PS_SELECTION_CLOSED && briefPs && (
                      <button
                        type="button"
                        className="ch-select-btn"
                        onClick={() => {
                          setSelectError('');
                          setConfirmPs({
                            ...briefPs,
                            title: briefPs.title || theme.name,
                            description: briefPs.description || theme.description || '',
                            themeName: theme.name,
                            themeCategory: theme.category,
                          });
                        }}
                      >
                        Choose this brief
                      </button>
                    )}
                  </div>
                  {!briefPs && (
                    <p className="ch-body-text">This brief is not selectable yet. Check back after publish.</p>
                  )}
                </>
              ) : (
                <>
                  {theme.description ? (
                    <p className="ch-body-text ch-theme-desc">{theme.description}</p>
                  ) : null}
                  {statements.length === 0 ? (
                    <p className="ch-body-text">No problem statements in this theme yet.</p>
                  ) : (
                    <div className="ch-ps-list">
                      {statements.map((ps, i) => {
                        const count = Number(ps.selectedByTeamsCount) || 0;
                        return (
                          <button
                            type="button"
                            key={ps.id}
                            className="ch-ps-row"
                            onClick={() =>
                              setViewerPs({
                                ...ps,
                                themeName: theme.name,
                                themeCategory: theme.category,
                              })
                            }
                          >
                            <span className="ch-ps-row__num">{ps.code || String(i + 1).padStart(2, '0')}</span>
                            <span className="ch-ps-row__main">
                              <strong>{ps.title}</strong>
                              <small className="ch-ps-row__count">
                                {count} team{count === 1 ? '' : 's'} chose this
                              </small>
                            </span>
                            <span className="ch-ps-row__cta">Open</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </article>
      );
    });
  }

  return (
    <>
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
        {loading && <div className="ch-empty">Loading challenges…</div>}
        {!loading && error && <div className="ch-empty ch-empty--error">{error}</div>}

        {!loading && !error && browsingLocked && selectedInList && (
          <>
            <div className="ch-hint ch-hint--locked">
              // Squad brief locked — your team&apos;s selected problem statement.
            </div>
            <button
              type="button"
              className="ch-ps-row is-locked"
              onClick={() => setViewerPs(selectedInList)}
            >
              <span className="ch-ps-row__meta">
                {selectedInList.code ? `${selectedInList.code} · ` : ''}
                {selectedInList.themeCategory} · {selectedInList.themeName}
              </span>
              <span className="ch-ps-row__locked-main">
                <strong>{selectedInList.title}</strong>
                <span className="ch-ps-row__cta">Open brief</span>
              </span>
            </button>
          </>
        )}

        {!loading && !error && teamReady && !browsingLocked && PS_SELECTION_CLOSED && (
          <div
            className={`ch-hint${
              isTeamMember && !selectedPsId ? ' ch-hint--disqualified' : ' ch-hint--locked'
            }`}
          >
            {isTeamMember && !selectedPsId
              ? '// Your team is disqualified — you did not select any problem statement.'
              : '// Problem statement selection is closed — browsing only.'}
          </div>
        )}

        {!loading && !error && !browsingLocked && (
          <>
            {isLeader && selectionStale && (
              <div className="ch-hint ch-hint--leader">
                Your previous problem statement was removed or reset. Select a new brief.
              </div>
            )}
            {isTeamMember && !isLeader && selectionStale && (
              <div className="ch-hint ch-hint--member">
                Your team&apos;s problem statement was removed. Your lead must select a new brief.
              </div>
            )}

            <div className="ch-accordion" aria-label="Challenge categories">
              <article
                className={`ch-card ch-card--cat ch-card--hw${
                  category === 'HARDWARE' ? ' is-expanded' : ''
                }`}
              >
                <button
                  type="button"
                  className="ch-card-head ch-card-head--cat"
                  aria-expanded={category === 'HARDWARE'}
                  onClick={() => toggleCategory('HARDWARE')}
                >
                  <div className="ch-card-titles">
                    <h2>Hardware</h2>
                    <p className="ch-card-meta">
                      {hardwareThemes.length} theme{hardwareThemes.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <span
                    className={`ch-card-chevron${category === 'HARDWARE' ? ' is-open' : ''}`}
                    aria-hidden
                  >
                    ▾
                  </span>
                </button>
                {category === 'HARDWARE' && (
                  <div className="ch-card-body ch-card-body--nested">
                    {renderThemeAccordion(hardwareThemes, 'hw')}
                  </div>
                )}
              </article>

              <article
                className={`ch-card ch-card--cat ch-card--sw${
                  category === 'SOFTWARE' ? ' is-expanded' : ''
                }`}
              >
                <button
                  type="button"
                  className="ch-card-head ch-card-head--cat"
                  aria-expanded={category === 'SOFTWARE'}
                  onClick={() => toggleCategory('SOFTWARE')}
                >
                  <div className="ch-card-titles">
                    <h2>Software</h2>
                    <p className="ch-card-meta">
                      {softwareThemes.length} theme{softwareThemes.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <span
                    className={`ch-card-chevron${category === 'SOFTWARE' ? ' is-open' : ''}`}
                    aria-hidden
                  >
                    ▾
                  </span>
                </button>
                {category === 'SOFTWARE' && (
                  <div className="ch-card-body ch-card-body--nested">
                    {renderThemeAccordion(softwareThemes, 'sw')}
                  </div>
                )}
              </article>

              <article
                className={`ch-card ch-card--cat ch-card--misc${
                  category === 'MISC' ? ' is-expanded' : ''
                }`}
              >
                <button
                  type="button"
                  className="ch-card-head ch-card-head--cat"
                  aria-expanded={category === 'MISC'}
                  onClick={() => toggleCategory('MISC')}
                >
                  <div className="ch-card-titles">
                    <h2>Misc — Student Innovation</h2>
                    <p className="ch-card-meta">
                      {miscThemes.length} theme{miscThemes.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <span
                    className={`ch-card-chevron${category === 'MISC' ? ' is-open' : ''}`}
                    aria-hidden
                  >
                    ▾
                  </span>
                </button>
                {category === 'MISC' && (
                  <div className="ch-card-body ch-card-body--nested">
                    {renderThemeAccordion(miscThemes, 'misc')}
                  </div>
                )}
              </article>
            </div>

            {!loading && (catalog.themes || []).length === 0 && (
              <div className="ch-empty">
                No themes published yet. Check back after admin publishes challenges.
              </div>
            )}
          </>
        )}

        {isLeader && hasActiveSelection && !PPT_SUBMISSION_CLOSED && (
          <section className="ch-upload" aria-label="Presentation upload">
            <div className="ch-upload-head">
              <span className="ch-upload-eyebrow">// Presentation</span>
              <h3>Upload squad PPT</h3>
              <p>Upload your team presentation for the locked problem statement.</p>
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

        {isTeamMember &&
          hasActiveSelection &&
          presentation &&
          (!isLeader || PPT_SUBMISSION_CLOSED) && (
          <section className="ch-upload ch-upload--view" aria-label="Team presentation">
            <div className="ch-upload-head">
              <span className="ch-upload-eyebrow">// Presentation</span>
              <h3>Team presentation</h3>
              <p>
                {PPT_SUBMISSION_CLOSED
                  ? 'PPT submission is closed. You can download your uploaded file.'
                  : 'Uploaded by your team lead.'}
              </p>
            </div>
            <div className="ch-upload-file">
              <span className="ch-upload-name">{presentation.fileName}</span>
              <span className="ch-upload-size">{formatFileSize(presentation.sizeBytes)}</span>
            </div>
            <button
              type="button"
              className="ch-download-btn"
              onClick={handleDownloadPpt}
              disabled={downloading}
            >
              {downloading ? 'Opening…' : 'Download PPT'}
            </button>
          </section>
        )}
      </main>

      {viewerPs && (
        <div className="ch-doc-overlay" role="dialog" aria-modal="true">
          <div className="ch-doc">
            <header className="ch-doc-head">
              <div>
                <span className="ch-doc-eyebrow">
                  {viewerPs.code ? `${viewerPs.code} · ` : ''}
                  {viewerPs.themeCategory || 'Brief'}
                  {viewerPs.themeName ? ` · ${viewerPs.themeName}` : ''}
                </span>
                <h2>{viewerPs.title}</h2>
                <p className="ch-doc-count">
                  {Number(viewerPs.selectedByTeamsCount) || 0} team
                  {(Number(viewerPs.selectedByTeamsCount) || 0) === 1 ? '' : 's'} have chosen this
                </p>
              </div>
              <button
                type="button"
                className="ch-doc-close"
                onClick={() => {
                  setViewerPs(null);
                  setSelectError('');
                  setConfirmPs(null);
                }}
              >
                Close
              </button>
            </header>

            <div className="ch-doc-body">
              <p className="ch-doc-text">{viewerPs.description}</p>
            </div>

            <footer className="ch-doc-foot">
              {selectError && !confirmPs && <p className="ch-confirm-error">{selectError}</p>}
              <div className="ch-doc-actions">
                <button
                  type="button"
                  className="ch-confirm-btn ch-confirm-btn--ghost"
                  onClick={() => downloadPsPdf(viewerPs)}
                >
                  Download as PDF
                </button>

                {isLeader && !hasActiveSelection && !PS_SELECTION_CLOSED && (
                  <button
                    type="button"
                    className="ch-confirm-btn ch-confirm-btn--primary"
                    disabled={selecting}
                    onClick={() => {
                      setSelectError('');
                      setConfirmPs(viewerPs);
                    }}
                  >
                    Choose this brief
                  </button>
                )}

                {isLeader &&
                  hasActiveSelection &&
                  viewerPs.id === selectedPsId &&
                  !PPT_SUBMISSION_CLOSED && (
                  <label className={`ch-upload-btn ch-upload-btn--inline${uploading ? ' is-busy' : ''}`}>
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
                )}

                {isLeader &&
                  hasActiveSelection &&
                  viewerPs.id === selectedPsId &&
                  PPT_SUBMISSION_CLOSED &&
                  presentation && (
                    <button
                      type="button"
                      className="ch-confirm-btn ch-confirm-btn--ghost"
                      onClick={handleDownloadPpt}
                      disabled={downloading}
                    >
                      {downloading ? 'Opening…' : 'Download PPT'}
                    </button>
                  )}

                {isTeamMember &&
                  !isLeader &&
                  hasActiveSelection &&
                  viewerPs.id === selectedPsId &&
                  presentation && (
                    <button
                      type="button"
                      className="ch-confirm-btn ch-confirm-btn--ghost"
                      onClick={handleDownloadPpt}
                      disabled={downloading}
                    >
                      {downloading ? 'Opening…' : 'Download PPT'}
                    </button>
                  )}
              </div>
              {uploadError && <p className="ch-upload-error">{uploadError}</p>}
            </footer>
          </div>
        </div>
      )}

      <button
        type="button"
        className="ch-rules-fab"
        onClick={() => setRulesOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={rulesOpen}
      >
        RULES
      </button>

      {rulesOpen && (
        <div
          className="ch-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ch-rules-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRulesOpen(false);
          }}
        >
          <div className="ch-rules-panel">
            <div className="ch-rules-panel__head">
              <div>
                <span className="ch-confirm-eyebrow">// Guidelines</span>
                <h2 id="ch-rules-title">Rules for Internal Hackathon</h2>
                <p className="ch-rules-subtitle">IAR SIH SPRINT 2026</p>
              </div>
              <button
                type="button"
                className="ch-rules-close"
                aria-label="Close rules"
                onClick={() => setRulesOpen(false)}
              >
                ×
              </button>
            </div>

            <div className="ch-rules-body">
              <h3 className="ch-rules-section">Important Guidelines</h3>
              <ol className="ch-rules-list">
                <li>
                  <strong>Once a problem statement has been selected, it cannot be changed.</strong>{' '}
                  The selected problem statement will be considered final, and no changes will be
                  permitted afterward.
                </li>
                <li>
                  <strong>
                    The PPT template provided by us must be strictly followed for the submission.
                  </strong>{' '}
                  No additional designs, animations, or modifications will be entertained. Any
                  violation of these guidelines will result in <strong>marks being deducted</strong>
                  .
                </li>
                <li>
                  <strong>
                    On the day of evaluation, both the MVP of your solution and the PPT are
                    mandatory.
                  </strong>{' '}
                  Teams can develop their solution/product after selecting the problem statement. On
                  the day of evaluation, teams are required to present the{' '}
                  <strong>MVP and the proposed solution</strong>.
                </li>
                <li>
                  <strong>
                    The presence of all 6 team members is mandatory on the day of evaluation.
                  </strong>
                </li>
                <li>
                  <strong>
                    Winners of the IAR Udaan Hackfest 2026 (GFG) will receive an additional 3 points
                    to their overall score
                  </strong>
                  , as promised by the authorities.
                </li>
              </ol>
            </div>

            <div className="ch-confirm-actions">
              <button
                type="button"
                className="ch-confirm-btn ch-confirm-btn--primary"
                onClick={() => setRulesOpen(false)}
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmPs && (
        <div className="ch-overlay" role="dialog" aria-modal="true" aria-labelledby="ch-confirm-title">
          <div className="ch-confirm-panel">
            <span className="ch-confirm-eyebrow">// Confirm selection</span>
            <h2 id="ch-confirm-title">Lock this problem statement?</h2>
            <p className="ch-confirm-copy">
              Your squad will only see the PS{' '}
              <strong>
                {confirmPs.code ? `${confirmPs.code} — ` : ''}
                {confirmPs.title}
              </strong>{' '}
              after you confirm.
            </p>
            <p className="ch-confirm-note">
              Note: Once selected, you cannot change your problem statement. This choice is final
              for your squad.
            </p>
            {selectError && <p className="ch-confirm-error">{selectError}</p>}
            <div className="ch-confirm-actions">
              <button
                type="button"
                className="ch-confirm-btn ch-confirm-btn--ghost"
                disabled={selecting}
                onClick={() => {
                  setConfirmPs(null);
                  setSelectError('');
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="ch-confirm-btn ch-confirm-btn--primary"
                disabled={selecting}
                onClick={() => confirmSelection(confirmPs)}
              >
                {selecting ? 'Locking…' : 'Confirm & lock'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    {createPortal(
      <>
        {isLeader && !PPT_SUBMISSION_CLOSED && (
          <button
            type="button"
            className="ch-ppt-dock hoverable"
            aria-label="Download PPT template"
            title="PPT Template"
            disabled={templateBusy}
            onClick={handleDownloadTemplate}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="12" y1="18" x2="12" y2="12" />
              <polyline points="9 15 12 18 15 15" />
            </svg>
            <span>{templateBusy ? 'Preparing…' : 'PPT Template'}</span>
          </button>
        )}
        <button
          type="button"
          className="ch-venue-dock hoverable"
          aria-label="Download venue sheet"
          title="Venue"
          disabled={venueBusy}
          onClick={handleDownloadVenue}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            <polyline points="9 22 9 12 15 12 15 22" />
          </svg>
          <span>{venueBusy ? 'Preparing…' : 'Venue'}</span>
        </button>
      </>,
      document.body
    )}
    </>
  );
}
