import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api.js";

const NAV = [
  { id: "teams", label: "Teams", hint: "Review & decide" },
  { id: "players", label: "Players", hint: "Directory" },
  { id: "announcements", label: "Announcements", hint: "Broadcast" },
  { id: "scores", label: "Scores", hint: "Ranked feed" },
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
  const [teams, setTeams] = useState([]);
  const [approvedTeams, setApprovedTeams] = useState([]);
  const [users, setUsers] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [problems, setProblems] = useState([]);
  const [selectedTeamId, setSelectedTeamId] = useState(null);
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

  const selectedTeam = useMemo(
    () => teams.find((t) => t.id === selectedTeamId) ?? teams[0] ?? null,
    [selectedTeamId, teams]
  );

  const pendingCount = useMemo(
    () => teams.filter((t) => t.state === "PENDING").length,
    [teams]
  );

  const loadCore = useCallback(
    async (overrides = {}) => {
      const nextTeamFilter = overrides.teamFilter ?? teamFilter;
      const nextRoleFilter = overrides.roleFilter ?? roleFilter;
      const nextQuery = overrides.userQuery !== undefined ? overrides.userQuery : userQuery;

      setLoading(true);
      setError("");
      try {
        const [teamData, approved, userData, news, ps] = await Promise.all([
          api.getAdminTeams(nextTeamFilter),
          api.getAdminTeams("APPROVED"),
          api.getUsers({ role: nextRoleFilter, q: nextQuery }),
          api.getAnnouncements(),
          api.getProblemStatements()
        ]);
        setTeams(teamData);
        setApprovedTeams(approved);
        setUsers(userData);
        setAnnouncements(news);
        setProblems(ps);
        setSelectedTeamId((current) => {
          if (teamData.some((t) => t.id === current)) return current;
          return teamData[0]?.id ?? null;
        });
        setScoreDrafts((prev) => {
          const next = { ...prev };
          approved.forEach((t) => {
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
    [teamFilter, roleFilter, userQuery]
  );

  useEffect(() => {
    loadCore();
    // Reload when team/role filters change — search is explicit via form submit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamFilter, roleFilter]);

  useEffect(() => {
    setRejectMode(false);
    setFeedback("");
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
      setNotice(`${updated.name} approved.`);
      setTeamFilter("APPROVED");
      await loadCore({ teamFilter: "APPROVED" });
      setSelectedTeamId(updated.id);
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
      setNotice(`${updated.name} rejected. Leader notified.`);
      setFeedback("");
      setRejectMode(false);
      setTeamFilter("REJECTED");
      await loadCore({ teamFilter: "REJECTED" });
      setSelectedTeamId(updated.id);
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
      setNotice(`Score set for ${updated.name}: ${updated.scoreLabel}.`);
      await loadCore();
    });
  }

  async function removeTeam(team) {
    if (!team) return;
    if (!window.confirm(`Delete team "${team.name}"? All members become lone wolves.`)) return;
    await flash(async () => {
      await api.deleteTeam(team.id);
      setNotice(`Team ${team.name} deleted.`);
      await loadCore();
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
      setNotice(`Problem statement "${created.title}" saved for Challenges.`);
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
                      className={`ap-team-row${selectedTeam?.id === team.id ? " is-selected" : ""}`}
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
              {!selectedTeam ? (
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
                    {(selectedTeam.members || []).map((m) => (
                      <div key={m.id || m.email} className="ap-roster-item">
                        <strong>{m.name}</strong>
                        <span>
                          {m.email}
                          {m.role === "LEADER" || m.email === selectedTeam.leader?.email
                            ? " · Lead"
                            : ""}
                        </span>
                      </div>
                    ))}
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
                  .map((team) => (
                    <div key={team.id} className="ap-score-card">
                      <div>
                        <strong>{team.name}</strong>
                        <small>
                          {team.teamCode} · {team.memberCount}/{team.maxSize} · Lead{" "}
                          {team.leader?.name || team.leader?.email}
                        </small>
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
                <p className="ap-muted">Stored for the Challenges screen.</p>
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
                <button type="submit" className="ap-btn ap-btn--cyan" disabled={saving}>
                  Save problem statement
                </button>
              </form>
            </section>

            <section className="ap-panel">
              <div className="ap-panel-head">
                <h3>Library</h3>
              </div>
              <div className="ap-feed">
                {problems.length === 0 ? (
                  <Empty>No problem statements yet.</Empty>
                ) : (
                  problems.map((ps) => (
                    <article key={ps.id} className="ap-feed-card">
                      <div className="ap-feed-meta">
                        <strong>{ps.title}</strong>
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
