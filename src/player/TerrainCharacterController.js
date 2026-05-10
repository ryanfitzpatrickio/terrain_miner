import * as THREE from 'three';

const CONFIG = Object.freeze({
  walkSpeed: 11,
  sprintSpeed: 20,
  groundAccel: 34,
  airAccel: 9,
  groundDecel: 28,
  airDecel: 1.8,
  jumpForce: 9.2,
  gravity: -28,
  turnSmooth: 16,
  radius: 0.46,
  height: 1.9,
  groundSnapDistance: 0.35,
});

const DEFAULT_KEYS = Object.freeze({
  forward: 'KeyW',
  backward: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  sprint: 'ShiftLeft',
  jump: 'Space',
});

function shortestAngleDelta(target, current) {
  return THREE.MathUtils.euclideanModulo(target - current + Math.PI, Math.PI * 2) - Math.PI;
}

export class TerrainCharacterController {
  constructor({ model, terrainCollision, position = new THREE.Vector3(), keyBindings = {} }) {
    this.model = model;
    this.terrainCollision = terrainCollision;
    this.position = position.clone();
    this.velocity = new THREE.Vector3();
    this.grounded = false;
    this.yaw = 0;
    this.keys = {};
    this.keyBindings = { ...DEFAULT_KEYS, ...keyBindings };
    this.radius = CONFIG.radius;
    this.height = CONFIG.height;
    this._wishDir = new THREE.Vector3();
    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._targetVelocity = new THREE.Vector3();
    this._previousJumpDown = false;
    this._bindInput();
    this.syncModel();
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
  }

  get eyePosition() {
    return new THREE.Vector3(this.position.x, this.position.y + this.height * 0.82, this.position.z);
  }

  _bindInput() {
    this._onKeyDown = (event) => {
      if (event.target instanceof HTMLElement && ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(event.target.tagName)) return;
      this.keys[event.code] = true;
    };
    this._onKeyUp = (event) => {
      this.keys[event.code] = false;
    };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
  }

  getCameraRelativeMovement(cameraYaw) {
    const x = (this.keys[this.keyBindings.right] ? 1 : 0) - (this.keys[this.keyBindings.left] ? 1 : 0);
    const z = (this.keys[this.keyBindings.forward] ? 1 : 0) - (this.keys[this.keyBindings.backward] ? 1 : 0);

    if (x === 0 && z === 0) {
      return this._wishDir.set(0, 0, 0);
    }

    // Match the Vibe Jam third-person controller: cameraYaw describes the
    // spring-arm direction from character to camera, so pressing W moves
    // opposite that arm and pressing D moves along camera screen-right.
    this._forward.set(Math.sin(cameraYaw), 0, Math.cos(cameraYaw));
    this._right.crossVectors(this._forward, new THREE.Vector3(0, 1, 0)).normalize().negate();
    this._wishDir.set(0, 0, 0);
    this._wishDir.addScaledVector(this._forward, -z);
    this._wishDir.addScaledVector(this._right, x);
    return this._wishDir.normalize();
  }

  update(dt, cameraYaw) {
    dt = Math.min(dt, 0.05);
    const inputDir = this.getCameraRelativeMovement(cameraYaw);
    const speed = this.keys[this.keyBindings.sprint] ? CONFIG.sprintSpeed : CONFIG.walkSpeed;
    const accel = this.grounded ? CONFIG.groundAccel : CONFIG.airAccel;
    const decel = this.grounded ? CONFIG.groundDecel : CONFIG.airDecel;
    const alpha = 1 - Math.exp(-(inputDir.lengthSq() > 0 ? accel : decel) * dt);

    this._targetVelocity.set(inputDir.x * speed, 0, inputDir.z * speed);
    this.velocity.x += (this._targetVelocity.x - this.velocity.x) * alpha;
    this.velocity.z += (this._targetVelocity.z - this.velocity.z) * alpha;

    const jumpDown = !!this.keys[this.keyBindings.jump];
    if (jumpDown && !this._previousJumpDown && this.grounded) {
      this.velocity.y = CONFIG.jumpForce;
      this.grounded = false;
    }
    this._previousJumpDown = jumpDown;

    if (!this.grounded) {
      this.velocity.y += CONFIG.gravity * dt;
    }

    const moveLength = Math.max(this.velocity.length() * dt, 0.0001);
    const steps = Math.min(8, Math.max(1, Math.ceil(moveLength / (this.radius * 0.55))));
    const stepDt = dt / steps;
    let collision = null;

    for (let i = 0; i < steps; i++) {
      this.position.addScaledVector(this.velocity, stepDt);
      collision = this.terrainCollision.resolveCapsule(this.position, this.velocity, {
        radius: this.radius,
        height: this.height,
        groundSnapDistance: CONFIG.groundSnapDistance,
        iterations: 5,
      });
      this.grounded = collision.grounded;
    }

    if (inputDir.lengthSq() > 0.01) {
      const targetYaw = Math.atan2(inputDir.x, inputDir.z);
      this.yaw += shortestAngleDelta(targetYaw, this.yaw) * Math.min(1, dt * CONFIG.turnSmooth);
    }

    this.syncModel();
    return collision;
  }

  syncModel() {
    if (!this.model) return;
    this.model.position.copy(this.position);
    // CapsuleGeometry's local front in this placeholder points down -Z, while
    // yaw 0 movement is +Z, so the visual needs a 180 degree offset.
    this.model.rotation.y = this.yaw + Math.PI;
  }
}
