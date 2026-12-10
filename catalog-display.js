/**
 * games/tic-tac-mole/catalog-display.js
 * Custom 3D catalog backdrop for Tic-Tac-Mole:
 * Floating neon 3×3 mini tic-tac-toe boards with X and O/mole glyphs
 * popping up rhythmically across parallel arenas.
 */

export function createCatalogDisplay({ THREE, group, accentColor }) {
  const barGeoH = new THREE.BoxGeometry(2.1, 0.06, 0.06);
  const barGeoV = new THREE.BoxGeometry(0.06, 2.1, 0.06);
  const gridMat = new THREE.MeshBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.55,
  });

  const oGeo = new THREE.TorusGeometry(0.22, 0.055, 8, 20);
  const xBarGeo = new THREE.BoxGeometry(0.5, 0.09, 0.09);
  const oMat = new THREE.MeshBasicMaterial({ color: 0xff4d94 });
  const xMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });

  const boardPositions = [
    [-6.8, 4.2, -5.4, 0.22],
    [-6.4, 1.2, -4.8, 0.18],
    [6.8, 4.2, -5.4, -0.22],
    [6.4, 1.2, -4.8, -0.18],
    [0, 5.1, -6.2, 0],
  ];

  const moles = [];
  const boards = boardPositions.map(([x, y, z, ry], bi) => {
    const b = new THREE.Group();
    b.position.set(x, y, z);
    b.rotation.y = ry;

    for (const off of [-0.36, 0.36]) {
      const h = new THREE.Mesh(barGeoH, gridMat);
      h.position.y = off;
      const v = new THREE.Mesh(barGeoV, gridMat);
      v.position.x = off;
      b.add(h, v);
    }

    // Place 4 glyphs per board that pop in/out like whack-a-mole moves
    for (let g = 0; g < 4; g++) {
      const cell = (bi * 2 + g * 2) % 9;
      const cx = ((cell % 3) - 1) * 0.72;
      const cy = (1 - Math.floor(cell / 3)) * 0.72;
      let glyph;
      if (g % 2 === 0) {
        glyph = new THREE.Mesh(oGeo, oMat);
      } else {
        glyph = new THREE.Group();
        const a = new THREE.Mesh(xBarGeo, xMat);
        a.rotation.z = Math.PI / 4;
        const c = new THREE.Mesh(xBarGeo, xMat);
        c.rotation.z = -Math.PI / 4;
        glyph.add(a, c);
      }
      glyph.position.set(cx, cy, 0.08);
      glyph.userData = { phase: bi * 1.1 + g * 0.85 };
      b.add(glyph);
      moles.push(glyph);
    }

    b.userData = { baseY: y, phase: bi * 0.9 };
    group.add(b);
    return b;
  });

  return {
    update(dt, t) {
      for (const b of boards) {
        b.position.y = b.userData.baseY + Math.sin(t * 1.2 + b.userData.phase) * 0.2;
      }
      for (const m of moles) {
        const wave = Math.sin(t * 2.6 + m.userData.phase);
        const s = wave > -0.15 ? 0.85 + Math.max(0, wave) * 0.35 : 0.01;
        m.scale.setScalar(s);
      }
    },
  };
}
