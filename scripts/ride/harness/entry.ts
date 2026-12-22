/** Dev page: starts the ride with no React and no loop, and puts everything on `window` for shot.mjs. */
import * as THREE from "three";
import { project } from "@/lib/geo";
import { DEFAULTS, rideUI, type Settings } from "@/lib/ride/store";
import { createRide } from "@/ride/core/game";

const g = globalThis as unknown as Record<string, unknown>;
g.THREE = THREE; g.ui = rideUI; g.project = project;
g.boot = async (o: { settings?: Partial<Settings>; at?: { lat: number; lon: number; heading?: number }; skip?: string[] }) => {
  rideUI.setState({ settings: { ...DEFAULTS, picture: "low", sound: false, ...o.settings } });
  const ride = await createRide(document.querySelector("canvas")!, { at: o.at, skip: o.skip, manual: true });
  g.ride = ride; g.ctx = ride.ctx;
  /** n frames of dt seconds; only the last is worth looking at */
  g.step = (n = 1, dt = 1 / 30) => { for (let i = 0; i < n; i++) ride.step(dt); };
  /** simulate without drawing: fast */
  g.sim = (n: number, dt = 1 / 30) => {
    const l = ride.ctx.light as unknown as { render(): void }, r = l.render;
    l.render = () => {};
    try { for (let i = 0; i < n; i++) ride.step(dt); } finally { l.render = r; }
  };
  /** put the camera anywhere (metres above ground), looking along heading/pitch in degrees, and draw one frame */
  g.look = (lat: number, lon: number, up: number, heading: number, pitch = 0, fov = 60) => {
    const [x, y] = project(lat, lon), c = ride.ctx.camera, l = ride.ctx.light as unknown as { update(): void; render(): void };
    c.position.set(x, ride.ctx.world.groundY(x, -y) + up, -y);
    c.rotation.set((pitch * Math.PI) / 180, (-heading * Math.PI) / 180, 0, "YXZ");
    c.fov = fov; c.updateProjectionMatrix(); c.updateMatrixWorld();
    l.update(); l.render();
  };
};
