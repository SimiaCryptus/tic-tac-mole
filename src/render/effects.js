/**
 * Lightweight particle bursts, shockwaves, floating callouts, and screen shake
 * for Tic-Tac-Mole.
 */
export class EffectsSystem {
  constructor() {
    this.particles = [];
    this.shockwaves = [];
    this.callouts = [];
    this.shakeMag = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.reducedMotion = false;
  }

  clear() {
    this.particles.length = 0;
    this.shockwaves.length = 0;
    this.callouts.length = 0;
    this.shakeMag = 0;
    this.shakeX = 0;
    this.shakeY = 0;
  }

  shake(amount = 6) {
    if (this.reducedMotion) return;
    this.shakeMag = Math.max(this.shakeMag, amount);
  }

  spawnBurst(x, y, color, count = 14) {
    const n = this.reducedMotion ? Math.min(4, count) : count;
    for (let i = 0; i < n; i++) {
      const ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.45;
      const spd = 70 + Math.random() * 190;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.36 + Math.random() * 0.25,
        maxLife: 0.6,
        size: 2.5 + Math.random() * 3.5,
        color,
      });
    }
  }

  spawnShockwave(x, y, maxRadius, color) {
    this.shockwaves.push({
      x,
      y,
      r: 8,
      maxRadius,
      life: 0.34,
      maxLife: 0.34,
      color,
    });
  }

  spawnCallout(x, y, text, color) {
    this.callouts.push({
      x,
      y,
      vy: -48,
      text,
      color,
      life: 0.85,
      maxLife: 0.85,
    });
  }

  update(dt) {
    if (this.shakeMag > 0.1) {
      this.shakeMag = Math.max(0, this.shakeMag - dt * 28);
      this.shakeX = (Math.random() - 0.5) * 2 * this.shakeMag;
      this.shakeY = (Math.random() - 0.5) * 2 * this.shakeMag;
    } else {
      this.shakeMag = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const p = 1 - s.life / s.maxLife;
      s.r = 8 + (s.maxRadius - 8) * (1 - (1 - p) * (1 - p));
    }

    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.callouts.splice(i, 1);
        continue;
      }
      c.y += c.vy * dt;
      c.vy *= 0.95;
    }
  }

  render(ctx) {
    for (let i = 0; i < this.shockwaves.length; i++) {
      const s = this.shockwaves[i];
      const alpha = Math.max(0, s.life / s.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.7;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 3 * alpha + 1;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (let i = 0; i < this.callouts.length; i++) {
      const c = this.callouts[i];
      const alpha = Math.max(0, Math.min(1, (c.life / c.maxLife) * 1.4));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 15px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, c.x, c.y);
      ctx.restore();
    }
  }
}
