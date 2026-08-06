import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api.js";

const NAV = [
  { id: "teams", label: "Teams", hint: "Review & decide" },
  { id: "players", label: "Players", hint: "Directory" },
  { id: "announcements", label: "Announcements", hint: "Broadcast" },
  { id: "scores", label: "Scores", hint: "Ranked feed" },
  { id: "winners", label: "Winner", hint: "Results podium" },
  { id: "problems", label: "Problem Statements", hint: "Challenges" }
];

const TEAM_FILTERS = ["PENDING", "APPROVED", "REJECTED", "DRAFT", "ALL"];
const ROLE_FILTERS = ["ALL", "LEADER", "MEMBER", "INDIVIDUAL", "ADMIN"];

function formatDate(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return String(value);
  }
}

function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function liveProblems(problems) {
  return problems
    .filter((p) => p.status === "LIVE")
    .sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta || a.title.localeCompare(b.title);
    });
}

function problemStatementMeta(team, problems) {
  if (!team?.problemStatementId) return null;
  const storedNum =
    typeof team.problemStatementNumber === "number" && team.problemStatementNumber > 0
      ? String(team.problemStatementNumber).padStart(2, "0")
      : null;
  const live = liveProblems(problems);
  const idx = live.findIndex((p) => p.id === team.problemStatementId);
  const ps =
    live.find((p) => p.id === team.problemStatementId) ||
    problems.find((p) => p.id === team.problemStatementId);
  const num = storedNum || (idx >= 0 ? String(idx + 1).padStart(2, "0") : "—");
  return { num, title: ps?.title || "Removed brief", ps };
}

function TeamSubmissionPanel({ team, problems, saving, onDownloadPpt, showChange, onChangePs }) {
  const psMeta = problemStatementMeta(team, problems);
  const presentation = team?.presentation;

  return (
    <div className="ap-submission-block">
      <div className="ap-submission-head">
        <span className="ap-eyebrow">// Squad submission</span>
      </div>
      <div className="ap-submission-grid">
        <div className="ap-submission-item">
          <span className="ap-submission-label">Problem statement</span>
          {psMeta ? (
            <div className="ap-ps-row">
              <p className="ap-submission-value">
                <span className="ap-ps-num">#{psMeta.num}</span>
                <span>{psMeta.title}</span>
              </p>
              {showChange && onChangePs && (
                <button
                  type="button"
                  className="ap-btn ap-btn--sm ap-btn--ghost"
                  disabled={saving}
                  onClick={() => onChangePs(team)}
                >
                  Change
                </button>
              )}
            </div>
          ) : (
            <p className="ap-muted">Not selected yet</p>
          )}
        </div>
        <div className="ap-submission-item">
          <span className="ap-submission-label">Uploaded PPT</span>
          {presentation ? (
            <div className="ap-ppt-row">
              <div className="ap-ppt-file">
                <strong>{presentation.fileName}</strong>
                <small>{formatFileSize(presentation.sizeBytes)}</small>
              </div>
              <button
                type="button"
                className="ap-btn ap-btn--sm"
                disabled={saving}
                onClick={() => onDownloadPpt(team.id)}
              >
                Open PPT
              </button>
            </div>
          ) : (
            <p className="ap-muted">Not uploaded yet</p>
          )}
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ state }) {
  return (
    <span className={`ap-badge ap-badge--${String(state || "draft").toLowerCase()}`}>
      {state || "DRAFT"}
    </span>
  );
}

function RoleBadge({ role }) {
  return (
    <span className={`ap-badge ap-badge--role-${String(role || "individual").toLowerCase()}`}>
      {role}
    </span>
  );
}

function Empty({ children }) {
  return <div className="ap-empty">{children}</div>;
}

export default function AdminPanel({ adminUser, onSignOut }) {
  const [section, setSection] = useState("teams");
  const [teamFilter, setTeamFilter] = useState("PENDING");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [userQuery, setUserQuery] = useState("");
  const [allTeams, setAllTeams] = useState([]);
  const [users, setUsers] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [problems, setProblems] = useState([]);
  const [selectedTeamId, setSelectedTeamId] = useState(null);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [rejectMode, setRejectMode] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [scoreDrafts, setScoreDrafts] = useState({});
  const [announcementForm, setAnnouncementForm] = useState({
    title: "",
    body: "",
    sendEmail: false
  });
  const [problemForm, setProblemForm] = useState({ title: "", description: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const teams = useMemo(() => {
    if (teamFilter === "ALL") return allTeams;
    return allTeams.filter((t) => t.state === teamFilter);
  }, [allTeams, teamFilter]);

  const approvedTeams = useMemo(
    () => allTeams.filter((t) => t.state === "APPROVED"),
    [allTeams]
  );

  const pendingCount = useMemo(
    () => allTeams.filter((t) => t.state === "PENDING").length,
    [allTeams]
  );

  const draftProblemCount = useMemo(
    () => problems.filter((p) => p.status === "DRAFT").length,
    [problems]
  );

  const mergeTeamLocal = useCallback((updated) => {
    if (!updated?.id) return;
    setAllTeams((cur) => {
      const idx = cur.findIndex((t) => t.id === updated.id);
      if (idx < 0) return [...cur, updated];
      const next = [...cur];
      next[idx] = { ...next[idx], ...updated };
      return next;
    });
    setSelectedTeam((cur) => (cur?.id === updated.id ? { ...cur, ...updated } : cur));
    if (updated.state === "APPROVED") {
      setScoreDrafts((d) => ({
        ...d,
        [updated.id]: d[updated.id] ?? String(updated.score ?? 0)
      }));
    }
  }, []);

  const loadCore = useCallback(
    async (overrides = {}) => {
      const nextRoleFilter = overrides.roleFilter ?? roleFilter;
      const nextQuery = overrides.userQuery !== undefined ? overrides.userQuery : userQuery;
      const nextTeamFilter = overrides.teamFilter ?? teamFilter;

      setLoading(true);
      setError("");
      try {
        const [teamData, userData, news, ps] = await Promise.all([
          api.getAdminTeams(),
          api.getUsers({ role: nextRoleFilter, q: nextQuery }),
          api.getAnnouncements(),
          api.getProblemStatements()
        ]);
        setAllTeams(teamData);
        setUsers(userData);
        setAnnouncements(news);
        setProblems(ps);
        setSelectedTeamId((current) => {
          if (teamData.some((t) => t.id === current)) return current;
          const filtered =
            nextTeamFilter === "ALL"
              ? teamData
              : teamData.filter((t) => t.state === nextTeamFilter);
          return filtered[0]?.id ?? null;
        });
        setScoreDrafts((prev) => {
          const next = { ...prev };
          teamData
            .filter((t) => t.state === "APPROVED")
            .forEach((t) => {
              if (next[t.id] === undefined) next[t.id] = String(t.score ?? 0);
            });
          return next;
        });
      } catch (err) {
        setError(err.message || "Failed to load admin data.");
      } finally {
        setLoading(false);
      }
    },
    [roleFilter, userQuery, teamFilter]
  );

  useEffect(() => {
    loadCore();
    // Initial load + role filter changes (users). Team filter is in-memory only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roleFilter]);

  useEffect(() => {
    setSelectedTeamId((current) => {
      if (teams.some((t) => t.id === current)) return current;
      return teams[0]?.id ?? null;
    });
  }, [teamFilter, teams]);

  useEffect(() => {
    setRejectMode(false);
    setFeedback("");
    if (!selectedTeamId) {
      setSelectedTeam(null);
      setDetailLoading(false);
      return;
    }

    let cancelled = false;
    setDetailLoading(true);
    api
      .getAdminTeam(selectedTeamId)
      .then((team) => {
        if (!cancelled) setSelectedTeam(team);
      })
      .catch((err) => {
        if (!cancelled) {
          setSelectedTeam(null);
          setError(err.message || "Failed to load team details.");
        }
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedTeamId]);

  async function flash(fn) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (err) {
      setError(err.message || "Action failed.");
    } finally {
      setSaving(false);
    }
  }

  async function approveTeam(team) {
    if (!team || team.state !== "PENDING") return;
    await flash(async () => {
      const updated = await api.updateTeamStatus(team.id, { status: "APPROVED" });
      mergeTeamLocal(updated);
      setSelectedTeam(updated);
      setNotice(`${updated.name} approved.`);
      setTeamFilter("APPROVED");
      setSelectedTeamId(updated.id);
      await loadCore({ teamFilter: "APPROVED" });
    });
  }

  async function rejectTeam(team) {
    if (!team || team.state !== "PENDING") return;
    const text = feedback.trim();
    if (text.length < 5) {
      setError("Feedback is required when rejecting (at least 5 characters).");
      setRejectMode(true);
      return;
    }
    await flash(async () => {
      const updated = await api.updateTeamStatus(team.id, {
        status: "REJECTED",
        feedback: text
      });
      mergeTeamLocal(updated);
      setSelectedTeam(updated);
      setNotice(`${updated.name} rejected. Leader notified.`);
      setFeedback("");
      setRejectMode(false);
      setTeamFilter("REJECTED");
      setSelectedTeamId(updated.id);
      await loadCore({ teamFilter: "REJECTED" });
    });
  }

  async function saveScore(teamId) {
    const raw = scoreDrafts[teamId];
    const score = Number(raw);
    if (!Number.isFinite(score) || score < 0) {
      setError("Enter a valid score (0–9999).");
      return;
    }
    await flash(async () => {
      const updated = await api.updateTeamScore(teamId, { score: Math.floor(score) });
      mergeTeamLocal(updated);
      setSelectedTeam(updated);
      setNotice(`Score set for ${updated.name}: ${updated.scoreLabel}.`);
      await loadCore();
    });
  }

  async function setTeamWinner(team, isWinner) {
    if (!team) return;
    if (isWinner) {
      if (
        !window.confirm(
          `Declare "${team.name}" as the Results Podium winner?\n\nAny previous winner will be cleared.`
        )
      ) {
        return;
      }
    } else if (
      !window.confirm(
        `Remove "${team.name}" from winner?\n\nThe Results Podium will go back to TBD.`
      )
    ) {
      return;
    }
    await flash(async () => {
      const updated = await api.updateTeamWinner(team.id, { isWinner });
      mergeTeamLocal(updated);
      if (isWinner) {
        setAllTeams((cur) =>
          cur.map((t) =>
            t.id === updated.id ? { ...t, ...updated } : { ...t, isWinner: false }
          )
        );
      }
      setSelectedTeam(updated);
      setNotice(
        isWinner
          ? `${updated.name} declared as winner — now on the Results Podium.`
          : `${updated.name} removed from winner — podium is TBD again.`
      );
      await loadCore();
    });
  }

  async function downloadPresentation(teamId) {
    await flash(async () => {
      const data = await api.getTeamPresentationDownloadUrl(teamId);
      if (data?.downloadUrl) {
        window.open(data.downloadUrl, "_blank", "noopener,noreferrer");
      }
    });
  }

  async function resetTeamProblemStatement(team) {
    if (!team?.problemStatementId) return;
    if (
      !window.confirm(
        `Allow "${team.name}" to select a problem statement again?\n\nTheir current selection and uploaded PPT will be cleared. The team lead can pick a new brief on Challenges.`
      )
    ) {
      return;
    }
    await flash(async () => {
      const updated = await api.resetTeamProblemStatement(team.id);
      mergeTeamLocal(updated);
      setSelectedTeam(updated);
      setNotice(`${team.name} can select a problem statement again.`);
      setSelectedTeamId(team.id);
      await loadCore();
    });
  }

  async function removeTeam(team) {
    if (!team) return;
    if (!window.confirm(`Delete team "${team.name}"? All members become lone wolves.`)) return;
    await flash(async () => {
      await api.deleteTeam(team.id);
      setAllTeams((cur) => cur.filter((t) => t.id !== team.id));
      setSelectedTeam((cur) => (cur?.id === team.id ? null : cur));
      setSelectedTeamId((cur) => (cur === team.id ? null : cur));
      setNotice(`Team ${team.name} deleted.`);
      await loadCore();
    });
  }

  async function removeMemberFromTeam(team, member) {
    if (!team || !member?.email) return;
    const isLead =
      member.role === "LEADER" || member.email === team.leader?.email;
    if (isLead) {
      setError("Cannot remove the team leader. Delete the team instead.");
      return;
    }
    if (
      !window.confirm(
        `Remove ${member.name} (${member.email}) from "${team.name}"?\n\nThey become a lone wolf. The team goes back to DRAFT so the leader can add someone and ask for approval again.`
      )
    ) {
      return;
    }
    await flash(async () => {
      const updated = await api.removeTeamMember(team.id, member.email);
      mergeTeamLocal(updated);
      setSelectedTeam(updated);
      setNotice(
        `Removed ${member.name}. Team is now ${updated.state || "DRAFT"} — leader can refill and resubmit.`
      );
      setTeamFilter(updated.state || "DRAFT");
      setSelectedTeamId(updated.id || team.id);
      await loadCore({ teamFilter: updated.state || "DRAFT" });
    });
  }

  async function removeUser(user) {
    if (!user || user.role === "ADMIN") return;
    if (
      !window.confirm(
        `Delete player "${user.name}" (${user.email})? This cannot be undone.`
      )
    ) {
      return;
    }
    await flash(async () => {
      await api.deleteUser(user.email);
      setNotice(`Deleted ${user.name}.`);
      await loadCore();
    });
  }

  async function postAnnouncement(event) {
    event.preventDefault();
    await flash(async () => {
      const created = await api.postAnnouncement(announcementForm);
      setAnnouncements((cur) => [created, ...cur]);
      setAnnouncementForm({ title: "", body: "", sendEmail: false });
      setNotice(
        created.sendEmail
          ? "Announcement posted, emailed, and pushed to all students."
          : "Announcement posted and pushed to all students."
      );
    });
  }

  async function postProblem(event) {
    event.preventDefault();
    await flash(async () => {
      const created = await api.createProblemStatement(problemForm);
      setProblems((cur) => [created, ...cur]);
      setProblemForm({ title: "", description: "" });
      setNotice(`"${created.title}" saved as draft. Publish when ready for Challenges.`);
    });
  }

  async function publishAllDrafts() {
    if (draftProblemCount === 0) {
      setError("No draft problem statements to publish.");
      return;
    }
    if (
      !window.confirm(
        `Publish all ${draftProblemCount} draft problem statement(s)? They will appear on Challenges for all students.`
      )
    ) {
      return;
    }
    await flash(async () => {
      const result = await api.publishProblemStatements();
      const count = result.published ?? result.items?.length ?? 0;
      if (result.items?.length) {
        const byId = new Map(result.items.map((p) => [p.id, p]));
        setProblems((cur) =>
          cur.map((p) => (byId.has(p.id) ? byId.get(p.id) : p))
        );
      } else {
        await loadCore();
      }
      setNotice(
        count > 0
          ? `${count} problem statement(s) are now live on Challenges.`
          : "No drafts were published."
      );
    });
  }

  async function removeProblem(ps) {
    if (!window.confirm(`Delete problem statement "${ps.title}"?`)) return;
    await flash(async () => {
      await api.deleteProblemStatement(ps.id);
      setProblems((cur) => cur.filter((p) => p.id !== ps.id));
      setNotice("Problem statement removed.");
    });
  }

  return (
    <div className="ap-shell">
      <aside className="ap-nav">
        <div className="ap-brand">
          <span className="ap-brand-eyebrow">IAR SIH</span>
          <h1>Admin</h1>
          <p>Control console</p>
        </div>

        <nav className="ap-nav-list" aria-label="Admin sections">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`ap-nav-item${section === item.id ? " is-active" : ""}`}
              onClick={() => setSection(item.id)}
            >
              <span className="ap-nav-label">{item.label}</span>
              <span className="ap-nav-hint">{item.hint}</span>
            </button>
          ))}
        </nav>

        <div className="ap-nav-meta">
          <div>
            <strong>{pendingCount}</strong>
            <span>Pending</span>
          </div>
          <div>
            <strong>{users.length}</strong>
            <span>Players</span>
          </div>
          <div>
            <strong>{approvedTeams.length}</strong>
            <span>Approved</span>
          </div>
        </div>

        <div className="ap-nav-session">
          <p className="ap-nav-session-email">{adminUser?.email || adminUser?.id || "Admin"}</p>
          <button type="button" className="ap-btn ap-btn--ghost ap-btn--sm" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </aside>

      <main className="ap-main">
        <header className="ap-topbar">
          <div>
            <p className="ap-eyebrow">// {NAV.find((n) => n.id === section)?.hint}</p>
            <h2>{NAV.find((n) => n.id === section)?.label}</h2>
          </div>
          <button type="button" className="ap-btn ap-btn--ghost" onClick={loadCore} disabled={loading || saving}>
            Refresh
          </button>
        </header>

        {error && <div className="ap-alert ap-alert--error">{error}</div>}
        {notice && <div className="ap-alert ap-alert--ok">{notice}</div>}

        {section === "teams" && (
          <div className="ap-grid ap-grid--teams">
            <section className="ap-panel">
              <div className="ap-panel-head">
                <h3>Squad queue</h3>
                <div className="ap-chips">
                  {TEAM_FILTERS.map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={`ap-chip${teamFilter === f ? " is-active" : ""}`}
                      onClick={() => setTeamFilter(f)}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {loading ? (
                <Empty>Loading teams…</Empty>
              ) : teams.length === 0 ? (
                <Empty>No teams in this filter.</Empty>
              ) : (
                <div className="ap-team-list">
                  {teams.map((team) => (
                    <button
                      key={team.id}
                      type="button"
                      className={`ap-team-row${selectedTeamId === team.id ? " is-selected" : ""}`}
                      onClick={() => setSelectedTeamId(team.id)}
                    >
                      <div>
                        <strong>{team.name}</strong>
                        <small>{team.teamCode}</small>
                      </div>
                      <div className="ap-team-row-meta">
                        <span>
                          {team.memberCount}/{team.maxSize}
                        </span>
                        <StatusBadge state={team.state} />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="ap-panel ap-panel--detail">
              {detailLoading && selectedTeamId ? (
                <Empty>Loading team details…</Empty>
              ) : !selectedTeam ? (
                <Empty>Select a team to review.</Empty>
              ) : (
                <>
                  <div className="ap-detail-head">
                    <div>
                      <p className="ap-eyebrow">Team lead · {selectedTeam.leader?.email}</p>
                      <h3>{selectedTeam.name}</h3>
                      <p className="ap-muted">
                        Code {selectedTeam.teamCode} · {selectedTeam.memberCount}/
                        {selectedTeam.maxSize} members
                      </p>
                    </div>
                    <StatusBadge state={selectedTeam.state} />
                  </div>

                  <div className="ap-roster">
                    {(selectedTeam.members || []).map((m) => {
                      const isLead =
                        m.role === "LEADER" || m.email === selectedTeam.leader?.email;
                      return (
                        <div key={m.id || m.email} className="ap-roster-item">
                          <div className="ap-roster-item__main">
                            <strong>{m.name}</strong>
                            <span>
                              {m.email}
                              {isLead ? " · Lead" : ""}
                            </span>
                          </div>
                          {!isLead && (
                            <button
                              type="button"
                              className="ap-btn ap-btn--sm ap-btn--danger"
                              disabled={saving}
                              onClick={() => removeMemberFromTeam(selectedTeam, m)}
                              title="Remove from team (keeps their account)"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {selectedTeam.feedback && (
                    <div className="ap-feedback-stored">
                      <span className="ap-eyebrow">Stored feedback</span>
                      <p>{selectedTeam.feedback}</p>
                    </div>
                  )}

                  {selectedTeam.state === "PENDING" && (
                    <div className="ap-actions-block">
                      {!rejectMode ? (
                        <div className="ap-btn-row">
                          <button
                            type="button"
                            className="ap-btn ap-btn--cyan"
                            disabled={saving}
                            onClick={() => approveTeam(selectedTeam)}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            className="ap-btn ap-btn--danger"
                            disabled={saving}
                            onClick={() => setRejectMode(true)}
                          >
                            Disapprove
                          </button>
                        </div>
                      ) : (
                        <div className="ap-reject-box">
                          <label className="ap-field">
                            <span>Feedback for team leader (required)</span>
                            <textarea
                              value={feedback}
                              onChange={(e) => setFeedback(e.target.value)}
                              placeholder="Explain what to fix before re-submitting…"
                              rows={4}
                            />
                          </label>
                          <div className="ap-btn-row">
                            <button
                              type="button"
                              className="ap-btn ap-btn--danger"
                              disabled={saving}
                              onClick={() => rejectTeam(selectedTeam)}
                            >
                              Confirm reject
                            </button>
                            <button
                              type="button"
                              className="ap-btn ap-btn--ghost"
                              disabled={saving}
                              onClick={() => {
                                setRejectMode(false);
                                setFeedback("");
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {selectedTeam.state === "APPROVED" && (
                    <div className="ap-approved-block">
                      <TeamSubmissionPanel
                        team={selectedTeam}
                        problems={problems}
                        saving={saving}
                        onDownloadPpt={downloadPresentation}
                        showChange
                        onChangePs={resetTeamProblemStatement}
                      />
                      <div className="ap-score-inline">
                        <label className="ap-field">
                          <span>Ranked score</span>
                          <div className="ap-score-row">
                            <input
                              type="number"
                              min={0}
                              max={9999}
                              value={scoreDrafts[selectedTeam.id] ?? String(selectedTeam.score ?? 0)}
                              onChange={(e) =>
                                setScoreDrafts((d) => ({ ...d, [selectedTeam.id]: e.target.value }))
                              }
                            />
                            <button
                              type="button"
                              className="ap-btn"
                              disabled={saving}
                              onClick={() => saveScore(selectedTeam.id)}
                            >
                              Save score
                            </button>
                          </div>
                        </label>
                      </div>
                    </div>
                  )}

                  {selectedTeam.state !== "APPROVED" && (
                    <TeamSubmissionPanel
                      team={selectedTeam}
                      problems={problems}
                      saving={saving}
                      onDownloadPpt={downloadPresentation}
                    />
                  )}

                  <button
                    type="button"
                    className="ap-btn ap-btn--ghost ap-btn--danger-text"
                    disabled={saving}
                    onClick={() => removeTeam(selectedTeam)}
                  >
                    Delete team
                  </button>
                </>
              )}
            </section>
          </div>
        )}

        {section === "players" && (
          <section className="ap-panel ap-panel--full">
            <div className="ap-panel-head ap-panel-head--wrap">
              <h3>Registered players</h3>
              <div className="ap-toolbar">
                <div className="ap-chips">
                  {ROLE_FILTERS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={`ap-chip${roleFilter === r ? " is-active" : ""}`}
                      onClick={() => setRoleFilter(r)}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <form
                  className="ap-search"
                  onSubmit={(e) => {
                    e.preventDefault();
                    loadCore();
                  }}
                >
                  <input
                    value={userQuery}
                    onChange={(e) => setUserQuery(e.target.value)}
                    placeholder="Search name, email, branch"
                  />
                  <button type="submit" className="ap-btn">
                    Search
                  </button>
                </form>
              </div>
            </div>

            {loading ? (
              <Empty>Loading players…</Empty>
            ) : users.length === 0 ? (
              <Empty>No players match.</Empty>
            ) : (
              <div className="ap-table-wrap">
                <table className="ap-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Gender</th>
                      <th>Branch</th>
                      <th>Sem</th>
                      <th>Team</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((user) => (
                      <tr key={user.email}>
                        <td>
                          <strong>{user.name}</strong>
                        </td>
                        <td>{user.email}</td>
                        <td>
                          <RoleBadge role={user.role} />
                        </td>
                        <td>{user.gender || "—"}</td>
                        <td>{user.branch || user.dept || "—"}</td>
                        <td>{user.sem ?? "—"}</td>
                        <td>
                          {user.teamName ? (
                            <>
                              <strong>{user.teamName}</strong>
                              <small>{user.teamCode}</small>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>
                          {user.role !== "ADMIN" && (
                            <button
                              type="button"
                              className="ap-btn ap-btn--sm ap-btn--danger"
                              disabled={saving}
                              onClick={() => removeUser(user)}
                            >
                              Delete
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {section === "announcements" && (
          <div className="ap-grid ap-grid--split">
            <section className="ap-panel">
              <div className="ap-panel-head">
                <h3>Compose</h3>
              </div>
              <form className="ap-form" onSubmit={postAnnouncement}>
                <label className="ap-field">
                  <span>Title</span>
                  <input
                    value={announcementForm.title}
                    onChange={(e) =>
                      setAnnouncementForm((f) => ({ ...f, title: e.target.value }))
                    }
                    placeholder="Sprint update"
                    required
                    minLength={3}
                  />
                </label>
                <label className="ap-field">
                  <span>Body</span>
                  <textarea
                    value={announcementForm.body}
                    onChange={(e) =>
                      setAnnouncementForm((f) => ({ ...f, body: e.target.value }))
                    }
                    placeholder="Shared with every student as an in-app notification…"
                    required
                    minLength={5}
                    rows={6}
                  />
                </label>
                <label className="ap-check">
                  <input
                    type="checkbox"
                    checked={announcementForm.sendEmail}
                    onChange={(e) =>
                      setAnnouncementForm((f) => ({ ...f, sendEmail: e.target.checked }))
                    }
                  />
                  <span>Also email all students</span>
                </label>
                <button type="submit" className="ap-btn ap-btn--cyan" disabled={saving}>
                  Post to all students
                </button>
              </form>
            </section>

            <section className="ap-panel">
              <div className="ap-panel-head">
                <h3>Recent posts</h3>
              </div>
              <div className="ap-feed">
                {announcements.length === 0 ? (
                  <Empty>No announcements yet.</Empty>
                ) : (
                  announcements.map((a) => (
                    <article key={a.id} className="ap-feed-card">
                      <div className="ap-feed-meta">
                        <strong>{a.title}</strong>
                        <span>{formatDate(a.createdAt)}</span>
                      </div>
                      <p>{a.body}</p>
                      <small>
                        {a.postedByEmail}
                        {a.sendEmail || a.emailSentAt ? " · Emailed" : " · In-app"}
                      </small>
                    </article>
                  ))
                )}
              </div>
            </section>
          </div>
        )}

        {section === "scores" && (
          <section className="ap-panel ap-panel--full">
            <div className="ap-panel-head">
              <div>
                <h3>Approved teams</h3>
                <p className="ap-muted">Scores appear on the student Ranked page.</p>
              </div>
            </div>
            {loading ? (
              <Empty>Loading…</Empty>
            ) : approvedTeams.length === 0 ? (
              <Empty>No approved teams yet.</Empty>
            ) : (
              <div className="ap-score-grid">
                {approvedTeams
                  .slice()
                  .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.name.localeCompare(b.name))
                  .map((team) => {
                    const psMeta = problemStatementMeta(team, problems);
                    return (
                    <div key={team.id} className="ap-score-card">
                      <div className="ap-score-card-main">
                        <strong>{team.name}</strong>
                        <small>
                          {team.teamCode} · {team.memberCount}/{team.maxSize} · Lead{" "}
                          {team.leader?.name || team.leader?.email}
                        </small>
                        <div className="ap-score-card-submission">
                          {psMeta ? (
                            <span>PS #{psMeta.num} · {psMeta.title}</span>
                          ) : (
                            <span className="ap-muted">No problem statement selected</span>
                          )}
                          {team.presentation ? (
                            <button
                              type="button"
                              className="ap-btn ap-btn--sm ap-btn--ghost"
                              disabled={saving}
                              onClick={() => downloadPresentation(team.id)}
                            >
                              Open PPT · {team.presentation.fileName}
                            </button>
                          ) : (
                            <span className="ap-muted">No PPT uploaded</span>
                          )}
                        </div>
                      </div>
                      <div className="ap-score-row">
                        <input
                          type="number"
                          min={0}
                          max={9999}
                          value={scoreDrafts[team.id] ?? String(team.score ?? 0)}
                          onChange={(e) =>
                            setScoreDrafts((d) => ({ ...d, [team.id]: e.target.value }))
                          }
                        />
                        <button
                          type="button"
                          className="ap-btn"
                          disabled={saving}
                          onClick={() => saveScore(team.id)}
                        >
                          Save
                        </button>
                      </div>
                    </div>
                    );
                  })}
              </div>
            )}
          </section>
        )}

        {section === "winners" && (
          <section className="ap-panel ap-panel--full">
            <div className="ap-panel-head">
              <div>
                <h3>Results podium winner</h3>
                <p className="ap-muted">
                  Declare one approved team as winner. Their roster and name appear on the student
                  Ranked Results Podium. Remove winner to restore TBD.
                </p>
              </div>
            </div>
            {loading ? (
              <Empty>Loading…</Empty>
            ) : approvedTeams.length === 0 ? (
              <Empty>No approved teams yet.</Empty>
            ) : (
              <div className="ap-score-grid">
                {approvedTeams
                  .slice()
                  .sort((a, b) => {
                    if (Boolean(a.isWinner) !== Boolean(b.isWinner)) {
                      return a.isWinner ? -1 : 1;
                    }
                    return (b.score ?? 0) - (a.score ?? 0) || a.name.localeCompare(b.name);
                  })
                  .map((team) => (
                    <div
                      key={team.id}
                      className={`ap-score-card${team.isWinner ? " ap-score-card--winner" : ""}`}
                    >
                      <div className="ap-score-card-main">
                        <strong>
                          {team.name}
                          {team.isWinner ? " · Winner" : ""}
                        </strong>
                        <small>
                          {team.teamCode} · {team.memberCount}/{team.maxSize} · Lead{" "}
                          {team.leader?.name || team.leader?.email} · Score{" "}
                          {team.scoreLabel ?? String(team.score ?? 0).padStart(2, "0")}
                        </small>
                      </div>
                      <div className="ap-score-row">
                        {team.isWinner ? (
                          <button
                            type="button"
                            className="ap-btn ap-btn--danger"
                            disabled={saving}
                            onClick={() => setTeamWinner(team, false)}
                          >
                            Remove winner
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="ap-btn ap-btn--cyan"
                            disabled={saving}
                            onClick={() => setTeamWinner(team, true)}
                          >
                            Declare as winner
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </section>
        )}

        {section === "problems" && (
          <div className="ap-grid ap-grid--split">
            <section className="ap-panel">
              <div className="ap-panel-head">
                <h3>Add problem statement</h3>
                <p className="ap-muted">
                  New briefs stay as drafts until you publish all drafts together.
                </p>
              </div>
              <form className="ap-form" onSubmit={postProblem}>
                <label className="ap-field">
                  <span>Title</span>
                  <input
                    value={problemForm.title}
                    onChange={(e) => setProblemForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="PS title"
                    required
                    minLength={3}
                  />
                </label>
                <label className="ap-field">
                  <span>Description</span>
                  <textarea
                    value={problemForm.description}
                    onChange={(e) =>
                      setProblemForm((f) => ({ ...f, description: e.target.value }))
                    }
                    placeholder="Full problem brief…"
                    required
                    minLength={10}
                    rows={8}
                  />
                </label>
                <button type="submit" className="ap-btn ap-btn--ghost" disabled={saving}>
                  Save as draft
                </button>
              </form>
            </section>

            <section className="ap-panel">
              <div className="ap-panel-head ap-panel-head--wrap">
                <div>
                  <h3>Library</h3>
                  <p className="ap-muted">
                    {draftProblemCount} draft ·{" "}
                    {problems.filter((p) => p.status === "LIVE").length} live
                  </p>
                </div>
                <button
                  type="button"
                  className="ap-btn ap-btn--cyan"
                  disabled={saving || draftProblemCount === 0}
                  onClick={publishAllDrafts}
                >
                  Publish all drafts
                </button>
              </div>
              <div className="ap-feed">
                {problems.length === 0 ? (
                  <Empty>No problem statements yet.</Empty>
                ) : (
                  problems.map((ps) => (
                    <article key={ps.id} className="ap-feed-card">
                      <div className="ap-feed-meta">
                        <div className="ap-feed-title-row">
                          <strong>{ps.title}</strong>
                          <StatusBadge state={ps.status === "DRAFT" ? "DRAFT" : "LIVE"} />
                        </div>
                        <button
                          type="button"
                          className="ap-btn ap-btn--sm ap-btn--danger"
                          disabled={saving}
                          onClick={() => removeProblem(ps)}
                        >
                          Delete
                        </button>
                      </div>
                      <p>{ps.description}</p>
                      <small>
                        {ps.postedByEmail} · {formatDate(ps.createdAt)}
                        {ps.status === "LIVE" && ps.publishedAt
                          ? ` · Live ${formatDate(ps.publishedAt)}`
                          : ""}
                      </small>
                    </article>
                  ))
                )}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
