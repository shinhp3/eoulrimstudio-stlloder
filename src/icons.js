const paths = {
  slice: 'm3 9 9-5 9 5v7l-9 5-9-5zM3 9l9 5 9-5M12 14v7M2 13l3 1.7m3 1.6 3 1.6m3-1 3-1.6m3-1.6 2-1.1',
  compare: 'M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  download: 'M12 3v13m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  book: 'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
  cube: 'm12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  close: 'm6 6 12 12M18 6 6 18',
  expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  scan: 'M3 8V5q0-2 2-2h3m8 0h3q2 0 2 2v3m0 8v3q0 2-2 2h-3m-8 0H5q-2 0-2-2v-3M2 12h20M8 9l4-2 4 2m-8 6 4 2 4-2',
  layers: 'm2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  sliders: 'M3 7h3m4 0h11M3 17h11m4 0h3M6 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0m8 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  info: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 11v5m0-9v.5',
  target: 'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 2v4m0 12v4M2 12h4m12 0h4M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  down: 'm6 9 6 6 6-6',
  printer: 'M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zm11-3h1',
  clock: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M12 6v6l4 2',
  spool: 'M2 12a7 9 0 1 0 14 0 7 9 0 1 0-14 0M9 3h6a7 9 0 1 1 0 18H9m-2-9a2 3 0 1 0 4 0 2 3 0 1 0-4 0m8 9h7',
  mouse: 'M5 10a7 7 0 0 1 14 0v5a7 7 0 0 1-14 0zM12 7v4',
  shield: 'M12 2q5 3 9 3 1 13-9 17Q2 18 3 5q4 0 9-3zm-4 10 3 3 5-6',
}
for (const el of document.querySelectorAll('[data-icon]')) {
  el.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + paths[el.dataset.icon] + '"/></svg>'
}
