// src/components/CardGrid.jsx
import { IconLock, IconCheck } from "../HomeIcons";

export default function CardGrid({ options, selectedId, onSelect }) {
  return (
    <aside className="card-grid-panel">
      <div className="card-grid-panel__scroll">
        <div className="card-grid">
          {options.map((option) => {
            const isSelected = option.id === selectedId;
            const isLocked = !option.unlocked;
            return (
              <button
                key={option.id}
                type="button"
                className={`card-tile ${isSelected ? "is-selected" : ""} ${isLocked ? "is-locked" : ""}`}
                style={{
                  "--tile-from": option.gradient[0],
                  "--tile-to": option.gradient[1],
                }}
                onClick={() => !isLocked && onSelect(option.id)}
                title={option.name}
              >
                <span className="card-tile__art" />
                {isSelected && (
                  <span className="card-tile__check">
                    <IconCheck className="icon" />
                  </span>
                )}
                {isLocked && (
                  <span className="card-tile__lock">
                    <IconLock className="icon" />
                    {option.requirement && <span className="card-tile__req">{option.requirement}</span>}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
