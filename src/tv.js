// Visão TV (2,5D) da partida: só desenho.
// O campo continua no mesmo sistema de coordenadas do 2D (960 × 560, linhas de 25 a 935
// e de 24 a 536). Aqui só muda a câmera: ela fica alta, atrás da lateral de baixo, como a
// câmera principal de uma transmissão, e acompanha a bola. Cada ponto do campo é projetado
// em perspectiva; os atletas continuam sendo os mesmos bonecos do 2D, em pé, com tamanho
// proporcional à distância. Não usa o sorteio da partida nem muda o movimento.
(function () {
  "use strict";
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const norm = (v) => {
    let l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dotp = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // Distância da câmera, ângulo de inclinação (rad), foco e altura do centro na tela.
  const DIST = 1500,
    TILT = 0.55,
    FOCAL = 2250,
    SY = 290,
    GOAL_H = 30; // altura do travessão em unidades do campo

  function create() {
    // Estado suavizado da câmera: alvo no campo (x, y) e aproximação z.
    let cam = { x: 480, y: 280, z: 1 },
      E = [0, 0, 0],
      fw = [0, 0, 1],
      rt = [1, 0, 0],
      up = [0, 0, 1];

    function aim() {
      let dist = DIST / cam.z;
      // A câmera anda na lateral, mas menos que a bola: perto do gol ela gira um pouco.
      E = [480 + (cam.x - 480) * 0.85, cam.y + dist * Math.cos(TILT), dist * Math.sin(TILT)];
      fw = norm([cam.x - E[0], cam.y - E[1], -E[2]]);
      rt = norm(cross([0, 0, 1], fw));
      up = cross(fw, rt);
    }
    aim();

    // Segue o alvo: tx, ty no campo, tz aproximação, k suavização por quadro.
    function follow(tx, ty, tz, k = 0.06) {
      cam.x += (clamp(tx, 250, 710) - cam.x) * k;
      cam.y += (clamp(ty, 230, 360) - cam.y) * k;
      cam.z += (tz - cam.z) * k;
      aim();
    }

    // Ponto do campo (x, y, altura h) para a tela: [sx, sy, escala].
    function project(x, y, h = 0) {
      let d = [x - E[0], y - E[1], h - E[2]],
        zc = Math.max(1, dotp(d, fw));
      return [480 + (FOCAL * dotp(d, rt)) / zc, SY - (FOCAL * dotp(d, up)) / zc, FOCAL / zc];
    }

    function poly(c, pts) {
      c.beginPath();
      pts.forEach(([x, y, h], n) => {
        let [sx, sy] = project(x, y, h || 0);
        n ? c.lineTo(sx, sy) : c.moveTo(sx, sy);
      });
    }
    function quad(c, x0, y0, x1, y1, col) {
      c.fillStyle = col;
      poly(c, [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ]);
      c.closePath();
      c.fill();
    }
    function rectLine(c, x0, y0, x1, y1) {
      poly(c, [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ]);
      c.closePath();
      c.stroke();
    }
    function arc(c, cx, cy, r, a0, a1) {
      let pts = [];
      for (let n = 0; n <= 40; n++) {
        let a = a0 + ((a1 - a0) * n) / 40;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      poly(c, pts);
      c.stroke();
    }

    // Gol em 3D: traves, travessão e rede. bulge > 0 empurra a rede para trás (gol).
    function goal(c, left, bulge = 0) {
      let gx = left ? 25 : 935,
        d = left ? -1 : 1,
        back = gx + d * (21 + bulge),
        y0 = 232,
        y1 = 328,
        H = GOAL_H;
      // Rede: fundo e laterais, em linhas finas.
      c.strokeStyle = "rgba(255,255,255,0.45)";
      c.lineWidth = 1;
      for (let y = y0; y <= y1 + 0.1; y += 12) {
        poly(c, [
          [gx, y, H],
          [back, y + (y - 280) * 0.04, H * 0.8],
          [back, y + (y - 280) * 0.04, 0],
        ]);
        c.stroke();
      }
      for (let h = 0; h <= H; h += 8) {
        poly(c, [
          [back, y0, h * 0.8],
          [back, y1, h * 0.8],
        ]);
        c.stroke();
      }
      // Traves e travessão.
      c.strokeStyle = "#ffffff";
      c.lineWidth = Math.max(2, 3.2 * project(gx, 280)[2]);
      poly(c, [
        [gx, y0, 0],
        [gx, y0, H],
        [gx, y1, H],
        [gx, y1, 0],
      ]);
      c.stroke();
    }

    // Gramado, linhas e gols. net: { side, a } para a rede balançando.
    function pitch(c, net) {
      // Entorno: pista e placas de publicidade atrás da lateral de cima.
      c.fillStyle = "#0b2b24";
      c.fillRect(0, 0, 960, 560);
      quad(c, -400, -60, 1360, 720, "#0c513b");
      let ads = ["#cafb0b", "#041226", "#ffffff", "#041226"];
      for (let n = 0; n < 16; n++) {
        let x0 = -280 + n * 100;
        c.fillStyle = ads[n % 4];
        poly(c, [
          [x0, -6, 0],
          [x0 + 100, -6, 0],
          [x0 + 100, -6, 16],
          [x0, -6, 16],
        ]);
        c.closePath();
        c.fill();
      }
      // Arquibancada atrás das placas, com torcida em fileiras (cores fixas por posição,
      // sem sorteio: o desenho é o mesmo em toda partida).
      c.fillStyle = "#0a1c2e";
      poly(c, [
        [-400, -10, 16],
        [1360, -10, 16],
        [1360, -200, 280],
        [-400, -200, 280],
      ]);
      c.closePath();
      c.fill();
      const fans = ["#cafb0b", "#e7ecf3", "#3d7bd9", "#e5383b", "#f2b134", "#1e3a5f"];
      for (let r = 0; r < 9; r++) {
        let y = -18 - r * 20,
          h = 26 + r * 28;
        for (let x = -390; x < 1360; x += 13) {
          let [sx, sy, k] = project(x, y, h);
          if (sx < -10 || sx > 970 || sy < -10) continue;
          let n = Math.abs(Math.sin(r * 12.9898 + x * 78.233) * 43758.5453) % 1;
          if (n < 0.18) continue;
          c.fillStyle = fans[Math.floor(n * 97) % fans.length];
          c.fillRect(sx - 2.6 * k, sy - 3 * k, 5.2 * k, 5.4 * k);
        }
      }
      for (let j = 0; j < 14; j++) quad(c, 25 + j * 65, 24, 90 + j * 65, 536, j % 2 ? "#19865d" : "#1d9266");
      c.strokeStyle = "#e4fbe8d0";
      c.lineWidth = 2.4;
      c.lineJoin = "round";
      rectLine(c, 25, 24, 935, 536);
      poly(c, [
        [480, 24],
        [480, 536],
      ]);
      c.stroke();
      arc(c, 480, 280, 74, 0, Math.PI * 2);
      for (let left of [true, false]) {
        let gx = left ? 25 : 935,
          d = left ? 1 : -1;
        rectLine(c, gx, 134, gx + d * 145, 426);
        rectLine(c, gx, 213, gx + d * 55, 347);
        let [px, py, k] = project(gx + d * 98, 280);
        c.fillStyle = "white";
        c.beginPath();
        c.ellipse(px, py, 3.5 * k, 2 * k, 0, 0, 7);
        c.fill();
        // Meia-lua da grande área.
        arc(c, gx + d * 98, 280, 74, left ? -0.88 : Math.PI - 0.88, left ? 0.88 : Math.PI + 0.88);
      }
      let [cx, cy, ck] = project(480, 280);
      c.fillStyle = "white";
      c.beginPath();
      c.ellipse(cx, cy, 4 * ck, 2.4 * ck, 0, 0, 7);
      c.fill();
      // Gols: o de cima da tela (mais longe) primeiro não importa, os dois estão na mesma
      // profundidade; desenhados antes dos atletas, que ficam na frente.
      goal(c, true, net && net.side === 1 ? net.a * 14 : 0);
      goal(c, false, net && net.side === 0 ? net.a * 14 : 0);
    }

    return { follow, project, pitch, state: () => ({ ...cam }) };
  }

  window.ODCTV = { create };
})();
