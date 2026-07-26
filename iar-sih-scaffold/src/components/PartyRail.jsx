// src/components/PartyRail.jsx
// Shows the currently selected card as a small badge next to placeholder
// party members — a stand-in for "where else this shows up" in the real UI
// (party list, scoreboard, chat, etc).

const PARTY = [
  { id: 1, initials: "YO" },
  { id: 2, initials: "KP" },
  { id: 3, initials: "SM" },
];

export default function PartyRail({ card, extraCount = 3 }) {
  const style = card
    ? { "--tile-from": card.gradient[0], "--tile-to": card.gradient[1] }
    : {};

  return (
    <aside className="party-rail" aria-label="Party preview">
      {PARTY.map((member) => (
        <div className="party-rail__member" key={member.id}>
          <div className="party-rail__avatar">{member.initials}</div>
          <div className="party-rail__badge" style={style} />
        </div>
      ))}
      {extraCount > 0 && <div className="party-rail__more">+{extraCount}</div>}
    </aside>
  );
}
