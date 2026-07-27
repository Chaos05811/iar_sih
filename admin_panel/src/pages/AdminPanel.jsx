import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api.js";

const STATUS_OPTIONS = ["ALL", "PENDING", "APPROVED", "REJECTED", "DRAFT"];

function StatusBadge({ state }) {
  return <span className={`status-badge status-badge--${state.toLowerCase()}`}>{state}</span>;
}

function EmptyState({ children }) {
  return <div className="empty-state">{children}</div>;
}

export default function AdminPanel() {
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [teams, setTeams] = useState([]);
  const [selectedTeamId, setSelectedTeamId] = useState(null);
  const [individuals, setIndividuals] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [feedback, setFeedback] = useState("");
  const [announcementForm, setAnnouncementForm] = useState({ title: "", body: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedTeam = useMemo(
    () => teams.find((team) => team.id === selectedTeamId) ?? teams[0],
    [selectedTeamId, teams]
  );

  async function loadDashboard(nextStatus = statusFilter) {
    setLoading(true);
    setError("");
    try {
      const [teamData, individualData, announcementData] = await Promise.all([
        api.getAdminTeams(nextStatus),
        api.getIndividuals(),
        api.getAnnouncements()
      ]);
      setTeams(teamData);
      setIndividuals(individualData);
      setAnnouncements(announcementData);
      setSelectedTeamId((current) => {
        if (teamData.some((team) => team.id === current)) return current;
        return teamData[0]?.id ?? null;
      });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function handleStatusChange(nextStatus) {
    setStatusFilter(nextStatus);
    await loadDashboard(nextStatus);
  }

  async function reviewTeam(status) {
    if (!selectedTeam) return;

    setSaving(true);
    setError("");
    setNotice("");
    try {
      const updated = await api.updateTeamStatus(selectedTeam.id, {
        status,
        feedback: status === "REJECTED" ? feedback || null : null
      });
      setFeedback("");
      setNotice(`Team ${updated.name} marked ${updated.state}.`);
      setStatusFilter(updated.state);
      await loadDashboard(updated.state);
      setSelectedTeamId(updated.id);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function postAnnouncement(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const created = await api.postAnnouncement(announcementForm);
      setAnnouncements((current) => [created, ...current]);
      setAnnouncementForm({ title: "", body: "" });
      setNotice("Announcement posted.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function deleteSelectedTeam() {
    if (!selectedTeam) return;
    const confirmed = window.confirm(`Delete team "${selectedTeam.name}"? This clears all members from the team.`);
    if (!confirmed) return;

    setSaving(true);
    setError("");
    setNotice("");
    try {
      await api.deleteTeam(selectedTeam.id);
      setNotice(`Team ${selectedTeam.name} deleted.`);
      await loadDashboard(statusFilter);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="admin-shell">
      <header className="admin-header">
        <div>
          <p className="eyebrow">IAR SIH CONTROL</p>
          <h1>Admin Panel</h1>
        </div>
        <div className="header-metrics" aria-label="Dashboard summary">
          <div>
            <strong>{teams.length}</strong>
            <span>Teams</span>
          </div>
          <div>
            <strong>{individuals.length}</strong>
            <span>Individuals</span>
          </div>
          <div>
            <strong>{announcements.length}</strong>
            <span>News</span>
          </div>
        </div>
      </header>

      {error && <div className="alert alert--error">{error}</div>}
      {notice && <div className="alert alert--success">{notice}</div>}

      <section className="dashboard-grid">
        <section className="panel panel--wide">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Team Review</p>
              <h2>Submitted Teams</h2>
            </div>
            <div className="segmented-control">
              {STATUS_OPTIONS.map((status) => (
                <button
                  key={status}
                  type="button"
                  className={statusFilter === status ? "is-active" : ""}
                  onClick={() => handleStatusChange(status)}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <EmptyState>Loading teams...</EmptyState>
          ) : teams.length === 0 ? (
            <EmptyState>No teams match this filter.</EmptyState>
          ) : (
            <div className="team-table">
              <div className="team-table__head">
                <span>Team</span>
                <span>Leader</span>
                <span>Members</span>
                <span>Status</span>
              </div>
              {teams.map((team) => (
                <button
                  key={team.id}
                  type="button"
                  className={`team-row ${selectedTeam?.id === team.id ? "is-selected" : ""}`}
                  onClick={() => setSelectedTeamId(team.id)}
                >
                  <span>
                    <strong>{team.name}</strong>
                    <small>{team.teamCode}</small>
                  </span>
                  <span>{team.leader.name}</span>
                  <span>
                    {team.memberCount}/{team.maxSize}
                  </span>
                  <span>
                    <StatusBadge state={team.state} />
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <aside className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Decision</p>
              <h2>Team Details</h2>
            </div>
          </div>

          {!selectedTeam ? (
            <EmptyState>Select a team to review.</EmptyState>
          ) : (
            <div className="detail-stack">
              <div className="team-title-row">
                <div>
                  <h3>{selectedTeam.name}</h3>
                  <p>{selectedTeam.leader.email}</p>
                </div>
                <StatusBadge state={selectedTeam.state} />
              </div>

              <div className="member-list">
                {selectedTeam.members.map((member) => (
                  <div key={member.id} className="member-pill">
                    <strong>{member.name}</strong>
                    <span>
                      Sem {member.sem} · {member.dept}
                    </span>
                  </div>
                ))}
              </div>

              {selectedTeam.feedback && (
                <div className="feedback-note">
                  <span>Feedback</span>
                  <p>{selectedTeam.feedback}</p>
                </div>
              )}

              <label className="field">
                <span>{selectedTeam.state === "REJECTED" ? "Stored rejection feedback" : "Rejection feedback optional"}</span>
                <textarea
                  value={feedback}
                  onChange={(event) => setFeedback(event.target.value)}
                  placeholder={selectedTeam.feedback || "Share a reason or next step for the leader."}
                  disabled={selectedTeam.state !== "PENDING"}
                />
              </label>

              <div className="decision-actions">
                <button
                  type="button"
                  className="btn btn--accept"
                  disabled={saving || selectedTeam.state !== "PENDING"}
                  onClick={() => reviewTeam("APPROVED")}
                >
                  Approve
                </button>
                <button
                  type="button"
                  className="btn btn--reject"
                  disabled={saving || selectedTeam.state !== "PENDING"}
                  onClick={() => reviewTeam("REJECTED")}
                >
                  Reject
                </button>
              </div>
              <button type="button" className="btn btn--delete" disabled={saving} onClick={deleteSelectedTeam}>
                Delete Team
              </button>
            </div>
          )}
        </aside>

        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">OpenWorld</p>
              <h2>Registered Individuals</h2>
            </div>
          </div>
          {individuals.length === 0 ? (
            <EmptyState>No individual registrations found.</EmptyState>
          ) : (
            <div className="individual-list">
              {individuals.map((person) => (
                <div key={person.id} className="person-row">
                  <strong>{person.name}</strong>
                  <span>
                    Sem {person.sem} · {person.dept} · {person.gender}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="panel panel--wide">
          <div className="panel-header">
            <div>
              <p className="eyebrow">News Feed</p>
              <h2>Announcements</h2>
            </div>
          </div>

          <form className="announcement-form" onSubmit={postAnnouncement}>
            <label className="field">
              <span>Title</span>
              <input
                value={announcementForm.title}
                onChange={(event) =>
                  setAnnouncementForm((current) => ({ ...current, title: event.target.value }))
                }
                placeholder="Registration update"
              />
            </label>
            <label className="field">
              <span>Body</span>
              <textarea
                value={announcementForm.body}
                onChange={(event) =>
                  setAnnouncementForm((current) => ({ ...current, body: event.target.value }))
                }
                placeholder="Visible to all users..."
              />
            </label>
            <button type="submit" className="btn" disabled={saving}>
              Post Announcement
            </button>
          </form>

          <div className="announcement-list">
            {announcements.map((announcement) => (
              <article key={announcement.id} className="announcement-card">
                <strong>{announcement.title}</strong>
                <p>{announcement.body}</p>
              </article>
            ))}
          </div>
        </section>
      </section>
    </main>
  );
}
