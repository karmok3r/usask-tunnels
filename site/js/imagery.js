// Satellite ground from Esri World Imagery tiles, stitched on a canvas and draped on a plane.
// Tiles load at runtime from Esri (attribution shown in the app); nothing is stored in this repo.
import * as THREE from 'three';
import { toLatLon, toLocal, lonToTileX, latToTileY, tileXToLon, tileYToLat } from './geo.js';

const URL = (z, y, x) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;

export function satelliteGround([xmin, xmax, zmin, zmax], margin = 160, onProgress = () => {}) {
  const nw = toLatLon(xmin - margin, zmin - margin), se = toLatLon(xmax + margin, zmax + margin);
  let z = 18, tx0, tx1, ty0, ty1;
  for (; z > 14; z--) {
    tx0 = Math.floor(lonToTileX(nw.lon, z)); tx1 = Math.floor(lonToTileX(se.lon, z));
    ty0 = Math.floor(latToTileY(nw.lat, z)); ty1 = Math.floor(latToTileY(se.lat, z));
    if ((tx1 - tx0 + 1) * 256 <= 4096 && (ty1 - ty0 + 1) * 256 <= 4096) break;
  }
  const nx = tx1 - tx0 + 1, ny = ty1 - ty0 + 1;
  const cv = document.createElement('canvas'); cv.width = nx * 256; cv.height = ny * 256;
  const g = cv.getContext('2d'); g.fillStyle = '#c9cdc0'; g.fillRect(0, 0, cv.width, cv.height);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;

  const a = toLocal(tileYToLat(ty0, z), tileXToLon(tx0, z)), b = toLocal(tileYToLat(ty1 + 1, z), tileXToLon(tx1 + 1, z));
  const geo = new THREE.PlaneGeometry(b.x - a.x, b.z - a.z); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, transparent: true });
  const mesh = new THREE.Mesh(geo, mat); mesh.position.set((a.x + b.x) / 2, 0, (a.z + b.z) / 2); mesh.receiveShadow = true;

  let done = 0, failed = 0, pending = false;
  const total = nx * ny;
  const refresh = () => { if (!pending) { pending = true; requestAnimationFrame(() => { tex.needsUpdate = true; pending = false; }); } };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => { g.drawImage(img, i * 256, j * 256); done++; refresh(); onProgress(done, total, failed); };
    img.onerror = () => { failed++; onProgress(done, total, failed); };
    img.src = URL(z, ty0 + j, tx0 + i);
  }
  return mesh;
}
