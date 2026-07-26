// src/components/ActionBar.jsx
import { IconStar } from "../HomeIcons";

export default function ActionBar({
  favorite,
  onToggleFavorite,
  equipped,
  onToggleEquip,
  submitted,
  onSubmit,
}) {
  return (
    <div className="action-bar">
      <button
        type="button"
        className={`icon-btn ${favorite ? "is-active" : ""}`}
        onClick={onToggleFavorite}
        aria-label="Favorite"
      >
        <IconStar filled={favorite} className="icon" />
      </button>

      <button
        type="button"
        className={`equip-btn ${equipped ? "is-equipped" : ""}`}
        onClick={onToggleEquip}
      >
        {equipped ? "EQUIPPED" : "EQUIP"}
      </button>

      <button
        type="button"
        className={`submit-btn ${submitted ? "is-submitted" : ""}`}
        onClick={onSubmit}
      >
        {submitted ? "SUBMITTED" : "SUBMIT"}
      </button>
    </div>
  );
}
