/** What a game has to provide for the prop viewer. Nothing here knows about any one game. */
export interface PropEntry {
  id: string;
  label: string;
  /** How it is built, such as "boxes". */
  made: string;
  /** Short facts shown under the preview. */
  facts: string[];
  icon?: HTMLCanvasElement;
}

export interface PropStage {
  readonly canvas: HTMLCanvasElement;
  /** Stands these props in an empty scene of the theme, with a hero beside a lone one for scale. */
  show(theme: string, ids: string[]): void;
  resize(w: number, h: number): void;
  setActive(active: boolean): void;
  /** Multiplies the camera's closeness. */
  zoom(factor: number): void;
  /** Frames what is shown, or goes to the distance the game plays at. */
  view(how: 'close' | 'game'): void;
}

export interface PropKit {
  themes: { id: string; label: string }[];
  entries(theme: string): PropEntry[];
  createStage(): Promise<PropStage>;
}
