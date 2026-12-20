// A small orbit controller written for Isleforge: drag to rotate, wheel or
// pinch to zoom, keyboard and button friendly, with damping. It allocates
// nothing per frame.

export class Orbit {
  constructor(camera, element, { target = [0, 0, 0], radius = 40, theta = 0, phi = 0.9 } = {}) {
    this.camera = camera;
    this.element = element;
    this.target = { x: target[0], y: target[1], z: target[2] };
    this.radius = radius; this.theta = theta; this.phi = phi;
    this.goal = { radius, theta, phi };
    this.home = { radius, theta, phi };
    this.limits = { minRadius: 10, maxRadius: 80, minPhi: 0.25, maxPhi: 1.35 };
    this.damping = 0.14;
    this.onChange = null;
    this.pointers = new Map();
    this.pinchStart = 0;
    this.dragDistance = 0;

    element.addEventListener('pointerdown', (e) => this.#down(e));
    element.addEventListener('pointermove', (e) => this.#move(e));
    element.addEventListener('pointerup', (e) => this.#up(e));
    element.addEventListener('pointercancel', (e) => this.#up(e));
    element.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.sign(e.deltaY) * 0.1); }, { passive: false });
  }

  #clamp() {
    const g = this.goal; const l = this.limits;
    g.radius = Math.min(l.maxRadius, Math.max(l.minRadius, g.radius));
    g.phi = Math.min(l.maxPhi, Math.max(l.minPhi, g.phi));
  }

  rotate(dTheta, dPhi = 0) { this.goal.theta += dTheta; this.goal.phi += dPhi; this.#clamp(); this.onChange?.(); }
  zoom(factor) { this.goal.radius *= 1 + factor; this.#clamp(); this.onChange?.(); }
  reset() { Object.assign(this.goal, this.home); this.onChange?.(); }
  jumpTo(state) { Object.assign(this.goal, state); this.#clamp(); Object.assign(this, { radius: this.goal.radius, theta: this.goal.theta, phi: this.goal.phi }); this.apply(); }

  #down(e) {
    this.element.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.dragDistance = 0;
    if (this.pointers.size === 2) this.pinchStart = this.#pinch();
  }

  #move(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x; const dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    this.dragDistance += Math.abs(dx) + Math.abs(dy);
    if (this.pointers.size === 1) {
      this.rotate(-dx * 0.006, -dy * 0.005);
    } else if (this.pointers.size === 2) {
      const d = this.#pinch();
      if (this.pinchStart > 0) this.zoom((this.pinchStart - d) / this.pinchStart);
      this.pinchStart = d;
    }
  }

  #up(e) {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchStart = 0;
  }

  #pinch() {
    let ax = 0; let ay = 0; let bx = 0; let by = 0; let i = 0;
    for (const p of this.pointers.values()) {
      if (i === 0) { ax = p.x; ay = p.y; } else { bx = p.x; by = p.y; }
      i++;
    }
    return Math.hypot(ax - bx, ay - by);
  }

  get dragging() { return this.pointers.size > 0; }

  /** Ease toward the goal. Returns true while still moving. */
  update() {
    const k = this.damping; const g = this.goal;
    this.radius += (g.radius - this.radius) * k;
    this.theta += (g.theta - this.theta) * k;
    this.phi += (g.phi - this.phi) * k;
    this.apply();
    return Math.abs(g.radius - this.radius) > 0.01 || Math.abs(g.theta - this.theta) > 1e-4 || Math.abs(g.phi - this.phi) > 1e-4;
  }

  apply() {
    const s = Math.sin(this.phi) * this.radius;
    const c = this.camera; const t = this.target;
    c.position.set(t.x + s * Math.sin(this.theta), t.y + Math.cos(this.phi) * this.radius, t.z + s * Math.cos(this.theta));
    c.lookAt(t.x, t.y, t.z);
  }
}
