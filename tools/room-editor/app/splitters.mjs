// Draggable dividers between the plan and the side column, and between the properties and the
// 3D preview. Sizes are kept in localStorage; a double-click puts one back.

const MIN = 160;

// splitter: the divider; target: the element it sizes; axis: 'x' (width, the divider on its
// left) or 'y' (height, the divider above it); key: where the size is kept
function makeSplitter(splitter, target, axis, key, room) {
  const property = axis === 'x' ? 'width' : 'height';
  const initial = target.style[property];
  const apply = (size) => {
    target.style[property] = `${Math.round(Math.max(MIN, Math.min(room() - MIN, size)))}px`;
  };
  const saved = Number(localStorage.getItem(key));
  if (saved > 0) {
    apply(saved);
  }
  splitter.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) {
      return;
    }
    e.preventDefault();
    splitter.setPointerCapture(e.pointerId);
    splitter.classList.add('dragging');
    document.body.classList.add('resizing', axis === 'x' ? 'col' : 'row');
    const start = axis === 'x' ? e.clientX : e.clientY;
    const startSize = target.getBoundingClientRect()[property];
    const move = (ev) => {
      // the target is after the divider, so dragging toward it shrinks it
      apply(startSize - ((axis === 'x' ? ev.clientX : ev.clientY) - start));
    };
    const up = () => {
      splitter.releasePointerCapture(e.pointerId);
      splitter.classList.remove('dragging');
      document.body.classList.remove('resizing', 'col', 'row');
      splitter.removeEventListener('pointermove', move);
      splitter.removeEventListener('pointerup', up);
      splitter.removeEventListener('pointercancel', up);
      localStorage.setItem(key, String(target.getBoundingClientRect()[property]));
    };
    splitter.addEventListener('pointermove', move);
    splitter.addEventListener('pointerup', up);
    splitter.addEventListener('pointercancel', up);
  });
  splitter.addEventListener('dblclick', () => {
    target.style[property] = initial;
    localStorage.removeItem(key);
  });
  // keep it inside the window when the window shrinks
  window.addEventListener('resize', () => {
    if (target.style[property]) {
      apply(target.getBoundingClientRect()[property]);
    }
  });
}

export function setupSplitters() {
  const main = document.querySelector('main');
  const side = document.getElementById('side');
  makeSplitter(document.getElementById('side-splitter'), side, 'x', 'roomEditor.sideWidth', () => main.getBoundingClientRect().width);
  makeSplitter(document.getElementById('preview-splitter'), document.getElementById('preview-pane'), 'y', 'roomEditor.previewHeight', () => side.getBoundingClientRect().height);
}
