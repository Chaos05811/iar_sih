const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
export const TEAM_CODE_PREFIX = "SIH26-";

export function generateTeamCode() {
  let suffix = "";
  for (let index = 0; index < 4; index += 1) {
    suffix += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return `${TEAM_CODE_PREFIX}${suffix}`;
}
