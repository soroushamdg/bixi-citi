/** The few parts of clipper-lib 6.4 (Angus Johnson's Clipper, BSL-1.0) that the build uses. */
declare module "clipper-lib" {
  export interface IntPoint { X: number; Y: number }
  export type Path = IntPoint[];
  export interface PolyNode { Contour(): Path; Childs(): PolyNode[]; IsHole(): boolean }
  export class PolyTree implements PolyNode { Contour(): Path; Childs(): PolyNode[]; IsHole(): boolean }
  export class Clipper {
    AddPaths(p: Path[], type: number, closed: boolean): boolean;
    Execute(op: number, out: Path[] | PolyTree, subj: number, clip: number): boolean;
    static CleanPolygons(p: Path[], d: number): Path[];
    static Area(p: Path): number;
  }
  export class ClipperOffset {
    constructor(miter?: number, arc?: number);
    AddPaths(p: Path[], join: number, end: number): void;
    Execute(out: Path[], d: number): void;
  }
  export const ClipType: { ctIntersection: number; ctUnion: number; ctDifference: number; ctXor: number };
  export const PolyType: { ptSubject: number; ptClip: number };
  export const PolyFillType: { pftEvenOdd: number; pftNonZero: number };
  export const JoinType: { jtSquare: number; jtRound: number; jtMiter: number };
  export const EndType: { etOpenButt: number; etOpenRound: number; etClosedPolygon: number };
  const lib: {
    Clipper: typeof Clipper; ClipperOffset: typeof ClipperOffset; PolyTree: typeof PolyTree;
    ClipType: typeof ClipType; PolyType: typeof PolyType; PolyFillType: typeof PolyFillType; JoinType: typeof JoinType; EndType: typeof EndType;
  };
  export default lib;
}
