// src/components/Homepage.jsx
import { useState } from "react";
import "./Homepage.css";
import TopNav from "./TopNav";
import CardGrid from "./CardGrid";
import CardPreview from "./CardPreview";
import ActionBar from "./ActionBar";
import { IconPlus } from "../HomeIcons";
import cardOptions from "../data/cardOptions";

// Drop your background image at src/assets/background.png and uncomment:
import bg from "../assets/background.png";

export default function Homepage() {
  const [activeTab, setActiveTab] = useState("register");
  const [selectedId, setSelectedId] = useState(
    cardOptions.find((o) => o.unlocked)?.id ?? cardOptions[0].id
  );
  const [equipped, setEquipped] = useState(true);
  const [favorite, setFavorite] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const selectedCard = cardOptions.find((o) => o.id === selectedId);

  return (
    <div
      className="homepage"
      style={bg ? { backgroundImage: `url(${bg})` } : undefined}
    >

      <div className="homepage__content">
        <TopNav
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onBack={() => window.history.back()}
        />

        <main className="homepage__main">
          <CardGrid
            options={cardOptions}
            selectedId={selectedId}
            onSelect={(id) => {
              setSelectedId(id);
              setEquipped(false);
              setSubmitted(false);
            }}
          />

          <CardPreview
            card={selectedCard}
            equipped={equipped}
            playerName="PLAYERNAME"
          />

          <ActionBar
            favorite={favorite}
            onToggleFavorite={() => setFavorite((v) => !v)}
            equipped={equipped}
            onToggleEquip={() => setEquipped((v) => !v)}
            submitted={submitted}
            onSubmit={() => setSubmitted(true)}
          />
        </main>

      </div>
    </div>
  );
}
