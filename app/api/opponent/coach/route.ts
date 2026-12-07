import { NextResponse } from "next/server";
import { Chess } from "chess.js";
import { createAgent } from "@/lib/agent-factory";
import { COACH_AGENT_CONFIG, type CoachReview } from "@/lib/agent-configs";

const supportedGames = new Set(["chess", "tictactoe", "checkers", "gomoku"]);
const outcomes = new Set(["player", "opponent", "draw"]);
const chessPieceNames = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" } as const;
const chessPieceValues = { k: 0, q: 9, r: 5, b: 3, n: 3, p: 1 } as const;

function describeChessPosition(fen: string): string {
  const chess = new Chess(fen);
  const board = chess.board();
  const ranks = board.map((rank, row) =>
    `${8 - row} | ${rank.map((piece) => piece ? (piece.color === "w" ? piece.type.toUpperCase() : piece.type) : ".").join(" ")} |`
  );
  const pieces = { w: [] as string[], b: [] as string[] };
  const material = { w: 0, b: 0 };

  board.forEach((rank, row) => rank.forEach((piece, column) => {
    if (!piece) return;
    const color = piece.color;
    const square = `${"abcdefgh"[column]}${8 - row}`;
    pieces[color].push(`${chessPieceNames[piece.type]} ${square}`);
    material[color] += chessPieceValues[piece.type];
  }));

  return [
    `Final chess board (uppercase=White, lowercase=Black):\n${ranks.join("\n")}\n    a b c d e f g h`,
    `White pieces: ${pieces.w.join(", ") || "none"}`,
    `Black pieces: ${pieces.b.join(", ") || "none"}`,
    `Material (Q=9, R=5, B/N=3, P=1): White ${material.w}, Black ${material.b}`,
    `Side to move: ${chess.turn() === "w" ? "White" : "Black"}; king in check: ${chess.isCheck() ? "yes" : "no"}; legal moves: ${chess.moves().length}`,
    `FEN: ${fen}`,
  ].join("\n");
}

export async function POST(request: Request) {
  let payload: { game?: unknown; outcome?: unknown; history?: unknown; finalBoard?: unknown; score?: unknown };
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid coach request." }, { status: 400 });
  }

  const { game, outcome, history, finalBoard, score } = payload;
  if (
    typeof game !== "string" || !supportedGames.has(game) ||
    typeof outcome !== "string" || !outcomes.has(outcome) ||
    !Array.isArray(history) || history.length > 160 ||
    !history.every((entry) => typeof entry === "string" && entry.length <= 180)
  ) {
    return NextResponse.json({ error: "Invalid game review data." }, { status: 400 });
  }

  const boardState = JSON.stringify(finalBoard);
  if (!boardState || boardState.length > 12000) {
    return NextResponse.json({ error: "Final board state is missing or too large." }, { status: 413 });
  }

  let finalPosition: string;
  if (game === "chess") {
    if (
      typeof finalBoard !== "object" || finalBoard === null ||
      !("fen" in finalBoard) || typeof finalBoard.fen !== "string"
    ) {
      return NextResponse.json({ error: "A valid final chess position is required." }, { status: 400 });
    }
    try {
      finalPosition = describeChessPosition(finalBoard.fen);
    } catch {
      return NextResponse.json({ error: "The final chess position is invalid." }, { status: 400 });
    }
  } else {
    finalPosition = `Final board: ${boardState}`;
  }

  try {
    const coach = createAgent<CoachReview>(COACH_AGENT_CONFIG);
    const recentHistory = (history as string[]).slice(-40);
    const review = await coach.execute(
      `Game: ${game}\nResult: ${outcome}\nSession record: ${JSON.stringify(score)}\nRecent move log (${recentHistory.length} of ${history.length} recorded moves):\n${recentHistory.join("\n") || "No moves recorded."}\n${finalPosition}\nGive concise feedback in four fields.`
    );

    const fields = [review.summary, review.strength, review.improve, review.nextTip];
    if (!fields.every((field) => typeof field === "string" && field.trim())) {
      return NextResponse.json({ error: "Coach returned incomplete feedback." }, { status: 502 });
    }
    return NextResponse.json({
      review: {
        summary: review.summary.trim().slice(0, 240),
        strength: review.strength.trim().slice(0, 240),
        improve: review.improve.trim().slice(0, 240),
        nextTip: review.nextTip.trim().slice(0, 240),
      },
      agent: "Coach",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ollama Coach agent failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}