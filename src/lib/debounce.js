// רענון אחד אחרי רצף שינויים. בלי זה, ייבוא של אלפי עסקאות מפעיל אלפי טעינות של המסך
export function debounced(fn, ms = 800) {
  let t;
  const run = () => { clearTimeout(t); t = setTimeout(fn, ms); };
  run.cancel = () => clearTimeout(t);
  return run;
}
