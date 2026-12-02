import { createContext, useContext, type Dispatch } from "react";
import type { Action } from "./game";
import type { GameState } from "./types";

export interface GameCtx {
  state: GameState;
  dispatch: Dispatch<Action>;
  /** current game-day key (respects the day-start hour) */
  today: string;
}

export const Game = createContext<GameCtx | null>(null);

export function useGame(): GameCtx {
  const g = useContext(Game);
  if (!g) throw new Error("useGame outside provider");
  return g;
}
