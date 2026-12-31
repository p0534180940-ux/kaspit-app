import { useState, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useUserIdentity } from '@/lib/userIdentity';
import { saveRule, norm } from '@/lib/categoryRules';
import { EXCLUDED_CATEGORIES } from '@/lib/categories';
import { extractRaw, buildRows, fileHash, findPreviousImport } from '@/lib/importPipeline';
import PreviewRow from '@/components/import/PreviewRow';
import ClarifyPanel from '@/components/import/ClarifyPanel';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FileSpreadsheet, Loader2, Download, CheckCircle2, AlertCircle, Sparkles, Undo2, Copy, Camera } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';

function downloadTemplate() {
  const csv = 'תאריך,תיאור,סכום,אסמכתא\n2026-07-12,קניות ברמי לוי,150,\n2026-07-11,העברת משכורת,8000,\n2026-07-10,חשמל העברת הוראת קבע,320,';
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'תבנית_כספית.csv';
  a.click();
  URL.revokeObjectURL(url);
}

const UI_FLAGS = ['_removed', 'skip', 'review', 'dupNote', 'suspicious', 'needsClarify'];
const PAGE = 50; // הצגת אלפי שורות יחד תוקעת את הטלפון
const money = (n) => Math.round(n).toLocaleString('he-IL');

function Centered({ children }) {
  return <div className="flex flex-col items-center gap-3 py-8">{children}</div>;
}

export default function ExcelImport({ onImported }) {
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState('idle');
  const [rows, setRows] = useState([]);
  const [notes, setNotes] = useState({ summaryDropped: 0, problems: [] });
  const [progress, setProgress] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [error, setError] = useState('');
  const [fileName, setFileName] = useState('');
  const { identity } = useUserIdentity();
  const inputRef = useRef(null);
  const receiptRef = useRef(null);
  const { toast } = useToast();
  const importsStorageKey = `kasplit_imports_${identity || 'anon'}`;
  const [imports, setImports] = useState(() => {
    try { return JSON.parse(localStorage.getItem(importsStorageKey)) || []; } catch { return []; }
  });
  const [deletingId, setDeletingId] = useState(null);

  const updateRow = (index, changes) => setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...changes } : r)));

  const resolveMerchant = (name, category) => {
    setRows((prev) => prev.map((r) => (norm(r.description) === norm(name) && r.category === 'to_clarify' ? { ...r, category, needsClarify: false } : r)));
    saveRule(identity, name, category, 'expense');
  };

  const handleFiles = async (files) => {
    if (!files.length || !identity) return;
    setFileName(files.map((f) => f.name).join(', '));
    setStage('extracting');
    setError('');
    setProgress('');
    setShown(PAGE);
    setOpen(true);
    const all = [];
    const problems = [];
    const hashes = new Set();
    let summaryDropped = 0;
    for (const [i, file] of files.entries()) {
      const label = files.length > 1 ? `קובץ ${i + 1} מתוך ${files.length}` : '';
      setProgress(label);
      try {
        const hash = await fileHash(file);
        if (hashes.has(hash) || (await findPreviousImport(identity, hash))) {
          problems.push(`${file.name}: כבר יובא בעבר ולכן דולג. כדי לייבא אותו מחדש מחקו תחילה את הייבוא הקודם.`);
          continue;
        }
        hashes.add(hash);
        const { receipt, raw, failedPages = [] } = await extractRaw(file, (done, total) =>
          setProgress(`${label ? label + ' · ' : ''}נקראו ${done} מתוך ${total} חלקים`));
        const result = await buildRows(raw, { identity, fileName: file.name, hash, receipt, alsoExisting: all.filter((r) => !r.skip) });
        summaryDropped += result.summaryDropped;
        if (!result.rows.length) problems.push(`${file.name}: לא נמצאו שורות תקינות. ודאו שיש תאריך, תיאור וסכום.`);
        if (failedPages.length) problems.push(`${file.name}: עמודים ${failedPages.join(', ')} לא נקראו, והתנועות שבהם חסרות.`);
        for (const r of result.rows) all.push(r);
      } catch (e) {
        problems.push(`${file.name}: ${e?.message || 'שגיאה בעיבוד הקובץ'}`);
      }
    }
    if (!all.length) {
      setError(problems.join('\n') || 'לא נמצאו עסקאות');
      setStage('error');
      return;
    }
    setNotes({ summaryDropped, problems });
    setRows(all);
    setStage('preview');
  };

  const active = rows.filter((r) => !r._removed && !r.skip);

  const confirmImport = async () => {
    setStage('saving');
    try {
      const toCreate = active.map((r) => {
        const clean = { ...r };
        UI_FLAGS.forEach((k) => delete clean[k]);
        return clean;
      });
      if (!toCreate.length) {
        setError('אין עסקאות לייבוא — כל השורות הוסרו.');
        setStage('error');
        return;
      }
      try {
        for (let i = 0; i < toCreate.length; i += 500) {
          setProgress(`${i} מתוך ${toCreate.length}`);
          await base44.entities.Transaction.bulkCreate(toCreate.slice(i, i + 500));
        }
      } catch (e) {
        // שמירה חלקית מתבטלת, כדי שאפשר יהיה לנסות שוב בלי כפילויות
        for (const h of new Set(toCreate.map((r) => r.file_hash))) {
          await base44.entities.Transaction.deleteMany({ owner_id: identity, file_hash: h }).catch(() => {});
        }
        throw e;
      }
      const byFile = new Map();
      for (const r of toCreate) {
        const f = byFile.get(r.file_hash) || { id: r.file_hash, hash: r.file_hash, fileName: r.source_file, count: 0, date: new Date().toISOString() };
        f.count++;
        byFile.set(r.file_hash, f);
      }
      const updated = [...byFile.values(), ...imports];
      setImports(updated);
      try { localStorage.setItem(importsStorageKey, JSON.stringify(updated)); } catch { /* אחסון מלא: הייבוא עצמו נשמר */ }
      setStage('done');
      if (onImported) onImported();
    } catch (e) {
      setError(e?.message || 'שגיאה בשמירת העסקאות');
      setStage('error');
    }
  };

  const undoImport = async (imp) => {
    if ((!imp?.hash && !imp?.ids?.length) || deletingId) return;
    setDeletingId(imp.id);
    try {
      if (imp.hash) await base44.entities.Transaction.deleteMany({ owner_id: identity, file_hash: imp.hash });
      else {
        for (let i = 0; i < imp.ids.length; i += 100) {
          await base44.entities.Transaction.deleteMany({ id: { $in: imp.ids.slice(i, i + 100) } });
        }
      }
      const updated = imports.filter((i) => i.id !== imp.id);
      localStorage.setItem(importsStorageKey, JSON.stringify(updated));
      setImports(updated);
      toast({ title: 'הייבוא נמחק', description: `${imp.count} עסקאות הוסרו${imp.fileName ? ' (' + imp.fileName + ')' : ''}` });
      if (onImported) onImported();
    } catch (e) {
      toast({ title: 'שגיאה במחיקה', description: e?.message || 'נסה שוב', variant: 'destructive' });
    } finally {
      setDeletingId(null);
    }
  };

  const reset = () => { setStage('idle'); setRows([]); setError(''); setFileName(''); };

  const counted = active.filter((r) => !EXCLUDED_CATEGORIES.includes(r.category));
  const totalExpense = counted.filter((r) => r.type === 'expense').reduce((s, r) => s + r.amount, 0);
  const totalIncome = counted.filter((r) => r.type === 'income').reduce((s, r) => s + r.amount, 0);
  const skipCount = rows.filter((r) => !r._removed && r.skip).length;
  const reviewCount = rows.filter((r) => !r._removed && r.review).length;
  const suspiciousCount = rows.filter((r) => !r._removed && r.suspicious).length;

  const pick = (ref) => (e) => {
    const files = [...(e.target.files || [])];
    if (files.length) handleFiles(files);
    e.target.value = '';
  };

  return (
    <div className="space-y-2">
      <input ref={inputRef} type="file" multiple accept=".xlsx,.xls,.csv,.pdf,.docx" className="hidden" onChange={pick()} />
      <input ref={receiptRef} type="file" accept="image/*" className="hidden" onChange={pick()} />
      <button
        onClick={() => inputRef.current?.click()}
        className="w-full flex items-center justify-center gap-2 h-12 rounded-xl border border-border bg-card text-foreground font-semibold text-sm hover:bg-muted/40 active:scale-[0.98] transition-all"
      >
        <FileSpreadsheet className="w-4 h-4 text-primary" />
        ייבוא מקבצים (אקסל / PDF), גם כמה יחד
      </button>
      <button
        onClick={() => receiptRef.current?.click()}
        className="w-full flex items-center justify-center gap-2 h-12 rounded-xl border border-border bg-card text-foreground font-semibold text-sm hover:bg-muted/40 active:scale-[0.98] transition-all"
      >
        <Camera className="w-4 h-4 text-primary" />
        צילום או תמונה של קבלה
      </button>

      {imports.length > 0 && (
        <div className="space-y-1.5">
          {imports.map((imp) => (
            <div key={imp.id} className="flex items-center gap-2 p-2.5 rounded-xl border border-border bg-card">
              <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-4 h-4 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold truncate" dir="auto">{imp.fileName || 'ייבוא'}</p>
                <p className="text-[10px] text-muted-foreground">{imp.count} עסקאות · {new Date(imp.date).toLocaleDateString('he-IL')}</p>
              </div>
              <button
                onClick={() => undoImport(imp)}
                disabled={deletingId === imp.id}
                className="shrink-0 flex items-center gap-1 h-8 px-2.5 rounded-lg border border-destructive/30 text-destructive text-[11px] font-medium hover:bg-destructive/5 active:scale-95 transition-all disabled:opacity-50"
              >
                {deletingId === imp.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Undo2 className="w-3.5 h-3.5" />}
                מחק
              </button>
            </div>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); setOpen(v); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-primary" />
              ייבוא עסקאות
            </DialogTitle>
          </DialogHeader>

          {stage === 'extracting' && (
            <Centered>
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
              <p className="text-sm font-medium">קורא את הקובץ...</p>
              <p className="text-xs text-muted-foreground">{progress}</p>
              <p className="text-xs text-muted-foreground truncate max-w-full" dir="ltr">{fileName}</p>
            </Centered>
          )}

          {stage === 'preview' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs text-muted-foreground bg-primary/5 rounded-lg p-2">
                <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
                <span>
                  ניתן לערוך כל קטגוריה וסכום לפני הייבוא.
                  {notes.summaryDropped > 0 && ` ${notes.summaryDropped} שורות סיכום, או שורות בלי תאריך או בלי סכום בשקלים, לא נכללו.`}
                </span>
              </div>
              {notes.problems?.length > 0 && (
                <div className="flex items-start gap-2 text-xs text-destructive bg-destructive/10 rounded-lg p-2 ring-1 ring-destructive/30">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span className="whitespace-pre-line">{notes.problems.join('\n')}</span>
                </div>
              )}
              {skipCount > 0 && (
                <div className="flex items-center gap-2 text-xs text-expense bg-expense/10 rounded-lg p-2 ring-1 ring-expense/30">
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                  <span className="flex-1"><b>{skipCount}</b> כפילויות ודאיות (אסמכתא זהה או קובץ חופף) לא ייובאו. אפשר לייבא כל אחת בכל זאת.</span>
                  <button
                    onClick={() => setRows((prev) => prev.map((r) => (!r._removed && r.skip ? { ...r, skip: false } : r)))}
                    className="shrink-0 text-[11px] font-semibold px-2 py-1 rounded-md bg-card border border-border text-foreground"
                  >
                    ייבא את כל הכפילויות
                  </button>
                </div>
              )}
              {reviewCount > 0 && (
                <div className="text-xs bg-accent rounded-lg p-2 ring-1 ring-border">
                  <b>{reviewCount}</b> עסקאות מסומנות "לבדיקה": קיימת עסקה זהה, ויובאו אלא אם תמחקו אותן.
                </div>
              )}
              {suspiciousCount > 0 && (
                <div className="flex items-center gap-2 text-xs text-destructive bg-destructive/10 rounded-lg p-2 ring-1 ring-destructive/30">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span><b>{suspiciousCount}</b> עסקאות עם סכום חריג (מעל 100 אלף ₪). בדקו או מחקו.</span>
                </div>
              )}
              <ClarifyPanel rows={rows} onResolve={resolveMerchant} />
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">לייבוא: <b className="text-foreground">{active.length}</b> עסקאות</span>
                <span className="text-xs text-muted-foreground">
                  הוצאות <b className="text-expense">{money(totalExpense)} ₪</b>
                  {totalIncome !== 0 && <> · הכנסות <b className="text-income">{money(totalIncome)} ₪</b></>}
                </span>
              </div>
              <div className="space-y-2 max-h-[40vh] overflow-y-auto">
                {rows.slice(0, shown).map((r, i) => (r._removed ? null : <PreviewRow key={i} row={r} index={i} onUpdate={updateRow} />))}
                {rows.length > shown && (
                  <button onClick={() => setShown((n) => n + PAGE)} className="w-full h-9 rounded-lg border border-border text-xs font-medium hover:bg-muted/40">
                    הצג עוד (מוצגות {shown} מתוך {rows.length}, וכולן ייובאו)
                  </button>
                )}
              </div>
              <div className="flex gap-2 pt-1">
                <button onClick={confirmImport} className="flex-1 h-10 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90">
                  אשר ייבוא ({active.length})
                </button>
                <button onClick={reset} className="px-4 h-10 rounded-lg border border-border text-sm font-medium hover:bg-muted/40">ביטול</button>
              </div>
            </div>
          )}

          {stage === 'saving' && (
            <Centered>
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
              <p className="text-sm font-medium">שומר עסקאות... {progress}</p>
            </Centered>
          )}

          {stage === 'done' && (
            <Centered>
              <div className="w-14 h-14 rounded-full bg-income/10 flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8 text-income" />
              </div>
              <p className="text-sm font-semibold">הייבוא הושלם בהצלחה!</p>
              <p className="text-xs text-muted-foreground">{active.length} עסקאות נוספו לחשבון</p>
              <button onClick={() => { reset(); setOpen(false); }} className="mt-2 h-10 px-6 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90">
                סגור
              </button>
            </Centered>
          )}

          {stage === 'error' && (
            <Centered>
              <div className="w-14 h-14 rounded-full bg-destructive/10 flex items-center justify-center">
                <AlertCircle className="w-8 h-8 text-destructive" />
              </div>
              <p className="text-sm font-medium text-center px-4 whitespace-pre-line">{error}</p>
              <button onClick={reset} className="mt-2 h-10 px-6 rounded-lg border border-border text-sm font-medium hover:bg-muted/40">
                נסה שנית
              </button>
            </Centered>
          )}

          {stage === 'idle' && (
            <div className="space-y-3 py-2">
              <p className="text-sm text-muted-foreground">
                בחרו קובץ אקסל, CSV או PDF מייצוא הבנק או האשראי, או תמונה של קבלה. המערכת תסווג, תדלג על שורות סיכום ותזהה כפילויות אמיתיות בלבד.
              </p>
              <button onClick={downloadTemplate} className="w-full flex items-center justify-center gap-2 h-10 rounded-lg border border-dashed border-primary/40 text-primary text-sm font-medium hover:bg-primary/5">
                <Download className="w-4 h-4" />
                הורד תבנית לדוגמה
              </button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}