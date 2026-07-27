export const AGENTS = [
  {
    id: 1,
    name: 'Chamber',
    role: 'Sentinel',
    color: '#F0C24B',
    colorRgb: '240,194,75',
    description:
      'Well-dressed and well-armed, French weapons designer Chamber expels aggressors with deadly precision. He leverages his custom arsenal to hold the line and pick off enemies from afar, with a contingency built for every plan.',
    card: '/playercard/1.png',
    bg: '/playercardbackgrounds/1.chamber_wallpaper.jpg',
  },
  {
    id: 2,
    name: 'Clove',
    role: 'Controller',
    color: '#E97FD1',
    colorRgb: '233,127,209',
    description:
      'Scottish troublemaker Clove makes mischief for enemies in both the heat of combat and the cold of death. The young immortal keeps foes guessing, even from beyond the grave, their return to the living only ever a moment away.',
    card: '/playercard/2.png',
    bg: '/playercardbackgrounds/2.clove_wallpaper.jpeg',
  },
  {
    id: 3,
    name: 'Gekko',
    role: 'Initiator',
    color: '#C4F542',
    colorRgb: '196,245,66',
    description:
      'Gekko the Angeleno leads a tight-knit crew of calamitous creatures. His buddies bound forward, scattering enemies out of the way, with Gekko chasing them down to regroup and go again.',
    card: '/playercard/3.png',
    bg: '/playercardbackgrounds/3.gekko_wallpaper.jpg',
  },
  {
    id: 4,
    name: 'Iso',
    role: 'Duelist',
    color: '#C58CF2',
    colorRgb: '197,140,242',
    description:
      'Chinese fixer for hire Iso falls into a flow state to dismantle the opposition. Reconfiguring ambient energy into bulletproof protection, he advances with focus towards his next duel to the death.',
    card: '/playercard/4.png',
    bg: '/playercardbackgrounds/4.iso_wallpaper.jpg',
  },
  {
    id: 5,
    name: 'Omen',
    role: 'Controller',
    color: '#5FD8E8',
    colorRgb: '95,216,232',
    description:
      'A phantom of a memory, Omen hunts in the shadows. He renders enemies blind, teleports across the field, then lets paranoia take hold as his foe scrambles to uncover where he might strike next.',
    card: '/playercard/5.png',
    bg: '/playercardbackgrounds/5.omen_Wallpaper.png',
  },
  {
    id: 6,
    name: 'Phoenix',
    role: 'Duelist',
    color: '#F2A65A',
    colorRgb: '242,166,90',
    description:
      "Hailing from the U.K., Phoenix's star power shines through in his fighting style, igniting the battlefield with flash and flare. Whether he's got backup or not, he's rushing in to fight on his own terms.",
    card: '/playercard/6.png',
    bg: '/playercardbackgrounds/6.phoenix_wallpaper.jpg',
  },
  {
    id: 7,
    name: 'Raze',
    role: 'Duelist',
    color: '#F5C36E',
    colorRgb: '245,195,110',
    description:
      'Raze explodes out of Brazil with her big personality and bigger guns. With her blunt-force-trauma playstyle, she excels at flushing entrenched enemies and clearing tight spaces with a generous dose of boom.',
    card: '/playercard/7.png',
    bg: '/playercardbackgrounds/7.raze_wallpaper.jpg',
  },
  {
    id: 8,
    name: 'Reyna',
    role: 'Duelist',
    color: '#E066E0',
    colorRgb: '224,102,224',
    description:
      'Forged in the heart of Mexico, Reyna dominates single combat, popping off with each kill she scores. Her capability is only limited by her raw skill, making her highly dependent on performance.',
    card: '/playercard/8.png',
    bg: '/playercardbackgrounds/8.reyna_wallpaper.png',
  },
  {
    id: 9,
    name: 'Sage',
    role: 'Sentinel',
    color: '#6FE8D6',
    colorRgb: '111,232,214',
    description:
      'The bastion of China, Sage creates safety for herself and her team wherever she goes. Able to revive fallen friends and stave off aggressive pushes, she provides a calm center to a hellish fight.',
    card: '/playercard/9.png',
    bg: '/playercardbackgrounds/9.sage_Wallpaper.png',
  },
];

export const ROLE_ICONS = {
  Sentinel:
    '<path d="M12 2L3 7v5c0 5.25 3.75 10.15 9 11.25C17.25 22.15 21 17.25 21 12V7L12 2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  Controller:
    '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="8" r="2.5" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  Initiator:
    '<path d="M12 2l3 7h7l-5.5 4.5L18.5 21 12 16.5 5.5 21l2-7.5L2 9h7l3-7z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  Duelist:
    '<path d="M14.5 2L6 14h4l-1 8 9-12h-4.5L14.5 2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
};
