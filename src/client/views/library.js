import { formatINR } from '../../../shared/money.mjs';
import { el, openActionDialog, statusChip } from '../dom.js';

export function renderLibraryView({
  events,
  activeId,
  busy,
  searchQuery,
  filterMode,
  onSelect,
  onRename,
  onDuplicate,
  onDelete,
}) {
  const list = document.getElementById('library-list');
  const countEl = document.getElementById('library-count');
  if (!list) return;

  const q = (searchQuery || '').trim().toLowerCase();
  const filtered = events.filter((rec) => {
    if (filterMode === 'planned' && !rec.plan) return false;
    if (filterMode === 'draft' && rec.plan) return false;
    if (!q) return true;
    const hay =
      `${rec.event.name || ''} ${rec.event.type || ''} ${rec.event.date || ''} ${rec.event.location || ''}`.toLowerCase();
    return hay.includes(q);
  });

  if (countEl) countEl.textContent = String(events.length);
  list.replaceChildren();

  if (!filtered.length) {
    list.append(
      el(
        'div',
        { className: 'trace-card flex-wrap-gap' },
        el('img', {
          src: '/assets/brand-mark.svg',
          alt: '',
          width: 24,
          height: 24,
          'aria-hidden': 'true',
        }),
        el('p', { className: 'field-hint', text: 'No saved events match this filter.' })
      )
    );
    return;
  }

  for (const rec of filtered) {
    const isActive = rec.id === activeId;
    const label = rec.event.name || rec.event.type || 'Untitled event';
    const metaParts = [
      rec.event.date || 'No date',
      rec.event.guests ? `${rec.event.guests} guests` : null,
      rec.event.budget ? formatINR(rec.event.budget) : null,
    ].filter(Boolean);

    const statusBadge = rec.plan
      ? rec.edited
        ? statusChip('Edited', 'warn')
        : rec.approved
          ? statusChip('Reviewed', 'ok')
          : statusChip('Action needed', 'danger')
      : statusChip('Draft', 'muted');

    const card = el(
      'div',
      { className: `library-item${isActive ? ' is-active' : ''}` },
      el(
        'div',
        { className: 'flex-between-start' },
        el('button', {
          type: 'button',
          className: 'library-item-btn',
          text: label,
          disabled: busy,
          'aria-current': isActive ? 'true' : undefined,
          onClick: () => onSelect(rec.id),
        }),
        statusBadge
      ),
      el('div', {
        className: 'library-item-meta',
        text: `${metaParts.join(' · ') || 'Empty brief'} · Updated ${new Date(rec.updatedAt).toLocaleDateString()}`,
      }),
      el(
        'div',
        { className: 'library-item-actions' },
        el('button', {
          type: 'button',
          text: 'Rename',
          disabled: busy,
          'aria-label': `Rename ${label}`,
          onClick: async () => {
            const res = await openActionDialog({
              title: 'Rename event',
              message: 'Enter a name for this saved event:',
              confirmLabel: 'Save name',
              withInput: true,
              inputLabel: 'Event display name',
              defaultValue: rec.event.name || rec.event.type || '',
            });
            if (res.confirmed && res.value) onRename(rec.id, res.value);
          },
        }),
        el('button', {
          type: 'button',
          text: 'Duplicate',
          disabled: busy,
          'aria-label': `Duplicate ${label}`,
          onClick: () => onDuplicate(rec.id),
        }),
        el('button', {
          type: 'button',
          text: 'Delete',
          disabled: busy,
          'aria-label': `Delete ${label}`,
          onClick: async () => {
            const res = await openActionDialog({
              title: 'Delete saved event?',
              message: `Delete "${label}" from this browser's local storage? This cannot be undone unless you exported JSON.`,
              confirmLabel: 'Delete event',
              danger: true,
            });
            if (res.confirmed) onDelete(rec.id);
          },
        })
      )
    );
    list.append(card);
  }
}
