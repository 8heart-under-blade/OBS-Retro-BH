# Black hole: what moves and why

The scene is a **Schwarzschild thin-disk illustration** with a fixed camera 75° from the disk normal. All visible arcs are images of the same disk. Light is bent; the foreground and the underside are not separate disks spinning in opposite directions.

## Reading the motion

For this camera and positive disk rotation, near the horizontal center the upper arc moves left, the foreground moves right, and the lower lensed crescent moves right. The approaching side is brighter on the left. These directions are **results**, not instructions to the renderer. In particular, image order alone is not a motion direction. The same order can appear at several screen heights.

`public/celestial/blackhole/physics.js` integrates the null geodesic in geometric units (G = c = M = 1) and returns the first emitting intersection at a radius between 6 and 22. The apparent critical impact parameter is √27, not the radius of the horizon. The received brightness uses a simplified emission law and redshift factor to the fourth power. It is not calibrated photometry.

### Projecting a circular orbit

- The worker records the intersection number (`order`, with −1 for a miss), flux, radius, azimuth and projected orbital tangent. It does not retrace individual rays each animation frame.
- For inverse radius `u`, impact parameter `b` and ray-plane angle `φ`, the solver integrates `u'' = 3u² − u`. Differentiating with respect to `b` gives `q'' = (6u − 1)q`, with `q(0) = 0`, `q'(0) = −1/b²`. Both equations use the same RK4 stages.
- Let `α` denote disk azimuth and `i` the inclination. At fixed emission radius, `dφ/dα = sin(i) x/b`, `db/dα = −u' (dφ/dα)/q`, and the screen polar angle changes by `cos(i)/sin²φ` per radian. Combining the radial and angular terms gives a two-dimensional tangent, including the parity of the particular image. The worker flips Y once for canvas coordinates.
- `public/celestial/blackhole-grain.js` interpolates only within the grain's image order. The angular rate is `1.4 r^(−3/2)` per playback second. The factor 1.4 sets the animation clock, not a physical estimate of black hole mass. There is no per-pixel speed cap. A smooth radius-dependent lifetime instead bounds the length of a visible trail. Each short arc is evaluated from its seed to limit drift. At unresolved edges a grain may hold and fade rather than jump onto another image.
- A low-contrast disturbance in disk coordinates winds up at different rates at different radii. Crossfading phase windows avoids ever-finer stripes on long streams. This is a visual representation of shear, not a calculation of gas density.

## Display choices

**Artwork → Scientific display** appears when the selected subject is Black hole. It removes the extra horizontal expansion on both the grain and base layers, the decorative critical-curve emphasis, the added shear pattern and the artwork's audio modulation. It does **not** remove relativistic lensing. The orbital speed slider, ink palette, print style, captions, meters and source entrance remain independent display choices. Existing settings default to the artistic view.

Both modes are finite-resolution illustrations. There is no radial gas transport, magnetohydrodynamics, time-of-flight synchronization of features between images, or black hole spin. Grain lifetimes, fades, tone mapping and subpixel interpolation remain rendering approximations. `scratch/poc/` is the historical reference, not the production flow model.

## Verification

Run `node --test tests/blackhole-orbits.test.mjs tests/blackhole-frame.test.mjs`. The tests run the production worker at the 1080p ray budget and independently trace nearby rays to check whether motion increases disk azimuth at constant emission radius. They also exercise image boundaries, recycling, cadence, palettes and scientific mode. `npm run test:browser -- --benchmark-brb` measures steady-state CPU rendering in headless Chrome, not OBS encoding.

## Kerr feasibility (future work, not enabled)

Spin cannot be added by rotating this image or accelerating one side. The current solver relies on a fixed photon orbital plane and equatorial crossings separated by π. Those assumptions and the circular critical curve do not generalize to Kerr. A separate worker backend would need to trace radial and polar motion with conserved energy, angular momentum and Carter constant, track turning points and equatorial crossings, and recompute the ISCO, redshift and orbit rates for signed spin. The current transfer format can carry the resulting image orders and tangents. Start with a zero-spin comparison against this map, test prograde and retrograde cases against independent reference images, then measure trace latency and frame cost before exposing a spin control.

References: [NASA's disk visualization](https://science.nasa.gov/svs/black-hole-accretion-disk-visualization/), Gralla & Lupsasca, [The Null Geodesics of the Kerr Exterior](https://arxiv.org/abs/1910.12881) and [Lensing by Kerr Black Holes](https://arxiv.org/abs/1910.12873).
