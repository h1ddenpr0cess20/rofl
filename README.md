# ROFL: the Robot Football League

American football with robots, built on the [Madness engine](https://github.com/h1ddenpr0cess20/madness-engine).
From the makers of [Robobowl](https://github.com/h1ddenpr0cess20/robobowl) and
[Robat](https://github.com/h1ddenpr0cess20/robat).

Eight teams of robots play 8-on-8 under the lights. The big heavy-frame robots play the defensive line and
linebacker; the light, fast ones play receiver and corner. Call real plays from a real playbook, then play them out:
throw to your receivers, run behind your blockers, or take over a defender and hunt the ball.

Every player suits up in football gear over the machine: a helmet with a facemask (two bars for the skill players, a
cage for the big frames), shoulder pads with the jersey number lit in LEDs front and back, and cleats. A striped
referee robot works every play: he sets up in the offensive backfield, trails the ball, keeps out of the way, and signals
touchdowns, field goals, incompletions and safeties when the whistle blows.

```sh
npm install
npm run dev   # play
npm test      # rules, league and play-simulation tests
npm run sim   # computer-vs-computer games, with league-wide box-score averages
```

## The game

- **Eight teams**, each with its own colors, field paint, crowd and ratings (speed, power, arm, iron), and its own
  leaning toward the run or the pass.
- **Exhibition**: pick your team and your opponent, home or away.
- **Practice**: run plays over and over with no clock, no score and nothing counted toward your stats. Pick your team,
  offense or defense, where the ball starts (own 25 to the goal line), and the one play the computer runs against you,
  or leave it to the computer for a mix. Every snap is first and ten from that spot.
- **Season**: seven weeks against the league, the top four into the playoffs, and the Gear Bowl for the title.
  Sim a week if you would rather not play it.
- **Rules**: four quarters, downs and distance, first downs, the clock and its runoff, timeouts, the two-minute
  warning, kickoffs, punts with fair catches, field goals, extra points and two-point tries, safeties,
  interceptions, fumbles, turnovers on downs, and sudden-death overtime.
- **Locker**: paint the ball, pick a uniform and a touchdown dance. More unlock as you play.
- **Stats**: a box score after every game and career numbers across them.
- **Settings**: three difficulties (Rookie, Pro, All-Pro), quarter length, camera, hints, music and sound.

## The playbook

Offense, from shotgun, pistol, singleback, empty and goal-line sets:

- **Runs**: Inside Zone, Outside Zone, Power O, Counter Trey, Toss Sweep, HB Draw, QB Sneak.
- **Passes**: Four Verticals, Mesh, Smash, Flood, Slant Flat, Stick, Curl Flat, Dagger, PA Boot, HB Screen,
  WR Bubble, Hail Mary.
- **Special**: Punt, Field Goal, Kneel, Spike.

Defense: Cover 0 Blitz, Cover 1, Cover 1 Robber, 2 Man Under, Cover 2, Tampa 2, Cover 3, Cover 4, Fire Zone,
Goal Line Bear and Prevent.

Each play card shows the play drawn the way coaches draw it: routes, blocks, zones and rush lanes.

## Controls

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Move | Arrows / WASD | Left stick / d-pad | Stick (left) |
| Sprint | Shift | RT / RB | Push the stick to the edge |
| Snap, dive, jump, spin | Space / Enter | A | Button |
| Switch player, stiff-arm | E | B | Button |
| Throw to receivers 1–4 | 1 2 3 4 (or Space E R F) | A B X Y | Buttons |
| Timeout | T | Back | Pause menu |
| Pause | Esc / P | Start | ❚❚ |
| Mute | M | | ♪ |

On a kick, press once to start the meter and again to lock its power; left and right aim.
