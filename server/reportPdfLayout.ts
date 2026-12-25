/** Consultant-report look for the print document, plus removal of empty content. */

/** The website's four waves; on indigo each colour gets a white trace. */
export function brandLogo(size: number, outlined = false): string {
  const centers = outlined ? [5, 11.6, 18.2, 24.8] : [5, 10, 15, 20];
  const colors = ['#2b3a9e', '#f3b31f', '#2f7d3f', '#d13b26'];
  const wave = (y: number) => `M1.5 ${y} q2.625 -2.4 5.25 0 t5.25 0 t5.25 0 t5.25 0`;
  const stroke = (color: string, width: number) => centers
    .map((y, i) => `<path d="${wave(y)}" stroke="${color || colors[i]}" stroke-width="${width}"/>`).join('');
  return `<svg width="${size}" height="${outlined ? size * 1.25 : size}" viewBox="0 0 24 ${outlined ? 30 : 24}" fill="none" stroke-linecap="round" style="overflow:visible">${outlined ? stroke('#fff', 3.6) : ''}${stroke('', 2)}</svg>`;
}

/**
 * Runs inside the render page. A printed report shows only what we have: drop
 * blank cells, unavailable notes and the headings or sections left empty by
 * them, then number what remains. A string so the dev transpiler cannot inject
 * helpers that do not exist in the browser.
 */
export const PRUNE_EMPTY_SCRIPT = `(() => {
  const blank = ['', '—', 'Unavailable', 'Not available', 'Not returned by Cook County Treasurer'];
  document.querySelectorAll('.cell').forEach((cell) => {
    const value = cell.querySelector('.cv');
    if (value && blank.includes(value.textContent.trim())) cell.remove();
  });
  document.querySelectorAll('.unavail').forEach((note) => note.remove());
  document.querySelectorAll('table.dt').forEach((table) => {
    const empty = (cell) => !cell || blank.includes(cell.textContent.trim());
    table.querySelectorAll('tbody tr').forEach((row) => { if ([...row.children].slice(1).every(empty)) row.remove(); });
    const rows = [...table.querySelectorAll('tbody tr')];
    if (!rows.length) return table.remove();
    for (let i = table.querySelectorAll('thead th').length - 1; i > 0; i--) {
      if (rows.every((row) => empty(row.children[i]))) table.querySelectorAll('tr').forEach((row) => row.children[i] && row.children[i].remove());
    }
  });
  document.querySelectorAll('.grid3').forEach((grid) => { if (!grid.children.length) grid.remove(); });
  document.querySelectorAll('[data-needs-grid]').forEach((note) => {
    if (!note.previousElementSibling || !note.previousElementSibling.classList.contains('grid3')) note.remove();
  });
  [...document.querySelectorAll('.sub-h')].reverse().forEach((heading) => {
    const next = heading.nextElementSibling;
    if (!next || next.classList.contains('sub-h')) heading.remove();
  });
  document.querySelectorAll('section[data-title]').forEach((section) => {
    const content = [...section.children].filter((el) => !el.classList.contains('sec-h'));
    if (!content.length) section.remove();
  });
  const list = document.querySelector('.toc-list');
  document.querySelectorAll('section[data-title]').forEach((section, index) => {
    const number = section.querySelector('.sec-no');
    if (number) number.textContent = String(index + 1).padStart(2, '0');
    const item = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = section.getAttribute('data-title');
    item.appendChild(label);
    list && list.appendChild(item);
  });
})()`;
