[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/suchonamehzabin8-maker/best-soccer-game-20261207-1600/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/suchonamehzabin8-maker/best-soccer-game-20261207-1600/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

# Lantern League

Floodlit 7-a-side football under the lanterns. You coach and control the **Riverine Rovers**
(teal and white) against **Ember City** (crimson and black) on a striped night pitch, in front
of a crowd that bounces, waves flags, and erupts when the ball hits the net.

A complete match: kickoff, build-up play, pressing, tackles and slide tackles, corners,
throw-ins, goal kicks, keeper saves and parries, shots off the woodwork, a live commentary
ticker, and a full-time screen with scorers and match statistics.

## How to play

| Action | Keys |
| --- | --- |
| Move | WASD / Arrow keys |
| Sprint (drains stamina) | Shift |
| Ground pass | J, or click toward a teammate |
| Through ball | K |
| Lob / cross | L, or right-click |
| Shoot (hold to charge, release to fire) | Space, or hold the mouse button |
| Aim passes and shots | Mouse |
| Switch player | Q / Tab |
| Tackle · Slide tackle | J · K while defending |
| Call a teammate to press | E |
| Pause · Help · Mute | P / Esc · H · M |

Shape a move before you shoot: ground passes travel with lead to the receiver, through balls
release the striker in behind, and a charged shot rises — but a tired player sprints slowly,
and Ember City's keeper reads placement, not just power.

## Features

- 7v7 with formations, shirt numbers, and distinct keeper kits; the whole pitch is always in view
- Ball physics with height: lobbed passes, rising shots, bounces, rebounds off posts and keepers
- Opponent AI that builds up, presses, counters and shoots; three difficulties (Amateur, Pro, Legend)
- Teammates who hold shape, offer passing angles, run in behind, and press on your call
- Match flow with kickoffs, goal celebrations, corners, throw-ins, goal kicks and full-time stats
- Synthesized WebAudio sound: crowd bed, whistles, kicks, the post's ping, goal horns (M to mute)
- 2, 3 or 5 minute matches, shown as a 90-minute clock with live possession

## Run it

Serve the game folder and open it in a desktop browser:

```
node serve.ts
# then open http://localhost:8080
```

Any static file server pointed at `game/` works too; the game needs no network and no build
step. `node main.ts` (with `MAKEFUN_OUTPUT_DIR` set) produces the make.fun hand-in dossier.

## License

MIT — see [LICENSE](LICENSE).
