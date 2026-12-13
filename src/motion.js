// Movimento da partida em 2D (só visual).
// A simulação de cada minuto continua em index.html (tick). Este módulo recebe o que
// aconteceu no minuto (quem tem a bola, quem finaliza, se foi gol) e transforma em
// movimento contínuo: o bloco de cada time acompanha a bola, quem está perto pressiona,
// a bola sai do pé de um atleta e chega ao pé de outro, e o goleiro reage ao chute.
// Não usa o sorteio da partida: mudar o desenho nunca muda o placar.
(function () {
  "use strict";
  const W = 960,
    H = 560,
    CX = 480,
    CY = 280;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (f) => 1 - (1 - f) * (1 - f);

  function create(shape) {
    // shape[i][j] = [x, y] da formação de cada lado; i=0 ataca para a direita.
    const dir = (i) => (i ? -1 : 1);
    const P = shape.map((team) => team.map(([x, y]) => ({ x, y, vx: 0, vy: 0, ph: Math.random() * 6, face: 1 })));
    P.forEach((team, i) => team.forEach((p) => (p.face = dir(i))));
    let ball = { x: CX, y: CY, z: 0 },
      holder = null, // { i, j } de quem conduz
      legs = [], // roteiro da bola no minuto
      over = {}, // alvos especiais no minuto: "i:j" -> [x, y] ou função
      poss = 0,
      lvl = [1, 1],
      red = [[], []],
      clock = 0,
      restart = false,
      cheer = null; // comemoração: { i, j, at, flag }

    const alive = (i, j) => !red[i].includes(j);
    const key = (i, j) => i + ":" + j;
    function nearest(i, x, y, skip = -1, gk = false) {
      let best = -1,
        bd = 1e9;
      for (let j = gk ? 0 : 1; j < 11; j++) {
        if (j === skip || !alive(i, j)) continue;
        let d = (P[i][j].x - x) ** 2 + (P[i][j].y - y) ** 2;
        if (d < bd) (bd = d), (best = j);
      }
      return best < 0 ? 0 : best;
    }
    // Ponto onde a bola fica quando alguém conduz: um passo à frente, no pé.
    function foot(i, j) {
      let p = P[i][j];
      return { x: p.x + dir(i) * 9, y: p.y + 3 };
    }

    // Posição tática de cada atleta para a bola em (bx, by).
    function anchor(i, j, bx, by) {
      let [sx, sy] = shape[i][j],
        d = dir(i),
        has = poss === i;
      if (j === 0) {
        let near = Math.abs(bx - (i ? 935 : 25)) < 230;
        return [sx + d * (near ? 14 : 0), clamp(CY + (by - CY) * 0.3, 236, 324)];
      }
      let depth = d > 0 ? (sx - 25) / 910 : (935 - sx) / 910,
        x = sx + (bx - CX) * 0.5 + (has ? d * 42 : -d * 22) + d * 24 * (lvl[i] - 1),
        y = CY + (sy - CY) * (has ? 1.08 : 0.8) + (by - CY) * (has ? 0.16 : 0.32);
      // Zagueiros não deixam a bola nas costas quando o time defende.
      if (!has && depth < 0.36) x = d > 0 ? Math.min(x, bx - 30) : Math.max(x, bx + 30);
      // Um pouco de vida: cada um ajusta a posição sem ficar parado no desenho tático.
      x += Math.sin(clock * 0.9 + j * 1.7 + i) * 9;
      y += Math.cos(clock * 0.7 + j * 2.3 + i) * 11;
      return [clamp(x, 40, 920), clamp(y, 40, 520)];
    }

    function finishLegs() {
      for (let L of legs) if (!L.done) endLeg(L);
      legs = [];
    }
    function endLeg(L) {
      L.done = true;
      if (L.to) {
        holder = L.to;
        let f = foot(L.to.i, L.to.j);
        ball = { x: f.x, y: f.y, z: 0 };
      } else {
        holder = null;
        ball = { x: L.point[0], y: L.point[1], z: 0 };
      }
    }

    // Roteiro do minuto. info: { side, owner, shot, goal, pen, free, foul, aim, net, lvl, red }
    function minute(info) {
      cheer = null;
      finishLegs();
      over = {};
      lvl = info.lvl || lvl;
      red = info.red || red;
      let { side, owner, shot, goal, pen, free } = info,
        other = 1 - side;
      if (!alive(side, owner)) owner = nearest(side, ball.x, ball.y);
      if (restart) {
        // Saída de bola depois do gol.
        restart = false;
        holder = null;
        ball = { x: CX, y: CY, z: 0 };
      }
      if (pen || free) {
        // Bola parada: o cobrador ajeita a bola no ponto da falta.
        holder = null;
        ball = { x: info.aim[0], y: info.aim[1], z: 0 };
        over[key(side, owner)] = [info.aim[0] - dir(side) * 26, info.aim[1]];
      }
      poss = side;
      let t = 0,
        cur = holder;
      const pass = (to, len, lift = 1) => {
        legs.push({ to, t0: t, t1: t + len, lift });
        t += len;
        cur = to;
      };
      // Quem não tinha a bola precisa ganhá-la: desarme ou interceptação do mais próximo.
      if (!pen && !free && (!cur || cur.i !== side)) pass({ i: side, j: nearest(side, ball.x, ball.y) }, 0.2, 0.4);
      if (pen || free) cur = { i: side, j: owner };
      if (shot) {
        // Quem vai finalizar corre para o ponto do chute; a bola chega até ele.
        over[key(side, owner)] = info.aim;
        if (cur.j !== owner) {
          t = Math.max(t, 0.18);
          pass({ i: side, j: owner }, 0.24);
        }
        t = Math.max(t + 0.08, pen || free ? 0.55 : 0.58);
        let gk = P[other][0],
          aimY = info.net[1] == null ? gk.y : info.net[1],
          point = [info.net[0], aimY];
        // Goleiro reage ao chute: vai na direção da bola, e no gol chega atrasado.
        over[key(other, 0)] = [shape[other][0][0], goal ? CY + (aimY - CY) * 0.55 : aimY];
        let shotAt = t;
        if (goal) {
          legs.push({ point, t0: t, t1: t + 0.16, lift: pen ? 2 : 7, shot: true });
          t += 0.16;
          restart = true;
          // Comemoração: quem marcou corre para a bandeirinha e os três companheiros mais
          // próximos vão atrás dele, logo depois de a bola entrar.
          let at = t,
            flag = [side ? 70 : 890, aimY < CY ? 70 : 490];
          cheer = { i: side, j: owner, at, flag };
          over[key(side, owner)] = (tt) => (tt < at ? info.aim : flag);
          let mates = [];
          for (let k = 0; k < 3; k++) {
            let best = -1,
              bd = 1e9;
            for (let j = 1; j < 11; j++) {
              if (j === owner || mates.includes(j) || !alive(side, j)) continue;
              let d = (P[side][j].x - info.aim[0]) ** 2 + (P[side][j].y - info.aim[1]) ** 2;
              if (d < bd) (bd = d), (best = j);
            }
            if (best < 0) break;
            mates.push(best);
            let q = best,
              off = [[-dir(side) * 30, -18], [-dir(side) * 26, 22], [-dir(side) * 52, 2]][k];
            over[key(side, q)] = (tt) => (tt < at + 0.03 ? null : [flag[0] + off[0], clamp(flag[1] + off[1], 40, 520)]);
          }
          return { shotAt, goalAt: at };
        }
        legs.push({ to: { i: other, j: 0 }, t0: t, t1: t + 0.17, lift: 6, shot: true });
        t += 0.17;
        return { shotAt, saveAt: t };
      }
      // Sem finalização: uma ou duas trocas de passe até o atleta que termina com a bola.
      let mid = -1;
      if (Math.random() < 0.75) {
        let ahead = [];
        for (let j = 1; j < 11; j++)
          if (alive(side, j) && j !== cur.j && j !== owner) ahead.push(j);
        if (ahead.length) mid = ahead[Math.floor(Math.random() * ahead.length)];
      }
      if (mid >= 0) {
        t = Math.max(t + 0.06, 0.14);
        pass({ i: side, j: mid }, 0.26, 1);
      }
      if (cur.j !== owner && alive(side, owner)) {
        t = Math.max(t + 0.08, 0.5);
        pass({ i: side, j: owner }, 0.28, 1);
      }
    }

    // Pula vários minutos sem desenho ("Até o fim" ou por lances).
    function skip(info) {
      cheer = null;
      finishLegs();
      over = {};
      poss = info.side;
      if (info.goal) {
        restart = true;
        holder = null;
        ball = { x: CX, y: CY, z: 0 };
      } else {
        holder = { i: info.side, j: info.owner };
        let f = foot(info.side, info.owner);
        ball = { x: f.x, y: f.y, z: 0 };
      }
    }

    function moveBall(t) {
      let active = null;
      for (let L of legs) {
        if (L.done || t < L.t0) continue;
        if (!L.from) {
          L.from = { x: ball.x, y: ball.y };
          holder = null;
        }
        if (t >= L.t1) {
          endLeg(L);
          continue;
        }
        active = L;
        break;
      }
      if (active) {
        let f = (t - active.t0) / (active.t1 - active.t0),
          to = active.to ? foot(active.to.i, active.to.j) : { x: active.point[0], y: active.point[1] },
          e = ease(f),
          dist = Math.hypot(to.x - active.from.x, to.y - active.from.y),
          lift = active.lift * (dist > 240 ? Math.min(28, dist * 0.07) : 3);
        ball = { x: active.from.x + (to.x - active.from.x) * e, y: active.from.y + (to.y - active.from.y) * e, z: Math.sin(f * Math.PI) * lift };
      } else if (holder) {
        let f = foot(holder.i, holder.j);
        ball = { x: f.x, y: f.y, z: 0 };
      }
    }

    function targetOf(i, j, t, press) {
      let o = over[key(i, j)];
      if (typeof o === "function") o = o(t);
      if (o) return o;
      if (holder && holder.i === i && holder.j === j) {
        // Quem conduz avança com a bola.
        let [x, y] = anchor(i, j, ball.x, ball.y);
        return [clamp(x + dir(i) * 40, 40, 920), y];
      }
      // Receptor de um passe em andamento vai ao encontro da bola.
      for (let L of legs) if (!L.done && L.from && L.to && L.to.i === i && L.to.j === j) return anchor(i, j, ball.x, ball.y);
      if (press.has(key(i, j))) return [ball.x - dir(i) * 14, ball.y];
      return anchor(i, j, ball.x, ball.y);
    }

    // Avança o desenho: t é a fração do minuto (0 a 1), dt o tempo de jogo em segundos.
    function step(t, dt) {
      moveBall(t);
      // O primeiro quadro pode chegar com tempo negativo (o relógio do quadro começa antes
      // da partida). Sem tempo a avançar, ninguém se move.
      if (!(dt > 0)) return;
      // Pressão: o adversário mais próximo da bola vai nela; perto da área, dois.
      let def = 1 - poss,
        press = new Set();
      if (holder || legs.some((L) => !L.done && L.from)) {
        let a = nearest(def, ball.x, ball.y);
        press.add(key(def, a));
        if (Math.abs(ball.x - (def ? 935 : 25)) < 300) press.add(key(def, nearest(def, ball.x, ball.y, a)));
      }
      let n = Math.max(1, Math.ceil(dt / 0.033)),
        h = dt / n;
      for (let s = 0; s < n; s++) {
        clock += h;
        for (let i of [0, 1])
          for (let j = 0; j < 11; j++) {
            let p = P[i][j];
            if (!alive(i, j)) continue;
            let [tx, ty] = targetOf(i, j, t, press),
              dx = tx - p.x,
              dy = ty - p.y,
              dist = Math.hypot(dx, dy) || 1,
              top = j === 0 ? 150 : press.has(key(i, j)) || over[key(i, j)] ? 190 : 140,
              want = Math.min(top, dist * 2.4),
              ax = (dx / dist) * want - p.vx,
              ay = (dy / dist) * want - p.vy;
            // Separação: ninguém atravessa o outro.
            for (let k of [0, 1])
              for (let q = 0; q < 11; q++) {
                if ((k === i && q === j) || !alive(k, q)) continue;
                let o = P[k][q],
                  sx = p.x - o.x,
                  sy = p.y - o.y,
                  d2 = sx * sx + sy * sy;
                if (d2 < 22 * 22 && d2 > 0.01) {
                  let d = Math.sqrt(d2);
                  ax += (sx / d) * (22 - d) * 6;
                  ay += (sy / d) * (22 - d) * 6;
                }
              }
            let acc = Math.hypot(ax, ay),
              lim = 520 * h;
            if (acc > lim && acc > 0) (ax *= lim / acc), (ay *= lim / acc);
            p.vx += ax;
            p.vy += ay;
            p.x = clamp(p.x + p.vx * h, 20, W - 20);
            p.y = clamp(p.y + p.vy * h, 30, H - 22);
            let sp = Math.hypot(p.vx, p.vy);
            p.ph += sp * h * 0.11;
            if (Math.abs(p.vx) > 18) p.face = Math.sign(p.vx);
          }
      }
    }

    return {
      minute,
      skip,
      step,
      at(i, j) {
        let p = P[i][j],
          sp = Math.hypot(p.vx, p.vy);
        return { x: p.x, y: p.y, ph: p.ph, run: Math.min(1, sp / 110), face: p.face };
      },
      holds: (i, j) => !!holder && holder.i === i && holder.j === j,
      // Finalização em andamento (para o rastro da bola e a câmera).
      shooting: () => legs.some((L) => L.shot && L.from && !L.done),
      cheer: () => cheer,
      ball: () => ({ ...ball }),
      // Para testes: estado bruto.
      _state: () => ({ P, ball, holder, legs, restart }),
    };
  }

  window.ODCMotion = { create };
})();
