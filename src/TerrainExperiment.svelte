<script>
  import { onMount } from 'svelte';
  import * as THREE from 'three';
  import { WORLD } from './terrain/WorldConfig.js';
  import { surfaceHeightAt } from './terrain/Density.js';
  import { EditStore } from './terrain/EditStore.js';
  import { ChunkManager } from './terrain/ChunkManager.js';
  import { TerrainCollision } from './terrain/TerrainCollision.js';
  import { TerrainCharacterController } from './player/TerrainCharacterController.js';

  let viewport;
  let chunkCount = 0;
  let queueCount = 0;
  let brushRadius = WORLD.digRadius;
  let lockState = 'click to capture';
  let groundedState = 'air';

  function createPlaceholderAnimal() {
    const group = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd6b16f, roughness: 0.82 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0xf1d9a3, roughness: 0.88 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x22180f, roughness: 0.75 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 0.98, 12, 18), bodyMat);
    body.position.y = 0.95;
    body.castShadow = true;
    group.add(body);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), bellyMat);
    belly.position.set(0, 0.8, -0.3);
    belly.scale.set(0.9, 1.05, 0.5);
    belly.castShadow = true;
    group.add(belly);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 14), bodyMat);
    head.position.set(0, 1.78, -0.15);
    head.scale.set(1, 0.9, 1.12);
    head.castShadow = true;
    group.add(head);

    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), bodyMat);
      ear.position.set(side * 0.23, 2.04, -0.12);
      ear.scale.set(0.7, 1.15, 0.45);
      ear.castShadow = true;
      group.add(ear);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), darkMat);
      eye.position.set(side * 0.12, 1.83, -0.43);
      group.add(eye);
    }

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), darkMat);
    nose.position.set(0, 1.75, -0.5);
    group.add(nose);

    return group;
  }

  onMount(() => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x07120d);
    scene.fog = new THREE.FogExp2(0x07120d, 0.007);

    const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 1400);
    const startSurface = surfaceHeightAt(0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    viewport.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xdff6c8, 0x1b2418, 2.1);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff3bf, 3.2);
    sun.position.set(90, 140, 35);
    sun.castShadow = true;
    scene.add(sun);

    const fill = new THREE.DirectionalLight(0x78c99e, 0.75);
    fill.position.set(-80, 55, -120);
    scene.add(fill);

    const editStore = new EditStore();
    const saved = localStorage.getItem('terrain-edits');

    if (saved) {
      editStore.load(saved);
    }

    const terrainMaterial = new THREE.MeshStandardMaterial({
      color: 0x6d7f4f,
      roughness: 0.92,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    const chunks = new ChunkManager(scene, terrainMaterial, editStore);
    const terrainCollision = new TerrainCollision(editStore);
    const characterModel = createPlaceholderAnimal();
    scene.add(characterModel);

    const controller = new TerrainCharacterController({
      model: characterModel,
      terrainCollision,
      position: new THREE.Vector3(0, startSurface + 1.0, 58),
    });

    const brushPreview = new THREE.Group();
    const brushFill = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 18),
      new THREE.MeshBasicMaterial({
        color: 0xf4ffb1,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const brushWire = new THREE.Mesh(
      new THREE.SphereGeometry(1.01, 32, 18),
      new THREE.MeshBasicMaterial({
        color: 0xf4ffb1,
        transparent: true,
        opacity: 0.62,
        wireframe: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    brushPreview.visible = false;
    brushPreview.renderOrder = 10;
    brushPreview.add(brushFill, brushWire);
    scene.add(brushPreview);

    const cameraRaycaster = new THREE.Raycaster();
    const digRaycaster = new THREE.Raycaster();
    const centerPointer = new THREE.Vector2(0, 0);
    const hoverPointer = new THREE.Vector2(0, 0);
    const clock = new THREE.Clock();
    const cameraPivot = new THREE.Vector3();
    const cameraDesired = new THREE.Vector3();
    const cameraDirection = new THREE.Vector3();
    const cameraRight = new THREE.Vector3();
    const cameraUp = new THREE.Vector3();
    const cameraRayTarget = new THREE.Vector3();
    const worldUp = new THREE.Vector3(0, 1, 0);
    const cameraProbeOffsets = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.42, 0),
      new THREE.Vector2(-0.42, 0),
      new THREE.Vector2(0, 0.42),
      new THREE.Vector2(0, -0.42),
      new THREE.Vector2(0.3, 0.3),
      new THREE.Vector2(-0.3, 0.3),
      new THREE.Vector2(0.3, -0.3),
      new THREE.Vector2(-0.3, -0.3),
    ];
    let yaw = Math.PI;
    let pitch = 0.32;
    let armLength = 8.5;
    let frame = 0;
    let raf = 0;
    let pointerOverCanvas = true;

    function resize() {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    }

    function updateCamera() {
      cameraPivot.copy(controller.position).add(new THREE.Vector3(0, 1.35, 0));
      cameraDirection.set(
        Math.sin(yaw) * Math.cos(pitch),
        Math.sin(pitch),
        Math.cos(yaw) * Math.cos(pitch)
      ).normalize();
      cameraDesired.copy(cameraPivot).addScaledVector(cameraDirection, armLength);

      cameraRight.crossVectors(worldUp, cameraDirection);

      if (cameraRight.lengthSq() < 0.0001) {
        cameraRight.set(1, 0, 0);
      } else {
        cameraRight.normalize();
      }

      cameraUp.crossVectors(cameraDirection, cameraRight).normalize();

      const activeMeshes = chunks.getActiveMeshes();
      let safeArm = armLength;

      for (const offset of cameraProbeOffsets) {
        cameraRayTarget
          .copy(cameraDesired)
          .addScaledVector(cameraRight, offset.x)
          .addScaledVector(cameraUp, offset.y);

        cameraRayTarget.sub(cameraPivot);
        const rayDistance = cameraRayTarget.length();

        if (rayDistance <= 0.001) continue;

        cameraRaycaster.set(cameraPivot, cameraRayTarget.multiplyScalar(1 / rayDistance));
        cameraRaycaster.near = 0;
        cameraRaycaster.far = rayDistance;

        const cameraHits = cameraRaycaster.intersectObjects(activeMeshes, false);

        if (cameraHits.length > 0) {
          safeArm = Math.min(safeArm, Math.max(0.05, cameraHits[0].distance - 0.18));
        }
      }

      camera.position.copy(cameraPivot).addScaledVector(cameraDirection, safeArm);
      camera.lookAt(cameraPivot);
    }

    function updateHoverPointer(event) {
      const rect = renderer.domElement.getBoundingClientRect();
      hoverPointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      hoverPointer.y = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
      pointerOverCanvas = true;
    }

    function getDigPointer() {
      if (document.pointerLockElement === renderer.domElement) {
        return centerPointer;
      }

      return pointerOverCanvas ? hoverPointer : null;
    }

    function raycastDigTarget() {
      const pointer = getDigPointer();

      if (!pointer) return null;

      digRaycaster.setFromCamera(pointer, camera);
      digRaycaster.near = 0;
      digRaycaster.far = WORLD.digRange;
      const hits = digRaycaster.intersectObjects(chunks.getActiveMeshes(), false);

      return hits[0] ?? null;
    }

    function updateBrushPreview() {
      const hit = raycastDigTarget();

      if (!hit) {
        brushPreview.visible = false;
        return;
      }

      brushPreview.visible = true;
      brushPreview.position.copy(hit.point);
      brushPreview.scale.setScalar(brushRadius);
    }

    function digAtTarget() {
      const hit = raycastDigTarget();

      if (hit) {
        chunks.dig(hit.point, brushRadius, WORLD.digStrength);
      }
    }

    function pointerDown(event) {
      if (document.pointerLockElement !== renderer.domElement) {
        updateHoverPointer(event);
      }

      if (document.pointerLockElement !== renderer.domElement) {
        try {
          renderer.domElement.requestPointerLock()?.catch?.(() => {});
        } catch {
          // Pointer lock is a camera convenience; clicks should still dig when unavailable.
        }
      }

      if (event.button !== 0) return;
      digAtTarget();
    }

    function mouseMove(event) {
      if (document.pointerLockElement !== renderer.domElement) return;

      yaw -= event.movementX * 0.0022;
      pitch += event.movementY * 0.0022;
      pitch = Math.max(-1.05, Math.min(0.55, pitch));
    }

    function pointerMove(event) {
      if (document.pointerLockElement === renderer.domElement) return;
      updateHoverPointer(event);
    }

    function pointerLeave() {
      pointerOverCanvas = false;
      brushPreview.visible = false;
    }

    function wheel(event) {
      if (event.shiftKey) {
        armLength = Math.max(3.5, Math.min(16, armLength + Math.sign(event.deltaY) * 0.7));
        return;
      }

      brushRadius = Math.max(1.5, Math.min(10, brushRadius + Math.sign(event.deltaY) * -0.5));
    }

    function pointerLockChange() {
      lockState = document.pointerLockElement === renderer.domElement ? 'mining mode' : 'click to capture';
    }

    function beforeUnload() {
      localStorage.setItem('terrain-edits', editStore.serialize());
    }

    function animate() {
      const dt = Math.min(clock.getDelta(), 0.05);
      chunks.update(controller.position);
      controller.update(dt, yaw);
      chunks.update(controller.position);
      updateCamera();
      updateBrushPreview();

      if (frame++ % 12 === 0) {
        const stats = chunks.getStats();
        chunkCount = stats.chunks;
        queueCount = stats.queued;
        groundedState = controller.grounded ? 'grounded' : 'air';
      }

      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    }

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', mouseMove);
    window.addEventListener('pointerlockchange', pointerLockChange);
    window.addEventListener('beforeunload', beforeUnload);
    renderer.domElement.addEventListener('pointerdown', pointerDown);
    renderer.domElement.addEventListener('pointermove', pointerMove);
    renderer.domElement.addEventListener('pointerleave', pointerLeave);
    renderer.domElement.addEventListener('wheel', wheel, { passive: true });

    animate();

    return () => {
      cancelAnimationFrame(raf);
      beforeUnload();
      controller.dispose();
      chunks.dispose();
      terrainMaterial.dispose();
      brushFill.geometry.dispose();
      brushFill.material.dispose();
      brushWire.geometry.dispose();
      brushWire.material.dispose();
      characterModel.traverse((child) => {
        child.geometry?.dispose?.();
        child.material?.dispose?.();
      });
      renderer.dispose();
      renderer.domElement.remove();
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', mouseMove);
      window.removeEventListener('pointerlockchange', pointerLockChange);
      window.removeEventListener('beforeunload', beforeUnload);
      renderer.domElement.removeEventListener('pointerdown', pointerDown);
      renderer.domElement.removeEventListener('pointermove', pointerMove);
      renderer.domElement.removeEventListener('pointerleave', pointerLeave);
      renderer.domElement.removeEventListener('wheel', wheel);
    };
  });
</script>

<div class="terrain-shell">
  <div bind:this={viewport} class="viewport"></div>
  <div class="hud">
    <h1>Scalar Mine</h1>
    <p>Capsule animal controller, scalar-field terrain collision, global dig edits, dirty remeshed chunks.</p>
    <p>Click to capture. WASD moves, Space jumps, Shift sprints, wheel changes brush, Shift+wheel zooms, left click digs.</p>
    <div class="stats">
      <div class="stat"><strong>{chunkCount}</strong><span>chunks</span></div>
      <div class="stat"><strong>{queueCount}</strong><span>remesh queue</span></div>
      <div class="stat"><strong>{brushRadius.toFixed(1)}</strong><span>brush</span></div>
    </div>
    <p>{lockState} / {groundedState}</p>
  </div>
  <div class="crosshair"></div>
</div>
