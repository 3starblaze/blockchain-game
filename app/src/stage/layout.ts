/** The stage draws in a fixed design space. The root container scales it to fit the canvas. */
export const DESIGN_WIDTH = 900;
export const DESIGN_HEIGHT = 600;

export const CELL_WIDTH = 150;
export const CELL_HEIGHT = 124;
export const REEL_GAP = 14;
export const CENTER_X = DESIGN_WIDTH / 2;
export const CENTER_Y = DESIGN_HEIGHT / 2 + 10;

export const WINDOW_WIDTH = CELL_WIDTH * 3 + REEL_GAP * 2;
export const WINDOW_HEIGHT = CELL_HEIGHT * 3;

export function reelCenterX(reel: number) {
  return CENTER_X + (reel - 1) * (CELL_WIDTH + REEL_GAP);
}

export function rowCenterY(row: number) {
  return CENTER_Y + (row - 1) * CELL_HEIGHT;
}
