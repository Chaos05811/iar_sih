// src/data/cardOptions.js
// 15 placeholder sticker/card options. Swap `art` for a real image path
// (e.g. `art: '/src/assets/stickers/01.png'`) once real art is ready —
// everything below only uses CSS gradients as a stand-in.

const cardOptions = [
  { id: 1, name: "PLACEHOLDER ONE", collection: "Collection A", unlocked: true, gradient: ["#ff4655", "#7a1620"] },
  { id: 2, name: "PLACEHOLDER TWO", collection: "Collection A", unlocked: true, gradient: ["#4a5b6b", "#101820"] },
  { id: 3, name: "PLACEHOLDER THREE", collection: "Collection B", unlocked: true, gradient: ["#9b59f6", "#2c1650"] },
  { id: 4, name: "PLACEHOLDER FOUR", collection: "Collection B", unlocked: true, gradient: ["#3fd0c9", "#123634"] },
  { id: 5, name: "PLACEHOLDER FIVE", collection: "Collection C", unlocked: true, gradient: ["#e8b34e", "#4a3410"] },
  { id: 6, name: "PLACEHOLDER SIX", collection: "Collection C", unlocked: false, requirement: 12, gradient: ["#5865ff", "#161a4a"] },
  { id: 7, name: "PLACEHOLDER SEVEN", collection: "Collection D", unlocked: false, requirement: 14, gradient: ["#ff8a3d", "#4a2308"] },
  { id: 8, name: "PLACEHOLDER EIGHT", collection: "Collection D", unlocked: false, requirement: 18, gradient: ["#42c46a", "#0d3016"] },
  { id: 9, name: "PLACEHOLDER NINE", collection: "Collection E", unlocked: false, requirement: 20, gradient: ["#ff5c8a", "#4a1024"] },
  { id: 10, name: "PLACEHOLDER TEN", collection: "Collection E", unlocked: false, requirement: 22, gradient: ["#6ec6ff", "#0e2c42"] },
  { id: 11, name: "PLACEHOLDER ELEVEN", collection: "Collection F", unlocked: false, requirement: 25, gradient: ["#c9a76b", "#3a2c14"] },
  { id: 12, name: "PLACEHOLDER TWELVE", collection: "Collection F", unlocked: false, requirement: 28, gradient: ["#ff4655", "#1a1e26"] },
  { id: 13, name: "PLACEHOLDER THIRTEEN", collection: "Collection G", unlocked: false, requirement: 30, gradient: ["#8f9aa6", "#181d22"] },
  { id: 14, name: "PLACEHOLDER FOURTEEN", collection: "Collection G", unlocked: false, requirement: 34, gradient: ["#ff9d3d", "#3a1e05"] },
  { id: 15, name: "PLACEHOLDER FIFTEEN", collection: "Collection H", unlocked: false, requirement: 40, gradient: ["#42e0c4", "#0a2e28"] },
];

export default cardOptions;
