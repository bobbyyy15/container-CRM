import { api } from './api'
import { toast } from './notify'
import type { DensityOption, PdfSection } from '../app/types'

export const exportToExcel = async (data: any[], filename: string) => {
  if (!data || !data.length) return toast('There is nothing to export.', 'error')
  try {
    const XLSX = await import('xlsx')
    const ws = XLSX.utils.json_to_sheet(data)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Export')
    XLSX.writeFile(wb, `${filename}.xlsx`)
  } catch {
    toast('Could not build the Excel file.', 'error')
  }
}

export const exportToGoogleSheet = async (data: any[], filename: string) => {
  if (!data || !data.length) return toast('There is nothing to export.', 'error')
  toast('Creating your Google Sheet…', 'info')
  try {
    const res = await api.post('/export/google-sheet', { title: filename, rows: data })
    const url = res.data.data?.url
    if (url) {
      window.open(url, '_blank', 'noopener')
      toast(`Sheet created with ${res.data.data.rowCount} rows.`, 'success')
    }
  } catch (e: any) {
    toast(e.response?.data?.error?.message ?? 'Google Sheets export failed.', 'error')
  }
}


const DEFAULT_COMPANY_NAME = 'WaveContainers'

// Company details printed on PDF exports, from System settings (set by useAppSettings).
let exportCompany = { name: DEFAULT_COMPANY_NAME, address: '', phone: '', email: '', website: '' }
export const setExportCompany = (company: typeof exportCompany) => {
  exportCompany = { ...company, name: company.name.trim() || DEFAULT_COMPANY_NAME }
}


// Corporate report palette, from the brand guidelines: Yard Navy for structure,
// Container Blue as the single accent, greys for secondary text and hairlines.
type Rgb = [number, number, number]
const PDF_NAVY: Rgb = [11, 13, 26]
const PDF_BLUE: Rgb = [49, 94, 246]
const PDF_INK: Rgb = [24, 24, 27]
const PDF_MUTED: Rgb = [100, 106, 120]
const PDF_FAINT: Rgb = [160, 165, 176]
const PDF_RULE: Rgb = [222, 225, 231]
const PDF_STRIPE: Rgb = [247, 248, 251]

const PDF_FONT_SIZE = 7.5
const PDF_CELL_PAD = 4.5
// A column never gets narrower than its header's longest word, nor than this.
const PDF_MIN_COL = 34
// Long free text (addresses, emails) wraps instead of setting a column's width.
const PDF_MAX_NATURAL_COL = 150

export const PDF_LABELS: Record<string, string> = {
  co: 'Company', ref: 'Reference', pic: 'PIC', qty: 'Qty',
  buyPU: 'Tracking Buy', sellPU: 'Tracking Sell',
  totalBuy: 'Total Buy', totalSell: 'Total Sell',
  emailAddr: 'Email', neededBy: 'Needed By', prevStatus: 'Previous Status',
  currStatus: 'Current Status', altSize: 'Alt. Size', altCondition: 'Alt. Condition',
  altQuantity: 'Alt. Quantity', altAskingPrice: 'Alt. Asking Price', altNotes: 'Alt. Notes',
  rejectionReason: 'Rejection Reason', contactMissing: 'Contact Missing',
}

export const humanizeKey = (key: string) => PDF_LABELS[key] ?? key
  .replace(/[-_]/g, ' ')
  .replace(/([a-z\d])([A-Z])/g, '$1 $2')
  .replace(/\b\w/g, c => c.toUpperCase())


export const isInternalKey = (key: string) => key === 'id' || /Id$/.test(key)

const PDF_EMPTY = '—'
// Amounts, counts and percentages ("$1,250", "PHP 64,055", "12.5%", "3 (25%)") read best right-aligned.
const PDF_NUMERIC = /^[-+]?(\$|PHP\s?|USD\s?)?[\d,]+(\.\d+)?\s?%?(\s*\([^)]*\))?$/

export const downloadPdfDocument = async (opts: {
  title: string; scope?: string; filename: string; sections: PdfSection[];
}) => {
  const sections = opts.sections.filter(s => s.rows.length > 0)
  if (!sections.length) return toast('There is nothing to export.', 'error')

  try {
    const [{ jsPDF }, autoTableMod] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ])
    // The plugin ships both a default and a named export; which one survives
    // bundling varies, so accept either and fail loudly rather than calling
    // undefined further down where the stack would be meaningless.
    const autoTable = (autoTableMod as any).default ?? (autoTableMod as any).autoTable
    if (typeof autoTable !== 'function') {
      throw new Error('the autoTable plugin did not load')
    }

    const widest = Math.max(...sections.map(s => Object.keys(s.rows[0]).filter(k => !isInternalKey(k)).length))
    // Wide tables are unreadable squeezed into portrait width.
    const doc = new jsPDF({ orientation: widest > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' })

    const pageW = doc.internal.pageSize.getWidth()
    const pageH = doc.internal.pageSize.getHeight()
    const margin = 40
    const right = pageW - margin
    const contTop = 70          // where content starts on pages after the first
    const footerSpace = 46

    const totalRecords = sections.reduce((n, s) => n + s.rows.length, 0)
    const generated = new Date().toLocaleString(undefined, {
      year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit',
    })
    const font = (style: 'normal' | 'bold', size: number, color: Rgb) => {
      doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(...color)
    }
    const textRight = (text: string, y: number) => doc.text(text, right - doc.getTextWidth(text), y)
    // Small tracked capitals for labels. Real character spacing, so the text still copies
    // and searches as words.
    const LABEL_TRACK = 1.1
    const label = (text: string, x: number, y: number) => {
      doc.text(text.toUpperCase(), x, y, { charSpace: LABEL_TRACK })
      return doc.getTextWidth(text.toUpperCase()) + LABEL_TRACK * (text.length - 1)
    }

    // ---- Page 1: letterhead, title and document details --------------------------------
    font('bold', 12, PDF_NAVY)
    doc.text(exportCompany.name, margin, 46)
    font('normal', 7.5, PDF_MUTED)
    const contactLines = [exportCompany.address, [exportCompany.phone, exportCompany.email].map(v => v.trim()).filter(Boolean).join('   ·   '), exportCompany.website]
      .map(v => v.trim()).filter(Boolean)
    if (contactLines.length) contactLines.forEach((line, i) => textRight(line, 38 + i * 10))
    else textRight('Container CRM', 46)
    const letterRule = Math.max(58, 38 + contactLines.length * 10 + 2)
    doc.setDrawColor(...PDF_BLUE); doc.setLineWidth(1.6)
    doc.line(margin, letterRule, right, letterRule)

    font('bold', 7, PDF_BLUE)
    label('Report', margin, letterRule + 26)
    font('bold', 20, PDF_NAVY)
    doc.text(opts.title, margin, letterRule + 48)

    const facts: [string, string][] = [
      ...(opts.scope ? [['Period', opts.scope] as [string, string]] : []),
      ['Generated', generated],
      ['Records', totalRecords.toLocaleString()],
    ]
    const factsTop = letterRule + 64
    doc.setDrawColor(...PDF_RULE); doc.setLineWidth(0.6)
    doc.line(margin, factsTop, right, factsTop)
    doc.line(margin, factsTop + 34, right, factsTop + 34)
    const factW = Math.min(190, (right - margin) / facts.length)
    facts.forEach(([name, value], i) => {
      const x = margin + i * factW
      font('bold', 6.5, PDF_MUTED); label(name, x, factsTop + 13)
      font('normal', 9, PDF_INK); doc.text(value, x, factsTop + 26)
    })

    let cursorY = factsTop + 60

    // ---- Sections ----------------------------------------------------------------------
    sections.forEach((section, index) => {
      const headers = Object.keys(section.rows[0]).filter(k => !isInternalKey(k))

      // Each column is at least as wide as its header's longest word and its typical value,
      // so headers never break mid-word ("Co / mp / any"). Free text past a cap wraps. If
      // the columns still don't fit the page, the table continues on further pages, with
      // the first column repeated so every row can still be identified.
      // The PDF's built-in font has no peso sign, so it is spelled out.
      const body = section.rows.map(row => headers.map(h => {
        const v = row[h]
        return v === null || v === undefined || v === '' ? PDF_EMPTY : String(v).replace(/₱\s?/g, 'PHP ')
      }))
      const labels = headers.map(humanizeKey)
      const textW = (text: string, bold = false) => {
        doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(PDF_FONT_SIZE)
        return doc.getTextWidth(text)
      }
      const sample = body.slice(0, 200)
      const widths = labels.map((label, c) => {
        const headWord = Math.max(...label.split(/\s+/).map(w => textW(w, true)))
        const values = sample.map(r => textW(r[c])).sort((a, b) => a - b)
        const typical = values.length ? values[Math.floor(values.length * 0.9)] : 0
        return Math.max(PDF_MIN_COL, headWord, Math.min(typical, PDF_MAX_NATURAL_COL)) + PDF_CELL_PAD * 2
      })
      const usable = right - margin
      const overflow = widths.reduce((s, w) => s + w, 0) > usable
      const numeric = headers.map((_, c) => {
        const values = body.map(r => r[c]).filter(v => v !== PDF_EMPTY)
        return values.length > 0 && values.every(v => PDF_NUMERIC.test(v.trim()))
      })
      const columnStyles = Object.fromEntries(widths.map((w, i) => [i, { minCellWidth: w, halign: numeric[i] ? 'right' : 'left' }]))
      // A short label/value table reads better compact than stretched across the page.
      const compact = headers.length <= 2 && !overflow && body.every(r => r.every(v => v.length <= 60))

      if (section.title) {
        // Keep a heading with its table rather than stranded at a page foot.
        if (cursorY > pageH - footerSpace - 90) { doc.addPage(); cursorY = contTop + 6 }
        const number = String(index + 1).padStart(2, '0')
        font('bold', 10.5, PDF_BLUE); doc.text(number, margin, cursorY)
        font('bold', 10.5, PDF_NAVY); doc.text(section.title, margin + 20, cursorY)
        cursorY += 10
      } else if (index > 0) {
        cursorY += 8
      }

      autoTable(doc, {
        startY: cursorY,
        margin: { left: margin, right: margin, top: contTop, bottom: footerSpace },
        tableWidth: compact ? Math.min(380, usable) : 'auto',
        head: [labels],
        body,
        theme: 'plain',
        showHead: 'everyPage',
        columnStyles,
        horizontalPageBreak: overflow,
        horizontalPageBreakRepeat: overflow ? 0 : undefined,
        styles: {
          font: 'helvetica', fontSize: PDF_FONT_SIZE, cellPadding: PDF_CELL_PAD,
          textColor: PDF_INK, overflow: 'linebreak', valign: 'middle', lineColor: PDF_RULE,
        },
        headStyles: {
          fillColor: PDF_NAVY, textColor: [255, 255, 255], fontStyle: 'bold',
          fontSize: 7, valign: 'middle', cellPadding: { top: 6, bottom: 6, left: PDF_CELL_PAD, right: PDF_CELL_PAD },
        },
        alternateRowStyles: { fillColor: PDF_STRIPE },
        didParseCell: (data: any) => {
          if (data.section === 'head') {
            if (numeric[data.column.index]) data.cell.styles.halign = 'right'
            return
          }
          // Hairline under each row rather than a full grid.
          data.cell.styles.lineWidth = { bottom: 0.5, top: 0, left: 0, right: 0 }
          if (data.cell.raw === PDF_EMPTY) data.cell.styles.textColor = PDF_FAINT
        },
      })

      cursorY = (doc as any).lastAutoTable.finalY + 26
    })

    // ---- Running header (pages 2+) and footer (all pages), drawn once per page ---------
    const pages = doc.getNumberOfPages()
    for (let page = 1; page <= pages; page++) {
      doc.setPage(page)
      if (page > 1) {
        font('bold', 8.5, PDF_NAVY); doc.text(exportCompany.name, margin, 38)
        font('normal', 8, PDF_MUTED); textRight(opts.title, 38)
        doc.setDrawColor(...PDF_BLUE); doc.setLineWidth(0.8)
        doc.line(margin, 48, right, 48)
      }
      doc.setDrawColor(...PDF_RULE); doc.setLineWidth(0.6)
      doc.line(margin, pageH - 34, right, pageH - 34)
      font('bold', 6.5, PDF_MUTED); const confW = label('Confidential', margin, pageH - 21)
      font('normal', 7, PDF_FAINT); doc.text(`·  Internal use only  ·  ${exportCompany.name}`, margin + confW + 6, pageH - 21)
      font('normal', 7, PDF_MUTED); textRight(`Page ${page} of ${pages}`, pageH - 21)
    }

    doc.save(`${opts.filename}.pdf`)
  } catch (err: any) {
    // Swallowing the cause here made a real failure undiagnosable -- surface it
    // in the toast and keep the full stack in the console.
    console.error('[PDF export] failed:', err)
    toast(`Could not build the PDF: ${err?.message ?? 'unknown error'}`, 'error')
  }
}

/** One column of an export: the header a person reads, and how to read it off a row. */
export type ExportColumn<T> = [label: string, value: (row: T) => unknown]

/**
 * Shapes rows for export as the screen shows them: its columns, in its order, under its
 * headers -- not the raw records with internal ids, timestamps and status codes.
 * Returns a function so a long list is only shaped when an export is picked.
 */
export const exportColumns = <T,>(rows: T[], columns: ExportColumn<T>[]) => () =>
  rows.map(row => Object.fromEntries(columns.map(([label, value]) => {
    const v = value(row)
    return [label, v === null || v === undefined || v === '-' ? '' : v]
  })))

export const titleCase = (s: string) => s.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase())


export const DENSITY_KEY = 'sheetDensity'

export const readDensity = (): DensityOption => {
  try {
    const stored = localStorage.getItem(DENSITY_KEY)
    return stored === 'Compact' || stored === 'Comfortable' || stored === 'Standard'
      ? stored
      : 'Standard'
  } catch {
    return 'Standard'
  }
}

export const writeDensity = (value: DensityOption) => {
  try { localStorage.setItem(DENSITY_KEY, value) } catch { /* preference is best-effort */ }
}

export const exportToPDF = (data: any[], filename: string) => {
  if (!data || !data.length) return toast('There is nothing to export.', 'error')
  void downloadPdfDocument({
    title: titleCase(filename),
    scope: 'Container CRM',
    filename,
    sections: [{ rows: data }],
  })
}

export const exportToCSV = (data: any[], filename: string) => {
  if (!data || !data.length) return;
  const headers = Object.keys(data[0]);
  const csvRows = [];
  csvRows.push(headers.join(','));
  for (const row of data) {
    const values = headers.map(header => {
      const val = row[header];
      const escaped = ('' + (val || '')).replace(/"/g, '""');
      return `"${escaped}"`;
    });
    csvRows.push(values.join(','));
  }
  const blob = new Blob([csvRows.join('\n')], { type: 'text/csv' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.setAttribute('hidden', '');
  a.setAttribute('href', url);
  a.setAttribute('download', `${filename}.csv`);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
};
