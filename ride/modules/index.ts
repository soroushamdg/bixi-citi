/** Every part of the ride, in update order: the player moves first, the camera follows, the rest reacts. */
import type { ModuleFactory } from "../core/types";
import { createAudio } from "./audio";
import { createCamera } from "./camera";
import { createCritters } from "./critters";
import { createFar } from "./far";
import { createFinds } from "./finds";
import { createHud } from "./hud";
import { createLandmarks } from "./landmarks";
import { createMap } from "./map";
import { createPeople } from "./people";
import { createPhoto } from "./photo";
import { createPlayer } from "./player";
import { createProps } from "./props";
import { createSigns } from "./signs";
import { createStations } from "./stations";
import { createTraffic } from "./traffic";
import { createTrees } from "./trees";
import { createTrips } from "./trips";

export const MODULES: Array<[string, ModuleFactory]> = [
  ["player", createPlayer],
  ["camera", createCamera],
  ["far", createFar],
  ["landmarks", createLandmarks],
  ["signs", createSigns],
  ["trees", createTrees],
  ["props", createProps],
  ["stations", createStations],
  ["traffic", createTraffic],
  ["people", createPeople],
  ["trips", createTrips],
  ["critters", createCritters],
  ["finds", createFinds],
  ["map", createMap],
  ["photo", createPhoto],
  ["audio", createAudio],
  ["hud", createHud],
];
