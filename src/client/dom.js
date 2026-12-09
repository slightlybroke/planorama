/**
 * Safe DOM element creation utilities (never uses innerHTML or HTML string interpolation).
 */

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  if (attrs && typeof attrs === 'object') {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'className') node.className = v;
      else if (k === 'text') node.textContent = String(v);
      else if (k === 'dataset' && typeof v === 'object') {
        for (const [dk, dv] of Object.entries(v)) {
          if (dv !== undefined && dv !== null) node.dataset[dk] = String(dv);
        }
      } else if (k.startsWith('on') && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else if (k in node && k !== 'list' && k !== 'form') {
        try {
          node[k] = v;
        } catch {
          node.setAttribute(k, String(v));
        }
      } else {
        node.setAttribute(k, v === true ? '' : String(v));
      }
    }
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    node.append(
      typeof child === 'string' || typeof child === 'number'
        ? document.createTextNode(String(child))
        : child
    );
  }
  return node;
}

export function statusChip(label, tone = 'muted') {
  return el('span', { className: `status-chip chip-${tone}`, text: label });
}

export function openActionDialog({
  title = 'Confirm action',
  message = '',
  confirmLabel = 'Confirm',
  danger = false,
  withInput = false,
  inputLabel = 'Name',
  defaultValue = '',
}) {
  const dialog = document.getElementById('action-dialog');
  const titleEl = document.getElementById('action-dialog-title');
  const msgEl = document.getElementById('action-dialog-message');
  const wrap = document.getElementById('action-dialog-input-wrap');
  const labelEl = document.getElementById('action-dialog-input-label');
  const input = document.getElementById('action-dialog-input');
  const confirmBtn = document.getElementById('action-dialog-confirm');

  titleEl.textContent = title;
  msgEl.textContent = message;
  confirmBtn.textContent = confirmLabel;
  confirmBtn.className = `btn ${danger ? 'btn-danger' : 'btn-primary'}`;

  wrap.hidden = !withInput;
  labelEl.textContent = inputLabel;
  input.value = defaultValue;
  input.required = withInput;

  return new Promise((resolve) => {
    const onClose = () => {
      const result = dialog.returnValue;
      dialog.returnValue = '';
      dialog.removeEventListener('close', onClose);
      if (result === 'confirm') {
        resolve({ confirmed: true, value: input.value.trim() });
      } else {
        resolve({ confirmed: false, value: '' });
      }
    };
    dialog.addEventListener('close', onClose);
    dialog.showModal();
    if (withInput) input.focus();
  });
}
