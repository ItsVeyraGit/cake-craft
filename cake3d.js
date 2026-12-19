(() => {
  const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
  function selectTab(selected) {
    for (const tab of tabs) {
      const active = tab === selected;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
    }
  }
  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (event) => {
      const target = {
        ArrowLeft: tabs[(index - 1 + tabs.length) % tabs.length],
        ArrowRight: tabs[(index + 1) % tabs.length],
        Home: tabs[0],
        End: tabs[tabs.length - 1],
      }[event.key];
      if (!target) return;
      event.preventDefault();
      selectTab(target);
      target.focus();
    });
  }

  const canvas = document.getElementById('cake3d');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch {
    canvas.hidden = true;
    document.getElementById('preview-error').hidden = false;
    document.getElementById('preview-hint').hidden = true;
    for (const control of document.querySelectorAll('.workspace select, .workspace button:not([role="tab"])')) {
      control.disabled = true;
    }
    return;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 40);
  const cake = new THREE.Group();
  const layers = new THREE.Group();
  const decorations = new THREE.Group();
  const platter = new THREE.Mesh(
    new THREE.CylinderGeometry(2.16, 2.06, 0.13, 64),
    new THREE.MeshPhongMaterial({ color: 0xfffaf0, shininess: 25 }),
  );
  platter.position.y = -0.07;
  cake.add(platter, layers, decorations);
  scene.add(cake, new THREE.AmbientLight(0xfff8ee, 0.78));
  const mainLight = new THREE.DirectionalLight(0xfff7f0, 0.86);
  mainLight.position.set(4, 8, 6);
  scene.add(mainLight);
  const fillLight = new THREE.DirectionalLight(0xfde5ec, 0.35);
  fillLight.position.set(-5, 2, -3);
  scene.add(fillLight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));

  const shape = document.getElementById('cake-shape-select');
  const flavor = document.getElementById('cake-flavor-select');
  const tiers = document.getElementById('cake-tiers-select');
  const size = document.getElementById('cake-size-select');
  const frostingColor = document.getElementById('frosting-color-select');
  const fillingColor = document.getElementById('filling-color-select');
  const dripStyle = document.getElementById('drip-style-select');
  const borderStyle = document.getElementById('border-style-select');
  const sprinkleColor = document.getElementById('sprinkle-color-select');
  const decorationType = document.getElementById('decoration-type-select');
  const decorationColor = document.getElementById('decoration-color-select');
  const sprinkleButton = document.getElementById('sprinkles-toggle-btn');
  const addButton = document.getElementById('strawberry-draggable');
  const removeButton = document.getElementById('delete-strawberry-btn');
  const lockButton = document.getElementById('lock-view-btn');
  const undoButton = document.getElementById('undo-btn');
  const redoButton = document.getElementById('redo-btn');
  const hint = document.getElementById('preview-hint');
  const sizeLabel = document.getElementById('cake-size-display');
  const savedLabel = document.getElementById('save-status');
  const selectionLabel = document.getElementById('selection-label');
  const duplicateButton = document.getElementById('duplicate-decoration-btn');
  const transformInputs = {
    x: document.getElementById('decoration-x-input'),
    z: document.getElementById('decoration-z-input'),
    rotation: document.getElementById('decoration-rotation-input'),
    scale: document.getElementById('decoration-scale-input'),
  };
  const selections = { shape, flavor, tiers, size, frostingColor, fillingColor, dripStyle, borderStyle, sprinkleColor, decorationType, decorationColor };
  const flavors = { vanilla: 0xf3dcaa, chocolate: 0x8b5c2a, strawberry: 0xffb7c8, blueberry: 0x96badc };
  const sizeScales = { small: 0.85, medium: 1, large: 1.14, custom: 1 };
  const sprinkleColors = [0xff69b4, 0x6ec6ff, 0xfff176, 0x81c784, 0xff8a65, 0xba68c8];
  const raycaster = new THREE.Raycaster();
  const up = new THREE.Vector3(0, 1, 0);
  const pointer = new THREE.Vector2();
  const tierMeshes = [];
  const touch = window.matchMedia('(pointer: coarse)');
  const startDistance = 7.5;
  let distance = startDistance;
  let sprinklesOn = false;
  let mode = '';
  let locked = false;
  let selectedDecoration = null;
  let history = [];
  let historyIndex = -1;
  let applyingHistory = false;
  let gesture;

  function render() {
    camera.position.set(0, 2.4, distance);
    camera.lookAt(0, 0.58, 0);
    renderer.render(scene, camera);
  }

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    render();
  }

  function dispose(mesh) {
    mesh.removeFromParent();
    mesh.traverse((child) => {
      if (!child.isMesh) return;
      child.geometry.dispose();
      child.material.dispose();
    });
  }

  function rebuildCake() {
    for (const child of [...layers.children]) dispose(child);
    tierMeshes.length = 0;
    let bottom = 0;
    for (let tier = 0; tier < Number(tiers.value); tier += 1) {
      const radius = [2, 1.4, 0.9][tier];
      const height = [0.7, 0.6, 0.5][tier];
      const square = shape.value === 'square';
      const edge = radius * 1.6;
      const geometry = square
        ? new THREE.BoxGeometry(edge, height, edge)
        : new THREE.CylinderGeometry(radius, radius, height, 64);
      const mesh = new THREE.Mesh(geometry, new THREE.MeshPhongMaterial({ color: flavors[flavor.value], shininess: 52 }));
      mesh.position.y = bottom + height / 2;
      tierMeshes.push(mesh);
      layers.add(mesh);

      const topY = bottom + height + 0.015;
      const icing = new THREE.Mesh(
        square ? new THREE.BoxGeometry(edge + 0.035, 0.055, edge + 0.035) : new THREE.CylinderGeometry(radius + 0.025, radius + 0.025, 0.055, 64),
        new THREE.MeshPhongMaterial({ color: frostingColor.value, shininess: 38 }),
      );
      icing.position.y = topY;
      layers.add(icing);

      if (tier > 0) {
        const filling = new THREE.Mesh(
          square ? new THREE.BoxGeometry(edge + 0.02, 0.085, edge + 0.02) : new THREE.CylinderGeometry(radius + 0.018, radius + 0.018, 0.085, 64),
          new THREE.MeshPhongMaterial({ color: fillingColor.value, shininess: 32 }),
        );
        filling.position.y = bottom + 0.035;
        layers.add(filling);
      }

      const perimeter = [];
      if (square) {
        for (let step = 0; step < 32; step += 1) {
          const side = Math.floor(step / 8);
          const progress = (step % 8) / 8;
          const half = edge / 2;
          perimeter.push([
            side === 0 ? -half + progress * edge : side === 1 ? half : side === 2 ? half - progress * edge : -half,
            side === 0 ? -half : side === 1 ? -half + progress * edge : side === 2 ? half : half - progress * edge,
          ]);
        }
      } else {
        for (let step = 0; step < 32; step += 1) {
          const angle = (step / 32) * Math.PI * 2;
          perimeter.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
        }
      }

      if (dripStyle.value !== 'none') {
        for (let index = 0; index < perimeter.length; index += 2) {
          const [x, z] = perimeter[index];
          const dripHeight = dripStyle.value === 'long' ? 0.28 + (index % 3) * 0.035 : 0.13 + (index % 3) * 0.018;
          const drip = new THREE.Mesh(
            new THREE.SphereGeometry(0.073, 10, 8),
            new THREE.MeshPhongMaterial({ color: frostingColor.value, shininess: 38 }),
          );
          drip.scale.set(0.72, dripHeight / 0.146, 0.72);
          drip.position.set(x * (square ? 1 : 1.015), topY - 0.025 - dripHeight / 2, z * (square ? 1 : 1.015));
          layers.add(drip);
        }
      }

      if (borderStyle.value !== 'none') {
        if (borderStyle.value === 'pearls') {
          for (let index = 0; index < perimeter.length; index += 1) {
            const [x, z] = perimeter[index];
            const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), new THREE.MeshPhongMaterial({ color: frostingColor.value, shininess: 45 }));
            pearl.position.set(x * (square ? 1 : 1.02), topY + 0.025, z * (square ? 1 : 1.02));
            layers.add(pearl);
          }
        } else {
          if (square) {
            const side = edge * 0.82;
            for (let edgeIndex = 0; edgeIndex < 4; edgeIndex += 1) {
              const border = new THREE.Mesh(new THREE.BoxGeometry(side, 0.075, 0.075), new THREE.MeshPhongMaterial({ color: frostingColor.value, shininess: 46 }));
              border.rotation.y = (edgeIndex % 2) * Math.PI / 2;
              border.position.set(
                edgeIndex === 0 ? 0 : edgeIndex === 1 ? edge / 2 : edgeIndex === 2 ? 0 : -edge / 2,
                topY + 0.03,
                edgeIndex === 0 ? -edge / 2 : edgeIndex === 1 ? 0 : edgeIndex === 2 ? edge / 2 : 0,
              );
              layers.add(border);
            }
          } else {
            const border = new THREE.Mesh(
              new THREE.TorusGeometry(radius * 0.96, 0.045, 8, 64),
              new THREE.MeshPhongMaterial({ color: frostingColor.value, shininess: 46 }),
            );
            border.rotation.x = Math.PI / 2;
            border.position.y = topY + 0.03;
            layers.add(border);
          }
        }
      }

      bottom += height - 0.05;
      if (!sprinklesOn) continue;
      for (let count = 0; count < 35; count += 1) {
        const angle = Math.random() * Math.PI * 2;
        const offset = Math.sqrt(Math.random()) * radius * 0.9;
        const color = sprinkleColor.value === 'multi'
          ? sprinkleColors[Math.floor(Math.random() * sprinkleColors.length)]
          : sprinkleColor.value;
        const sprinkle = new THREE.Mesh(new THREE.SphereGeometry(0.039, 6, 6), new THREE.MeshPhongMaterial({ color }));
        sprinkle.position.set(
          square ? (Math.random() - 0.5) * edge * 0.88 : Math.cos(angle) * offset,
          mesh.position.y + height / 2 + 0.01,
          square ? (Math.random() - 0.5) * edge * 0.88 : Math.sin(angle) * offset,
        );
        layers.add(sprinkle);
      }
    }
    cake.scale.setScalar(sizeScales[size.value]);
    sizeLabel.textContent = size.selectedOptions[0].textContent;
    sprinkleButton.textContent = sprinklesOn ? 'Remove sprinkles' : 'Add sprinkles';
    sprinkleButton.setAttribute('aria-pressed', String(sprinklesOn));
    render();
  }

  function createStrawberryMesh(color = decorationColor.value) {
    // Stylized strawberry: elongated red, green leaves, yellow seeds
    const group = new THREE.Group();
    // Berry body (elongated)
    const berryGeo = new THREE.SphereGeometry(0.16, 24, 24);
    berryGeo.scale(1, 1.25, 1);
    const berryMat = new THREE.MeshPhongMaterial({ color, shininess: 80 });
    const berry = new THREE.Mesh(berryGeo, berryMat);
    berry.position.y = 0;
    group.add(berry);
    // Multiple leaves (cones)
    for (let i = 0; i < 5; i++) {
      const leafGeo = new THREE.ConeGeometry(0.07, 0.13, 8);
      const leafMat = new THREE.MeshPhongMaterial({ color: 0x3cb371, shininess: 60 });
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      leaf.position.y = 0.19;
      leaf.rotation.x = Math.PI;
      leaf.rotation.y = (i / 5) * Math.PI * 2;
      group.add(leaf);
    }
    // Seeds (yellow dots)
    for (let i = 0; i < 18; i++) {
      const theta = (i / 18) * Math.PI * 2;
      const phi = Math.PI/2 + (Math.random()-0.5)*0.7; // band around middle
      const x = 0.13 * Math.sin(phi) * Math.cos(theta);
      const y = 0.13 * Math.cos(phi);
      const z = 0.13 * Math.sin(phi) * Math.sin(theta);
      const seedGeo = new THREE.SphereGeometry(0.012, 6, 6);
      const seedMat = new THREE.MeshPhongMaterial({ color: 0xfff176 });
      const seed = new THREE.Mesh(seedGeo, seedMat);
      seed.position.set(x, y, z);
      group.add(seed);
    }
    group.userData.kind = 'strawberry';
    group.userData.color = color;
    return group;
  }

  function createDecorationMesh(kind = decorationType.value, color = decorationColor.value) {
    if (kind === 'strawberry') return createStrawberryMesh(color);
    const group = new THREE.Group();
    const material = new THREE.MeshPhongMaterial({ color, shininess: 55 });
    if (kind === 'candle') {
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.38, 12), material);
      candle.position.y = 0.22;
      group.add(candle);
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), new THREE.MeshPhongMaterial({ color: 0xffb52e, emissive: 0x7a3100 }));
      flame.scale.set(0.72, 1.35, 0.72);
      flame.position.y = 0.46;
      group.add(flame);
    } else if (kind === 'flower') {
      for (let petal = 0; petal < 6; petal += 1) {
        const angle = (petal / 6) * Math.PI * 2;
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), material.clone());
        mesh.scale.set(1, 0.68, 0.8);
        mesh.position.set(Math.cos(angle) * 0.11, 0.07, Math.sin(angle) * 0.11);
        group.add(mesh);
      }
      const center = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), new THREE.MeshPhongMaterial({ color: 0xf5d774, shininess: 50 }));
      center.position.y = 0.09;
      group.add(center);
    } else if (kind === 'chocolate') {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.2), material);
      bar.position.y = 0.07;
      group.add(bar);
      for (const x of [-0.07, 0.07]) {
        const segment = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.2), new THREE.MeshPhongMaterial({ color: 0x583322 }));
        segment.position.set(x, 0.135, 0);
        group.add(segment);
      }
    } else {
      const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 14), material);
      fruit.position.y = 0.12;
      group.add(fruit);
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.1, 8), new THREE.MeshPhongMaterial({ color: 0x4d8b50 }));
      leaf.position.y = 0.26;
      group.add(leaf);
    }
    group.userData.kind = kind;
    group.userData.color = color;
    return group;
  }

  function captureDesign() {
    const design = Object.fromEntries(Object.entries(selections).map(([key, select]) => [key, select.value]));
    design.sprinklesOn = sprinklesOn;
    design.decorations = decorations.children.map((item) => ({
      kind: item.userData.kind || 'strawberry',
      color: item.userData.color || '#ff4b6e',
      pos: item.position.toArray(),
      quat: item.quaternion.toArray(),
      scale: item.scale.toArray(),
      rotation: item.userData.rotationDegrees || 0,
    }));
    return design;
  }

  function updateHistoryButtons() {
    undoButton.disabled = historyIndex <= 0;
    redoButton.disabled = historyIndex < 0 || historyIndex >= history.length - 1;
  }

  function save() {
    const design = captureDesign();
    if (!applyingHistory) {
      const serialized = JSON.stringify(design);
      if (JSON.stringify(history[historyIndex]) !== serialized) {
        history = history.slice(0, historyIndex + 1);
        history.push(JSON.parse(serialized));
        if (history.length > 60) history.shift();
        historyIndex = history.length - 1;
      }
      updateHistoryButtons();
    }
    try {
      localStorage.setItem('cakecraft-design', JSON.stringify(design));
      savedLabel.hidden = false;
    } catch {
      savedLabel.hidden = true;
    }
  }

  function applyDesign(design) {
    if (!design || typeof design !== 'object') return;
    for (const [key, select] of Object.entries(selections)) {
      if (Array.from(select.options).some((option) => option.value === design[key])) select.value = design[key];
    }
    sprinklesOn = Boolean(design.sprinklesOn);
    for (const child of [...decorations.children]) dispose(child);
    const storedDecorations = Array.isArray(design.decorations)
      ? design.decorations
      : (Array.isArray(design.strawberries) ? design.strawberries.map((item) => ({ ...item, kind: 'strawberry', color: '#ff4b6e' })) : []);
    for (const data of storedDecorations) {
      if (!data || !Array.isArray(data.pos) || data.pos.length !== 3 || !data.pos.every(Number.isFinite)
        || !Array.isArray(data.quat) || data.quat.length !== 4 || !data.quat.every(Number.isFinite)) continue;
      const item = createDecorationMesh(data.kind, data.color);
      item.position.fromArray(data.pos);
      item.quaternion.fromArray(data.quat).normalize();
      item.userData.rotationDegrees = Number.isFinite(data.rotation) ? data.rotation : 0;
      item.userData.normal = up.clone().applyQuaternion(item.quaternion).normalize();
      if (Array.isArray(data.scale) && data.scale.length === 3 && data.scale.every(Number.isFinite)) item.scale.fromArray(data.scale);
      decorations.add(item);
    }
    selectedDecoration = null;
    rebuildCake();
    updateSelectionTools();
    updateTools('');
    render();
  }

  function restore() {
    let design;
    try { design = JSON.parse(localStorage.getItem('cakecraft-design')); } catch { return; }
    if (!design || typeof design !== 'object') return;
    savedLabel.hidden = false;
    applyDesign(design);
  }

  function updateTools(nextMode = mode) {
    mode = nextMode;
    addButton.setAttribute('aria-pressed', String(mode === 'place'));
    removeButton.setAttribute('aria-pressed', String(mode === 'remove'));
    removeButton.disabled = decorations.children.length === 0;
    lockButton.setAttribute('aria-pressed', String(locked));
    lockButton.textContent = locked ? 'Unlock view' : 'Lock view';
    canvas.dataset.locked = String(locked);
    if (mode) canvas.dataset.mode = mode;
    else delete canvas.dataset.mode;
    hint.textContent = {
      place: `Tap or click a cake tier to place a ${decorationType.selectedOptions[0].textContent.toLowerCase()}.`,
      remove: 'Tap or click a decoration to remove it.',
    }[mode] || (locked ? 'View locked.' : touch.matches ? 'Drag to rotate.' : 'Drag to rotate. Scroll to zoom.');
  }

  function resetView() {
    distance = startDistance;
    cake.rotation.set(0, 0, 0);
    render();
  }

  function pointAt(event) {
    const bounds = canvas.getBoundingClientRect();
    pointer.set((event.clientX - bounds.left) / bounds.width * 2 - 1, 1 - (event.clientY - bounds.top) / bounds.height * 2);
    raycaster.setFromCamera(pointer, camera);
  }

  function decorationAtPointer() {
    const hit = raycaster.intersectObjects(decorations.children, true)[0];
    if (!hit) return null;
    let item = hit.object;
    while (item.parent !== decorations) item = item.parent;
    return item;
  }

  function setDecorationPosition(item, hit) {
    const worldNormal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    const localPoint = cake.worldToLocal(hit.point.clone());
    const localNormal = cake.worldToLocal(hit.point.clone().add(worldNormal)).sub(localPoint).normalize();
    item.position.copy(localPoint).addScaledVector(localNormal, item.userData.kind === 'candle' ? 0.04 : 0.12);
    item.userData.normal = localNormal;
    const alignment = new THREE.Quaternion().setFromUnitVectors(up, item.userData.normal);
    const spin = new THREE.Quaternion().setFromAxisAngle(up, THREE.MathUtils.degToRad(item.userData.rotationDegrees || 0));
    item.quaternion.copy(alignment).multiply(spin);
  }

  function updateSelectionTools() {
    const selected = Boolean(selectedDecoration);
    selectionLabel.textContent = selected ? `${selectedDecoration.userData.kind[0].toUpperCase()}${selectedDecoration.userData.kind.slice(1)} selected` : 'No decoration selected';
    duplicateButton.disabled = !selected;
    for (const input of Object.values(transformInputs)) input.disabled = !selected;
    if (!selected) {
      transformInputs.x.value = '0';
      transformInputs.z.value = '0';
      transformInputs.rotation.value = '0';
      transformInputs.scale.value = '100';
      return;
    }
    transformInputs.x.value = String(Math.round(selectedDecoration.position.x / 1.6 * 100));
    transformInputs.z.value = String(Math.round(selectedDecoration.position.z / 1.6 * 100));
    transformInputs.rotation.value = String(Math.round(selectedDecoration.userData.rotationDegrees || 0));
    transformInputs.scale.value = String(Math.round(selectedDecoration.scale.x * 100));
  }

  function editDecoration(event) {
    pointAt(event);
    if (mode === 'place') {
      const hit = raycaster.intersectObjects(tierMeshes)[0];
      if (!hit) return;
      const item = createDecorationMesh();
      setDecorationPosition(item, hit);
      decorations.add(item);
      selectedDecoration = item;
      updateTools('');
      updateSelectionTools();
    } else {
      const item = decorationAtPointer();
      if (!item) return;
      dispose(item);
      if (selectedDecoration === item) selectedDecoration = null;
      updateTools(decorations.children.length ? 'remove' : '');
      updateSelectionTools();
    }
    save();
    render();
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || gesture) return;
    pointAt(event);
    const item = mode ? null : decorationAtPointer();
    selectedDecoration = item;
    updateSelectionTools();
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, item };
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    gesture.moved = true;
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    if (mode) return;
    if (gesture.item) {
      pointAt(event);
      const hit = raycaster.intersectObjects(tierMeshes)[0];
      if (hit) {
        setDecorationPosition(gesture.item, hit);
        updateSelectionTools();
      }
    } else if (!locked) {
      cake.rotation.y += dx * 0.01;
      cake.rotation.x = THREE.MathUtils.clamp(cake.rotation.x + dy * 0.01, -0.28, 0.5);
    }
    render();
  });

  function endGesture(event) {
    if (!gesture || gesture.id !== event.pointerId) return;
    if (event.type === 'pointerup' && !gesture.moved && mode) editDecoration(event);
    if (gesture.item && gesture.moved) save();
    gesture = undefined;
  }
  canvas.addEventListener('pointerup', endGesture);
  canvas.addEventListener('pointercancel', endGesture);
  canvas.addEventListener('lostpointercapture', endGesture);

  canvas.addEventListener('wheel', (event) => {
    if (locked) return;
    event.preventDefault();
    distance = THREE.MathUtils.clamp(distance + event.deltaY * 0.007, 5.5, 15);
    render();
  }, { passive: false });
  canvas.addEventListener('keydown', (event) => {
    if (locked) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      cake.rotation.y += event.key === 'ArrowLeft' ? -0.16 : 0.16;
      render();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && mode) updateTools('');
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    if (event.key.toLowerCase() === 'z') {
      event.preventDefault();
      event.shiftKey ? redo() : undo();
    } else if (event.key.toLowerCase() === 'y') {
      event.preventDefault();
      redo();
    }
  });

  for (const select of Object.values(selections)) {
    select.addEventListener('change', () => {
      rebuildCake();
      if (select === decorationType || select === decorationColor) updateTools();
      save();
    });
  }
  sprinkleButton.addEventListener('click', () => {
    sprinklesOn = !sprinklesOn;
    rebuildCake();
    save();
  });
  addButton.addEventListener('click', () => updateTools(mode === 'place' ? '' : 'place'));
  removeButton.addEventListener('click', () => {
    if (selectedDecoration) {
      dispose(selectedDecoration);
      selectedDecoration = null;
      updateSelectionTools();
      updateTools('');
      save();
      render();
      return;
    }
    updateTools(mode === 'remove' ? '' : 'remove');
  });
  duplicateButton.addEventListener('click', () => {
    if (!selectedDecoration) return;
    const copy = createDecorationMesh(selectedDecoration.userData.kind, selectedDecoration.userData.color);
    copy.position.copy(selectedDecoration.position).add(new THREE.Vector3(0.18, 0, 0.12));
    copy.quaternion.copy(selectedDecoration.quaternion);
    copy.scale.copy(selectedDecoration.scale);
    copy.userData.rotationDegrees = selectedDecoration.userData.rotationDegrees || 0;
    copy.userData.normal = selectedDecoration.userData.normal?.clone() || up.clone();
    decorations.add(copy);
    selectedDecoration = copy;
    updateSelectionTools();
    updateTools('');
    save();
    render();
  });
  for (const [axis, input] of Object.entries(transformInputs)) {
    input.addEventListener('input', () => {
      if (!selectedDecoration) return;
      if (axis === 'x' || axis === 'z') selectedDecoration.position[axis] = Number(input.value) / 100 * 1.6;
      if (axis === 'rotation') {
        selectedDecoration.userData.rotationDegrees = Number(input.value);
        const normal = selectedDecoration.userData.normal || up;
        selectedDecoration.quaternion.setFromUnitVectors(up, normal);
        selectedDecoration.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(up, THREE.MathUtils.degToRad(Number(input.value))));
      }
      if (axis === 'scale') selectedDecoration.scale.setScalar(Number(input.value) / 100);
      render();
    });
    input.addEventListener('change', save);
  }
  lockButton.addEventListener('click', () => {
    locked = !locked;
    updateTools();
  });
  function undo() {
    if (historyIndex <= 0) return;
    historyIndex -= 1;
    applyingHistory = true;
    applyDesign(history[historyIndex]);
    applyingHistory = false;
    localStorage.setItem('cakecraft-design', JSON.stringify(history[historyIndex]));
    updateHistoryButtons();
  }
  function redo() {
    if (historyIndex >= history.length - 1) return;
    historyIndex += 1;
    applyingHistory = true;
    applyDesign(history[historyIndex]);
    applyingHistory = false;
    localStorage.setItem('cakecraft-design', JSON.stringify(history[historyIndex]));
    updateHistoryButtons();
  }
  undoButton.addEventListener('click', undo);
  redoButton.addEventListener('click', redo);
  document.getElementById('reset-rotation-btn').addEventListener('click', resetView);
  document.getElementById('reset-all-btn').addEventListener('click', () => {
    for (const select of Object.values(selections)) select.selectedIndex = 0;
    for (const item of [...decorations.children]) dispose(item);
    selectedDecoration = null;
    sprinklesOn = false;
    locked = false;
    updateTools('');
    rebuildCake();
    resetView();
    save();
  });

  restore();
  rebuildCake();
  updateTools();
  updateSelectionTools();
  history = [captureDesign()];
  historyIndex = 0;
  updateHistoryButtons();
  resize();
  new ResizeObserver(resize).observe(canvas.parentElement);
})();
