"use client";
/** The controls, drawn on the thing you hold. */
import { useState, type ReactNode } from "react";
import { useRuntime, type InputMode } from "../runtime";
import { Key, Segmented, type Choice } from "../ui";

const KINDS: Choice<InputMode>[] = [{ value: "keys", label: "Keyboard" }, { value: "pad", label: "Gamepad" }, { value: "touch", label: "Touch" }];

/* ---------- keyboard ---------- */

const U = 62, GAP = 6;
type Cap = [key: string, act?: string, wide?: number];
const ROWS: Array<[indent: number, caps: Cap[]]> = [
  [0, [["Esc", "Menu"]]],
  [0.55, [["Q", "Behind"], ["W", "Pedal"], ["E", "Dock"], ["R", "To street"], ["T", "BIXI data"], ["Y"], ["U"], ["I"], ["O"], ["P", "Photo"]]],
  [0.8, [["A", "Left"], ["S", "Brake"], ["D", "Right"], ["F", "Sit back"], ["G"], ["H", "Hide all"], ["J"], ["K"], ["L"]]],
  [0, [["Shift", "Sprint", 1.25], ["Z", "No hands"], ["X", "Wheelie"], ["C", "Skid"], ["V", "View"], ["B", "Bell"], ["N"], ["M", "Map"]]],
  [2.3, [["Space", "Hop", 4.6]]],
];
const MAIN = new Set(["W", "A", "S", "D"]);
function Keyboard() {
  return (
    <svg className="rd-draw" viewBox="-1 -1 712 338" role="img" aria-label="Keyboard: the same controls are listed below">
      {ROWS.map(([indent, caps], r) => {
        let x = indent * (U + GAP);
        return caps.map(([k, act, wide = 1]) => {
          const w = wide * (U + GAP) - GAP, at = x, y = r * (U + GAP);
          x += w + GAP;
          return (
            <g key={k} className="rd-cap" data-use={act ? (MAIN.has(k) ? "main" : "yes") : undefined}>
              <rect x={at} y={y} width={w} height={U} rx={9} />
              <text className="k" x={act ? at + 9 : at + w / 2} y={act ? y + 23 : y + U / 2 + 5} textAnchor={act ? "start" : "middle"}>{k}</text>
              {act && <text className="a" x={at + 9} y={y + U - 11}>{act}</text>}
            </g>
          );
        });
      })}
    </svg>
  );
}

/* ---------- gamepad and touch ---------- */

type Lead = [from: [number, number], to: [number, number], text: string, end?: "end"];
const Leads = ({ list }: { list: Lead[] }) => (
  <>{list.map(([a, b, text, end]) => (
    <g key={text} className="rd-lead">
      <path d={`M${a[0]} ${a[1]} L${b[0]} ${b[1]}`} /><circle cx={a[0]} cy={a[1]} r="2.5" />
      <text x={b[0] + (end ? -8 : 8)} y={b[1] + 4.5} textAnchor={end ? "end" : "start"}>{text}</text>
    </g>
  ))}</>
);
const Gamepad = () => (
  <svg className="rd-draw" viewBox="0 0 712 338" role="img" aria-label="Gamepad: the same controls are listed below">
    <g className="rd-body">
      <path d="M262 74c-34 0-52 18-62 54-14 48-26 96-20 128 5 27 33 30 52 8 16-19 30-40 54-40h140c24 0 38 21 54 40 19 22 47 19 52-8 6-32-6-80-20-128-10-36-28-54-62-54Z" />
      <path className="on" d="M232 62c4-16 14-24 32-24h22c8 0 12 6 12 14v10M480 62c-4-16-14-24-32-24h-22c-8 0-12 6-12 14v10" />
      <circle className="on" cx="254" cy="128" r="25" /><circle cx="254" cy="128" r="14" />
      <circle className="on" cx="408" cy="184" r="25" /><circle cx="408" cy="184" r="14" />
      <path d="M296 170h14v14h14v14h-14v14h-14v-14h-14v-14h14Z" />
      <circle className="on" cx="458" cy="152" r="10.5" /><circle className="on" cx="482" cy="128" r="10.5" /><circle className="on" cx="434" cy="128" r="10.5" /><circle className="on" cx="458" cy="104" r="10.5" />
      <rect className="on" x="326" y="112" width="20" height="10" rx="5" /><rect className="on" x="366" y="112" width="20" height="10" rx="5" />
    </g>
    <g className="rd-letters"><text x="458" y="156">A</text><text x="482" y="132">B</text><text x="434" y="132">X</text><text x="458" y="108">Y</text></g>
    <Leads list={[
      [[250, 44], [166, 28], "Brake", "end"], [[462, 44], [546, 28], "Pedal"],
      [[230, 128], [150, 104], "Steer", "end"], [[408, 208], [408, 296], "Look around"],
      [[336, 112], [300, 20], "Map", "end"], [[376, 112], [410, 20], "Menu"],
      [[468, 104], [560, 76], "Dock, take a bike"], [[492, 128], [560, 116], "Bell"], [[468, 154], [560, 156], "Hop"], [[434, 138], [560, 196], "Wheelie"],
    ]} />
  </svg>
);
const TouchDraw = () => (
  <svg className="rd-draw" viewBox="0 0 712 338" role="img" aria-label="Touch screen: the same controls are listed below">
    <g className="rd-body">
      <rect x="126" y="54" width="460" height="216" rx="26" />
      <rect className="on" x="154" y="196" width="118" height="46" rx="23" /><circle cx="226" cy="219" r="17" />
      <rect className="on" x="506" y="160" width="54" height="82" rx="16" /><rect className="on" x="444" y="196" width="50" height="46" rx="14" />
      <circle className="on" cx="469" cy="164" r="15" /><circle className="on" cx="469" cy="124" r="15" /><circle className="on" cx="533" cy="124" r="15" />
      <circle className="on" cx="546" cy="80" r="11" /><circle className="on" cx="516" cy="80" r="11" />
      <path className="dash" d="M300 130c30-26 70-26 100 0M388 118l13 13-18 3" />
    </g>
    <Leads list={[
      [[190, 230], [150, 304], "Steer with your left thumb"], [[540, 230], [598, 250], "Pedal"], [[469, 230], [480, 304], "Brake"],
      [[350, 112], [330, 26], "Drag to look around", "end"], [[533, 112], [610, 130], "Bell"], [[469, 124], [420, 26], "Hop, view"], [[550, 74], [610, 60], "Menu, map"],
    ]} />
  </svg>
);

/* ---------- the same in words ---------- */

/** true: the drawing says it already, so only small screens and screen readers get the line */
const LIST: Record<InputMode, Array<[ReactNode, string, boolean?]>> = {
  keys: [
    [<><Key>W</Key> or <Key>↑</Key></>, "Pedal"], [<><Key>A</Key><Key>D</Key> or <Key>←</Key><Key>→</Key></>, "Steer"], [<><Key>S</Key> or <Key>↓</Key></>, "Brake"],
    [<Key key="k">Shift</Key>, "Stand up and sprint", true], [<Key key="k">Space</Key>, "Hop", true], [<Key key="k">C</Key>, "Skid", true],
    [<Key key="k">X</Key>, "Lift the front wheel, or balance when stopped"], [<><Key>X</Key><Key>S</Key></>, "Lift the back wheel"], [<Key key="k">Z</Key>, "Ride with no hands", true],
    [<Key key="k">E</Key>, "Dock, or take a bike", true], [<Key key="k">B</Key>, "Bell", true], [<Key key="k">V</Key>, "Change the view", true], [<Key key="k">Q</Key>, "Look back", true], [<Key key="k">Drag</Key>, "Look around"],
    [<Key key="k">R</Key>, "Back to the street when stuck"], [<Key key="k">F</Key>, "On a real ride: let the bike go by itself"], [<Key key="k">M</Key>, "City map", true], [<Key key="k">P</Key>, "Photo", true], [<Key key="k">T</Key>, "BIXI data", true], [<Key key="k">H</Key>, "Hide the street name and map"], [<Key key="k">Esc</Key>, "Menu", true],
  ],
  pad: [
    ["Right trigger", "Pedal", true], ["Left trigger", "Brake", true], ["Left stick", "Steer", true], ["Right stick", "Look around", true], ["A", "Hop", true], ["B", "Bell", true], ["X", "Lift the front wheel", true], ["Y", "Dock, or take a bike", true],
    ["Right bumper", "Stand up and sprint"], ["Left bumper", "Skid"], ["Press right stick", "Change the view"], ["D-pad up", "Back to the street when stuck"], ["D-pad down", "Look back"],
    ["Menu button", "Menu", true], ["View button", "City map", true],
  ],
  touch: [
    ["Left thumb", "Slide to steer", true], ["Large pedal", "Hold to pedal, push up to sprint"], ["Small pedal", "Brake", true], ["Drag the view", "Look around", true], ["Buttons", "Bell, hop, change the view"], ["Message at the bottom", "Tap it to dock or take a bike"],
  ],
};

export function Controls() {
  const input = useRuntime((s) => s.input), [kind, setKind] = useState(input);
  return (
    <>
      <Segmented label="Show controls for" value={kind} options={KINDS} onChange={setKind} />
      {kind === "keys" ? <Keyboard /> : kind === "pad" ? <Gamepad /> : <TouchDraw />}
      <dl className="rd-list">{LIST[kind].map(([k, v, drawn]) => <div key={v} data-drawn={drawn}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </>
  );
}
