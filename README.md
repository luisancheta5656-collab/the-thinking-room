# The Thinking Room

A four-game board-game arcade for Windows: chess, tic-tac-toe, checkers, and Gomoku. Its 8-bit arcade interface includes animated 2D and 3D boards, a pixel-art startup screen, team profiles, and window controls. Your opponent is a multi-agent team built on [OpenSpiel](https://github.com/google-deepmind/open_spiel), Google DeepMind's game-AI framework. In chess and checkers, you can also pick two agents and watch them play each other. A local Ollama model can optionally add chat and post-game coaching. Everything runs on your own computer.

## Install and play (Windows)

1. Download `The Thinking Room Setup 0.1.0.exe` from this repository's **Releases** page.
2. Run it. It installs for your user account only (no administrator rights needed) and adds Start-menu and desktop shortcuts.

The installer includes everything the games need: Python and OpenSpiel are bundled inside the app.

- **Requirements:** 64-bit Windows 10 or 11, about 750 MB of disk space, and a screen of at least 1024 × 700.
- **SmartScreen warning:** the installer isn't code-signed, so Windows may show "Windows protected your PC" on first run. Choose **More info**, then **Run anyway**.
- **Chat and coaching** are optional and need Ollama; see [below](#optional-chat-and-coaching-with-ollama). The games work fully without it.

## The agent team

Each AI move is made by three OpenSpiel agents:

- **Strategist**: Monte Carlo tree search (OpenSpiel's `MCTSBot`). It uses random rollouts for tic-tac-toe and a position heuristic for chess, checkers, and Gomoku.
- **Challenger**: an independent iterative-deepening alpha-beta search over the same OpenSpiel states.
- **Referee**: takes any immediately winning move, rejects proposals that allow an immediate loss (and blocks the threat instead), and otherwise picks the proposal the two searches rate higher. It explains its decision in the chat panel.

Chess, tic-tac-toe, and Gomoku use OpenSpiel's built-in games. Checkers is registered as a Python OpenSpiel game, because the built-in version can't be loaded from a custom position and ends a turn on crowning, which this app's rules don't.

The session win-rate display uses decisive games (wins and losses, excluding draws) and targets 50%. When either side leads by at least two wins, OpenSpiel Team plays one difficulty level away from the one you chose: up if you're ahead, down if it is. This tuning nudges the session toward 50/50 but doesn't guarantee it. The game rules engine still validates and applies every move. If the OpenSpiel engine is unavailable, the built-in local game AI plays instead.

## Choose your opponent

In **You vs AI**, choose who you play from the dropdown above the board, and set the **Difficulty** slider beside it: Beginner, Easy, Medium, Hard, or Expert. The list shows the agents that play the current game, and your choices are remembered for each game. Both are fixed once you make your first move, until you start a new game. Once a game has started you can **Resign** from the bar under the board; it asks you to click again to confirm, and counts as a loss.

| Agent | Plays | What it is | License |
| --- | --- | --- | --- |
| **OpenSpiel Team** | All four games | Strategist, Challenger, and Referee together | Apache-2.0 |
| **Strategist** | All four games | OpenSpiel's Monte Carlo tree search alone | Apache-2.0 |
| **Challenger** | All four games | Alpha-beta search over OpenSpiel states alone | Apache-2.0 |
| [**Stockfish**](https://github.com/official-stockfish/Stockfish) | Chess | World-class chess engine | GPL-3.0 |
| [**Sunfish**](https://github.com/thomasahle/sunfish) | Chess | Small chess engine written in Python | GPL-3.0 |
| [**Raven**](https://github.com/bcorfman/raven-checkers) | Checkers | Raven Checkers' alpha-beta agent | MIT-0 |

The slider changes each agent's strength in its own way:

- **OpenSpiel Team, Strategist, Challenger:** more MCTS simulations and a deeper alpha-beta search at each level. Beginner and Easy also make deliberate mistakes by sometimes playing a weaker move.
- **Stockfish:** its built-in Skill Level 0 at Beginner, then limits of about 1320, 1700, and 2300 Elo, then full strength at Expert.
- **Sunfish:** search depth 1, 2, or 3, then one second or three seconds per move at Hard and Expert.
- **Raven:** search depth 1, 2, 4, 6, and up to 10, with more thinking time at Hard and Expert.

Tic-tac-toe is simple enough that strong levels play it perfectly, so the top levels feel alike there.

Only OpenSpiel Team adapts to your session record, as described above. The other agents stay at the level you set, though your wins and losses against them still count in the same record. If a chosen agent can't move, the built-in AI plays that turn and the app says so in the chat.

## AI vs AI

In chess and checkers, switch the game header to **AI vs AI**, choose an agent and difficulty for each side, and press **Start match**. Only agents play in this mode: you watch, and the board ignores clicks. You can pause, step through one move at a time, and change the speed. Each agent explains its moves in the chat panel, and these matches don't count toward your record or the difficulty tuning. Any agent that plays the game can take either side, and an agent can play itself.

Each agent's thinking time depends on its difficulty. A match is drawn if the same position comes up three times or after 200 moves. Chess also has its usual draws, and checkers is drawn after 40 moves without a capture.

Stockfish and Sunfish run as separate programs that the app talks to over the UCI protocol. Raven follows English draughts rules, where crowning ends a turn, while this app lets a new king keep jumping. So Raven only ever chooses among the moves that are legal in this app.

## Boards and animation

All four games—chess, tic-tac-toe, checkers, and Gomoku—can use either a 2D board or an interactive 3D board rendered with Three.js. Choose **2D / 3D** in the game header; the selection is remembered between sessions. The 3D camera fits the whole board in view. For keyboard play with Tab and Enter, use the 2D board. If the computer cannot run 3D graphics, the app switches to 2D automatically. On laptops with two graphics cards, the app asks Windows for the dedicated one.

Moves animate in every game: chess pieces slide, captured pieces shrink away, checkers pieces slide or jump and newly crowned kings glow, tic-tac-toe marks pop into place, and Gomoku stones pop onto the board. The opponent waits for your move animation to finish. In chess, a checked king sits on a glowing red square and the turn label says **Check!** On checkmate the king's square turns red and the king topples over, on either board and in AI vs AI. Reduced-motion preferences are respected.

## Arcade interface and window controls

The interface uses a dark pixel-art palette with lime and coral accents, blocky borders, scanline/grid details, and stepped animations. It adapts to smaller windows, and respects reduced-motion preferences.

The bottom-left sidebar contains **Meet the team** and the **Full screen / Windowed** control. Team profiles expand inside the sidebar, which scrolls when necessary so the game board stays unobstructed. In a browser, the display control uses the browser's Fullscreen API; in the Windows desktop app, it switches the native window between full-screen and windowed mode.

The **Exit** button in the top-right asks for confirmation before closing the desktop app. The exit confirmation, game-rules dialog, and display-mode error message use the same 8-bit visual style. Startup errors also use a themed screen rather than an operating-system popup.

The desktop app saves and restores the window's size, position, maximized state, and full-screen mode. The board-view selection is also remembered. An in-progress game is not restored after closing the app.

When the desktop app starts, a pixel-art console-style loading screen shows completed and remaining percentages while the local engine and game server initialize. Its progress is a stage-based estimate, not a byte-accurate measure. During startup the app stays in front of the launcher command window; it returns to normal window stacking once the game is ready.

## Optional: chat and coaching with Ollama

The **Conversational** chat and the post-game **Coach** need a language model, which OpenSpiel doesn't provide. To enable them:

1. Install and start [Ollama for Windows](https://ollama.com/download/windows).
2. Download the default model:

```powershell
   ollama pull llama3.2:3b
```

To change the model or service URL, set `OLLAMA_MODEL` or `OLLAMA_BASE_URL` in `.env.local` (see `.env.example`). The model runs locally; nothing is sent to an online service.

## Development

1. Get the code: `git clone https://github.com/luisancheta5656-collab/the-thinking-room.git`, or on GitHub choose **Code > Download ZIP** and extract it (then you don't need Git).
2. Double-click `launch-app.bat`.

The launcher sets up everything the app needs. The first run downloads about 1 GB and takes a few minutes; later runs start straight away.

- **Programs:** if Node.js 20.9+ or Python 3.11 is missing, it lists what's missing and asks before installing it with `winget` (Windows Package Manager, built into Windows 10 and 11). Windows may ask for permission. If `winget` isn't available, it shows the download links instead.
- **Packages:** it installs the app's packages on first run, and again whenever `package-lock.json` changes, for example after you pull a change that adds a package.
- **OpenSpiel engine:** it creates the engine's Python environment in `engine\.venv` on first run, and updates it whenever `engine\requirements.txt` changes. If OpenSpiel can't load because the Microsoft Visual C++ Redistributable is missing, it offers to install that too.
- **Stockfish:** it downloads the official Stockfish release into `engine\bin\stockfish` (about 80 MB, not stored in Git). If the download fails, the other agents still play.
- **Ollama (optional):** if Ollama isn't installed, it asks once whether to install it and the chat model (about 3 GB). If you say no, it doesn't ask again; delete `node_modules\.skip-ollama` to be asked again. If Ollama is installed, it starts it.
- **Start:** it opens the app in its desktop window (`npm run desktop`).

Only one development copy can run per project folder; the launcher tells you if one is already open.

To run it in a browser at http://localhost:3000 instead:

```bash
npm install
npm run setup:engine   # once: engine/.venv with open_spiel
npm run engine         # OpenSpiel engine on http://127.0.0.1:8765
npm run dev
```

Run `npm run desktop` from a normal terminal. VS Code's integrated terminal sets `ELECTRON_RUN_AS_NODE=1`, which stops Electron from opening a window (`launch-app.bat` clears it for you).

### Project layout

| Path | Contents |
| --- | --- |
| `app/page.tsx` | The game screen: boards, turns, score, chat, and the end-of-match card |
| `app/loading.tsx` | The route-level loading fallback |
| `app/api/opponent/` | API routes: agent moves (`route.ts`), moves by a chosen agent (`match/`), chat, and coaching |
| `components/ChessBoard3D.tsx` | The 3D chess board |
| `components/GameBoard3D.tsx` | The 3D tic-tac-toe, checkers, and Gomoku boards |
| `components/AgentMatchPanel.tsx`, `lib/agent-match.ts` | AI vs AI: choosing agents, match controls, and draw rules |
| `components/DifficultySlider.tsx` | The five-stop difficulty slider |
| `lib/games.ts` | Game rules and the built-in fallback AI |
| `lib/animation.ts` | Move-animation timings (keep the matching CSS in `app/globals.css` in step) |
| `lib/agent-configs.ts`, `lib/agent-factory.ts`, `lib/ollama.ts` | The Ollama chat and Coach agents |
| `lib/openspiel.ts` | Client for the OpenSpiel engine |
| `engine/` | The OpenSpiel engine: HTTP server, agent team, game adapters, and the agent roster (`roster.py`, `uci.py`, `raven_agent.py`) |
| `engine/vendor/raven/` | The parts of Raven Checkers its agent needs |
| `electron/main.js` | The desktop shell: starts the engine and the game server, opens the window |
| `electron/preload.js` | Secure desktop bridge for display mode, startup progress, and exit controls |
| `scripts/` | Installer build steps |
| `public/models/chess/` | 3D chess piece models |

## Build the installer

```bash
npm run dist
```

This needs an internet connection. It builds Next.js as a standalone server, downloads Python 3.11's embeddable build into `build\python` with OpenSpiel and Sunfish installed (`scripts\prepare-python.ps1`), and downloads Stockfish (`scripts\fetch-stockfish.ps1`). It then packages everything with electron-builder into `dist\The Thinking Room Setup 0.1.0.exe` (about 270 MB). Inside the app, Electron starts the engine and the game server on private loopback ports and shows the game in its own window.

To publish a version, upload the `.exe` to a GitHub release. It is too large to commit: GitHub rejects files over 100 MB, and `dist/` is ignored by Git.

The build is unsigned, so Windows SmartScreen warns on first run until you sign it with a code-signing certificate. The app uses the default Electron icon; add `build/icon.ico` (256×256) to brand it.

## Checks

```bash
npm run lint
npx tsc --noEmit
npm run build
```

## Credits and licenses

- [OpenSpiel](https://github.com/google-deepmind/open_spiel): Apache-2.0
- [Stockfish](https://github.com/official-stockfish/Stockfish) (source code at that link; its license is kept in `engine\bin\stockfish\Copying.txt`): GPL-3.0
- [Sunfish](https://github.com/thomasahle/sunfish) and its dependency [python-chess](https://github.com/niklasf/python-chess): GPL-3.0
- [Raven Checkers](https://github.com/bcorfman/raven-checkers) by Brandon Corfman: MIT-0; see `engine/vendor/README.md`
- [Electron](https://www.electronjs.org/), [Next.js](https://nextjs.org/), [React](https://react.dev/), [Three.js](https://threejs.org/): MIT
- [chess.js](https://github.com/jhlywa/chess.js): BSD-2-Clause
- [Lucide](https://lucide.dev/) icons: ISC
- Python (bundled in the installer): Python Software Foundation License
- [3D chess pieces by tunakron](https://opengameart.org/node/157258): CC0 (public domain); see `public/models/chess/CREDITS.txt`
- The optional chat model, Llama 3.2, is downloaded separately through Ollama under Meta's Llama 3.2 Community License.

## Team

| Member | Role |
| --- | --- |
| Hakuryu Acosta Kato | Full-stack developer / Game designer / Project lead |
| Luis Fernando A. Nival | Backend developer / AI engineer |
| Zerwin Kurt D. Ventura | Quality assurance tester / Game designer / Researcher |
| Mikaela Paula R. Orillosa | Quality assurance tester / Game designer / Researcher |
