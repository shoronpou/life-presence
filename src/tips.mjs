// Loading-screen style tips shown when you hover the small image. One is picked at random
// and swapped every 15 seconds (Discord does not tell a program about hovers).
export const TIPS = [
  'TIP: Sleep fully restores HP.',
  'TIP: There is no save point. Every move is final.',
  'TIP: Your diary is the only save file.',
  'TIP: Friends are party members. Keep them close.',
  'TIP: Skipping breakfast drains stamina faster.',
  'TIP: Side quests often matter more than the main story.',
  'TIP: No two players get the same map.',
  'TIP: You cannot pause, but you can rest.',
  'TIP: Failure grants more EXP than success.',
  'TIP: The tutorial ended long ago. Everyone is improvising.',
  'TIP: Walking restores MP.',
  'TIP: The ending is the same. The route is yours.',
];

// A random tip that differs from the previous one.
export const pickTip = (prev, list = TIPS) => {
  let t;
  do { t = list[Math.floor(Math.random() * list.length)]; } while (t === prev && list.length > 1);
  return t;
};
