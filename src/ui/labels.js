/**
 * Name tags that follow the planets. Without them a first-time visitor has no
 * way to know that a small sphere is a project, or which one.
 */
import * as THREE from "three";

const GAP_PX = 6;

export function initPlanetLabels({ camera, items, getTitle, onSelect }) {
  const layer = document.createElement("div");
  layer.id = "planet-labels";
  document.body.appendChild(layer);

  const labels = items.map(({ id, mesh, radius }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "planet-label";
    button.dataset.target = id;
    // The catalogue is the keyboard route to the same projects; ten moving
    // tab stops would only get in the way of it.
    button.tabIndex = -1;
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      onSelect(id);
    });
    layer.appendChild(button);
    return { id, mesh, radius, button };
  });

  function refreshText() {
    for (const label of labels) {
      label.button.textContent = getTitle(label.id);
    }
    // A longer name must not stick out of the viewport until the next frame.
    update();
  }

  const world = new THREE.Vector3();
  const below = new THREE.Vector3();

  /** First free position: under the planet, then beside or further down. */
  function findSlot(anchorX, anchorY, w, h, placed) {
    const { innerWidth: width, innerHeight: height } = window;
    const offsets = [
      [-w / 2, 0],
      [-w / 2, -h - GAP_PX * 6],
      [-w / 2, h + 2],
      [GAP_PX * 2, -h / 2],
      [-w - GAP_PX * 2, -h / 2],
    ];
    for (const [dx, dy] of offsets) {
      const x = anchorX + dx;
      const y = anchorY + dy;
      const inside = x >= 0 && y >= 0 && x + w <= width && y + h <= height;
      const free = placed.every(
        (other) =>
          x >= other.x + other.width ||
          x + w <= other.x ||
          y >= other.y + other.height ||
          y + h <= other.y,
      );
      if (inside && free) return { x, y };
    }
    return null;
  }

  function update() {
    const { innerWidth: width, innerHeight: height } = window;
    const placed = [];

    // Nearest first, so that when two tags collide the front one stays.
    const ordered = labels
      .map((label) => {
        label.mesh.getWorldPosition(world);
        return { label, distance: camera.position.distanceTo(world) };
      })
      .sort((a, b) => a.distance - b.distance);

    for (const { label } of ordered) {
      label.mesh.getWorldPosition(world);
      below.copy(world);
      below.y -= label.radius;
      below.project(camera);

      // Read every frame: a cached size goes stale when the web font arrives.
      // Only transform and visibility are written, so this forces no reflow.
      const { offsetWidth: w, offsetHeight: h } = label.button;

      const anchorX = ((below.x + 1) / 2) * width;
      const anchorY = ((1 - below.y) / 2) * height + GAP_PX;
      // A size of zero means the layer is not displayed. Positioning against
      // it would leave the tag wherever that guess put it once it reappears.
      const slot =
        w && below.z <= 1 ? findSlot(anchorX, anchorY, w, h, placed) : null;
      label.button.classList.toggle("is-hidden", !slot);
      if (!slot) continue;

      const { x, y } = slot;
      placed.push({ x, y, width: w, height: h });
      // `translate`, not `transform`: the shared button rules animate and
      // override `transform`, which made the tags lag and jump when pressed.
      label.button.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
    }
  }

  refreshText();
  return { update, refreshText, dispose: () => layer.remove() };
}
