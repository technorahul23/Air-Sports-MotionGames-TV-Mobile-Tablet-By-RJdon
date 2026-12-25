// Small camera and drawing helpers that the badminton court and the cricket ground share.
import { Mesh, PlaneGeometry, MeshBasicMaterial, CanvasTexture } from '../../lib/three/three.module.js';

export const damp = (from, to, speed, dt) => from + (to - from) * (1 - Math.exp(-speed * dt));
export const smooth = (f) => { const c = Math.min(1, Math.max(0, f)); return c * c * (3 - 2 * c); };

// A soft round shadow on the floor
export function blob(size, strength = 0.5) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 4, 32, 32, 31);
  r.addColorStop(0, `rgba(4,3,24,${strength})`);
  r.addColorStop(1, 'rgba(4,3,24,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const m = new Mesh(new PlaneGeometry(size, size), new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.014;
  return m;
}

// e: where the camera is and what it looks at. It glides there; a speed of 1000 is a cut.
export function aim(e, x, y, z, lx, ly, lz, speed, dt) {
  if (!Number.isFinite(x + y + z + lx + ly + lz)) return; // one wrong number would turn the screen black for good
  e.x = damp(e.x, x, speed, dt); e.y = damp(e.y, y, speed, dt); e.z = damp(e.z, z, speed, dt);
  e.lx = damp(e.lx, lx, speed, dt); e.ly = damp(e.ly, ly, speed, dt); e.lz = damp(e.lz, lz, speed, dt);
}
export function lens(camera, e, fov) {
  camera.position.set(e.x, e.y, e.z);
  camera.lookAt(e.lx, e.ly, e.lz);
  if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
