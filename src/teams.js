/**
 * The league: eight teams. Each has its city and name, its colors (the robots' finish: the shell, the trim and the
 * glow; the end zone and the scoreboard paint), and its ratings out of 100, which the players' own come from:
 *
 *   speed  how fast its robots run
 *   power  how hard its linemen push, and how hard its backs are to bring down
 *   arm    its quarterback's arm and touch, and its receivers' hands
 *   iron   its defense: tackling, coverage, the rush
 *
 * `run` is how often its coach calls a run on an ordinary down.
 *
 * The offense plays in the standard build, the defense in the heavy one.
 */
export const TEAMS = Object.freeze([
  { id: 'det', run: 0.6, city: 'Detroit', name: 'Torque', abbr: 'DET',
    finish: { shell: 'resin', color: '#b3202a', trim: '#1a1a1d', frame: 'steel', accent: '#ffffff' },
    colors: ['#b3202a', '#1a1a1d', '#f2f2f2'], ratings: { speed: 74, power: 90, arm: 72, iron: 84 },
    style: 'Ground and pound: runs behind the strongest line in the league.' },
  { id: 'pit', run: 0.52, city: 'Pittsburgh', name: 'Rivets', abbr: 'PIT',
    finish: { shell: 'metal', metal: 'steel', trim: '#1a1a1d', frame: 'iron', accent: '#ffc21c' },
    colors: ['#8a9099', '#ffc21c', '#1a1a1d'], ratings: { speed: 72, power: 84, arm: 74, iron: 92 },
    style: 'Steel curtain: the hardest-hitting defense there is.' },
  { id: 'sjo', run: 0.3, city: 'San Jose', name: 'Overclock', abbr: 'SJO',
    finish: { shell: 'resin', color: '#14898a', trim: '#e9e9ec', frame: 'titanium', accent: '#39d0ff' },
    colors: ['#14898a', '#e9e9ec', '#39d0ff'], ratings: { speed: 94, power: 68, arm: 86, iron: 70 },
    style: 'Air raid: four wide and fast, and they throw it.' },
  { id: 'hou', run: 0.5, city: 'Houston', name: 'Thrusters', abbr: 'HOU',
    finish: { shell: 'resin', color: '#e0621a', trim: '#16223f', frame: 'chrome', accent: '#ffd23a' },
    colors: ['#e0621a', '#16223f', '#ffd23a'], ratings: { speed: 86, power: 78, arm: 80, iron: 76 },
    style: 'Balanced and quick: a back who breaks it outside.' },
  { id: 'sea', run: 0.48, city: 'Seattle', name: 'Servos', abbr: 'SEA',
    finish: { shell: 'resin', color: '#1f7a3c', trim: '#7d8087', frame: 'titanium', accent: '#9cff3a' },
    colors: ['#1f7a3c', '#7d8087', '#9cff3a'], ratings: { speed: 80, power: 76, arm: 76, iron: 86 },
    style: 'Loud house, ball-hawking secondary.' },
  { id: 'lv', run: 0.34, city: 'Las Vegas', name: 'Chrome', abbr: 'LV',
    finish: { shell: 'metal', metal: 'chrome', trim: '#1a1a1d', frame: 'gold', accent: '#ff3fa4' },
    colors: ['#c9ced6', '#ff3fa4', '#1a1a1d'], ratings: { speed: 84, power: 70, arm: 92, iron: 72 },
    style: 'All flash: the best arm in the league and the deep ball.' },
  { id: 'bos', run: 0.42, city: 'Boston', name: 'Mainframes', abbr: 'BOS',
    finish: { shell: 'resin', color: '#1f3f9e', trim: '#e9e9ec', frame: 'silver', accent: '#ff4040' },
    colors: ['#1f3f9e', '#e9e9ec', '#ff4040'], ratings: { speed: 78, power: 80, arm: 84, iron: 80 },
    style: 'Precise: short passes, no mistakes.' },
  { id: 'por', run: 0.6, city: 'Portland', name: 'Lumberbots', abbr: 'POR',
    finish: { shell: 'wood', wood: 'walnut', trim: '#1f7a3c', frame: 'brass', accent: '#ffb02e' },
    colors: ['#6b4423', '#1f7a3c', '#ffb02e'], ratings: { speed: 70, power: 88, arm: 68, iron: 82 },
    style: 'Old growth: big, slow, and very hard to move.' },
]);

export const teamById = (id) => TEAMS.find((t) => t.id === id) ?? TEAMS[0];
export const teamName = (t) => `${t.city} ${t.name}`;
/** A team's overall, the four ratings averaged. */
export const overall = (t) => Math.round((t.ratings.speed + t.ratings.power + t.ratings.arm + t.ratings.iron) / 4);
