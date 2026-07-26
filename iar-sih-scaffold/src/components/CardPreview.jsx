// src/components/CardPreview.jsx
export default function CardPreview({ card, equipped, playerName }) {
  if (!card) return null;

  const style = {
    "--tile-from": card.gradient[0],
    "--tile-to": card.gradient[1],
  };

  return (
    <section className="card-preview" style={style}>
      <h1 className="card-preview__title">{card.name}</h1>

      <div className="card-preview__stage">
        <div className="preview-card">
          <div className="preview-card__level-row">
            <span className="preview-card__level-line" />
            <span className="preview-card__level">{"{ " + card.id.toString().padStart(2, "0") + " }"}</span>
            <span className="preview-card__level-line" />
          </div>

          <div className="preview-card__art" />

          <div className="preview-card__footer">
            <span className="preview-card__status">{equipped ? "READY" : "PREVIEW"}</span>
            <div className="preview-card__nameplate">{playerName}</div>
            <span className="preview-card__collection">{card.collection}</span>
          </div>

          <span className="preview-card__streak preview-card__streak--left" />
          <span className="preview-card__streak preview-card__streak--right" />
        </div>

        <div className="context-previews">
          <div className="context-preview context-preview--wide">
            <div className="context-preview__art" />
          </div>
          <div className="context-preview context-preview--square">
            <div className="context-preview__art" />
          </div>
        </div>
      </div>
    </section>
  );
}
