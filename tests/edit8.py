R = '/mnt/d/_mk/blockhex/'

def patch(path, pairs):
    s = open(R + path, encoding='utf-8').read()
    for old, new in pairs:
        assert s.count(old) == 1, (path, old[:60], s.count(old))
        s = s.replace(old, new)
    open(R + path, 'w', encoding='utf-8').write(s)

patch('src/geom.js', [("""      for (let it = 0; it < 40; it++) {
        const q = p;
        for (const s of c.ana) p = BH.surfProject(s, p);
        if (V.dist(p, q) < 1e-13 * (1 + c.length)) break;
      }
      return p;
""", """      const eps = 1e-14 * (1 + c.length);
      if (c.ana.length === 2) {
        // Newton step towards the intersection of the two surfaces (alternating projection stalls where they are tangent)
        for (let it = 0; it < 30; it++) {
          const d1 = V.sub(BH.surfProject(c.ana[0], p), p), d2 = V.sub(BH.surfProject(c.ana[1], p), p);
          const l1 = V.len(d1), l2 = V.len(d2);
          if (l1 < eps && l2 < eps) break;
          if (l1 < eps) { p = V.add(p, d2); continue; }
          if (l2 < eps) { p = V.add(p, d1); continue; }
          const n1 = V.mul(d1, 1 / l1), n2 = V.mul(d2, 1 / l2), cs = V.dot(n1, n2), det = 1 - cs * cs;
          if (det < 1e-8) { p = V.add(p, V.mul(V.add(d1, d2), 0.5)); continue; }
          p = V.add(p, V.add(V.mul(n1, (l1 - cs * l2) / det), V.mul(n2, (l2 - cs * l1) / det)));
        }
        return p;
      }
      for (let it = 0; it < 40; it++) {
        const q = p;
        for (const s of c.ana) p = BH.surfProject(s, p);
        if (V.dist(p, q) < eps) break;
      }
      return p;
""")])

patch('tests/run_scripts.sh', [("""| sed -n "/^SCRIPT /,$p" | grep -v "^END$\"""", """| sed -n '/^SCRIPT /,$p' | grep -v '^END$'""")])

patch('scripts/03_三通_等径.js', [
    ("const R = 0.5, xs = R * Math.SQRT1_2;", "const R = 0.5, xs = R * Math.cos(Math.PI / 6), ys = R * Math.sin(Math.PI / 6);   // 支管截面上每 60° 放一个顶点"),
    ("    bh.moveVertex(v, [sx * xs, sy * xs, xs]);", "    bh.moveVertex(v, [sx * xs, sy * ys, Math.sqrt(R * R - ys * ys)]);"),
])
patch('scripts/04_pipetee.js', [
    ("yTop = 250, q = rb * Math.SQRT1_2;", "yTop = 250;\nconst qx = rb * Math.cos(Math.PI / 3), qz = rb * Math.sin(Math.PI / 3);   // 支管截面上每 60° 放一个顶点"),
    ("for (const z of [-rb, 0, rb]) bh.splitAt", "for (const z of [-qz, 0, qz]) bh.splitAt"),
    ("bh.faceAt([0, R, -rb / 2])", "bh.faceAt([0, R, -qz / 2])"),
    ("bh.faceAt([0, R, rb / 2])", "bh.faceAt([0, R, qz / 2])"),
    ("其余四个放到相贯线 45° 处\nconst yq = Math.sqrt(R * R - q * q), mid", "其余四个放到相贯线上\nconst yq = Math.sqrt(R * R - qz * qz), mid"),
    ("bh.vertexAt([sx * R, R, sz * rb]);", "bh.vertexAt([sx * R, R, sz * qz]);"),
    ("bh.moveVertex(v, [sx * q, yq, sz * q]);", "bh.moveVertex(v, [sx * qx, yq, sz * qz]);"),
])
print('ok')
