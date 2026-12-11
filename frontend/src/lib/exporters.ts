import { api } from './api'
import { toast } from './notify'
import { getMyProfile } from './myProfile'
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


// Printed business-report palette: navy ink for structure, greys for secondary text
// and rules. No decorative colour; the document reads like a statement or a filed report.
type Rgb = [number, number, number]
const PDF_NAVY: Rgb = [11, 13, 26]
const PDF_INK: Rgb = [28, 28, 32]
const PDF_MUTED: Rgb = [96, 100, 112]
const PDF_FAINT: Rgb = [150, 154, 164]
const PDF_HAIR: Rgb = [214, 217, 223]
const PDF_STRIPE: Rgb = [246, 247, 249]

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
    const margin = 48
    const right = pageW - margin
    const contTop = 72          // where content resumes on pages after the first
    const footerSpace = 50

    const font = (style: 'normal' | 'bold', size: number, color: Rgb) => {
      doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(...color)
    }
    const textRight = (text: string, x: number, y: number) => doc.text(text, x - doc.getTextWidth(text), y)
    const rule = (y: number, weight: number, color: Rgb, x1 = margin, x2 = right) => {
      doc.setDrawColor(...color); doc.setLineWidth(weight); doc.line(x1, y, x2, y)
    }

    const totalRecords = sections.reduce((n, s) => n + s.rows.length, 0)
    const generated = new Date().toLocaleString(undefined, {
      year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit',
    })
    const me = getMyProfile()
    const preparedBy = me?.full_name?.trim() || me?.email || ''

    // ---- Document head (page 1) --------------------------------------------------------
    // Company on the left, its contact details on the right, closed by a double rule:
    // the stationery line of a printed statement.
    font('bold', 11.5, PDF_NAVY)
    doc.text(exportCompany.name, margin, 52)
    const contactLines = [
      exportCompany.address,
      [exportCompany.phone, exportCompany.email].map(v => v.trim()).filter(Boolean).join('  ·  '),
      exportCompany.website,
    ].map(v => v.trim()).filter(Boolean)
    font('normal', 7.5, PDF_MUTED)
    contactLines.forEach((line, i) => textRight(line, right, 44 + i * 10))
    const headRule = Math.max(64, 44 + contactLines.length * 10 + 4)
    rule(headRule, 1.1, PDF_NAVY)
    rule(headRule + 2.6, 0.4, PDF_NAVY)

    font('bold', 19, PDF_NAVY)
    doc.text(opts.title, margin, headRule + 40)

    // Particulars: a label column and a value column, like the head of a formal report.
    const particulars: [string, string][] = [
      ...(opts.scope ? [['Period', opts.scope] as [string, string]] : []),
      ...(preparedBy ? [['Prepared by', preparedBy] as [string, string]] : []),
      ['Generated', generated],
      ...(sections.length === 1 ? [['Records', totalRecords.toLocaleString()] as [string, string]] : []),
    ]
    let y = headRule + 62
    particulars.forEach(([label, value]) => {
      font('normal', 8.5, PDF_MUTED); doc.text(label, margin, y)
      font('normal', 8.5, PDF_INK); doc.text(value, margin + 78, y)
      y += 13
    })
    rule(y - 2, 0.5, PDF_HAIR)

    let cursorY = y + 24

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
      // A short label/value list ("Gross profit ..... $12,400") is set as a statement with
      // dotted leaders; its column headings add nothing over the section title.
      const statement = headers.length === 2 && !overflow && body.length <= 16 &&
        body.every(r => r[0].length <= 60 && r[1].length <= 40)
      const longList = body.length > 8 && headers.length > 3
      const leaderEnds: number[] = []

      if (section.title) {
        // Keep a heading with its table rather than stranded at a page foot.
        if (cursorY > pageH - footerSpace - 90) { doc.addPage(); cursorY = contTop + 10 }
        font('bold', 10.5, PDF_NAVY); doc.text(section.title, margin, cursorY)
        cursorY += statement ? 8 : 9
      } else if (index > 0) {
        cursorY += 8
      }

      autoTable(doc, {
        startY: cursorY,
        margin: { left: margin, right: margin, top: contTop, bottom: footerSpace },
        tableWidth: statement ? Math.min(340, usable) : 'auto',
        head: statement ? undefined : [labels],
        body,
        theme: 'plain',
        showHead: statement ? 'never' : 'everyPage',
        columnStyles: statement
          ? { 0: { cellWidth: 'auto' }, 1: { halign: 'right', cellWidth: 'wrap' } }
          : Object.fromEntries(widths.map((w, i) => [i, { minCellWidth: w, halign: numeric[i] ? 'right' : 'left' }])),
        horizontalPageBreak: overflow,
        horizontalPageBreakRepeat: overflow ? 0 : undefined,
        styles: {
          font: 'helvetica', fontSize: statement ? 8.5 : PDF_FONT_SIZE, textColor: PDF_INK,
          cellPadding: statement ? { top: 3.5, bottom: 3.5, left: 0, right: 0 } : PDF_CELL_PAD,
          overflow: 'linebreak', valign: 'middle',
        },
        headStyles: { textColor: PDF_INK, fontStyle: 'bold', valign: 'bottom', fontSize: PDF_FONT_SIZE },
        alternateRowStyles: longList ? { fillColor: PDF_STRIPE } : {},
        didParseCell: (data: any) => {
          if (data.section === 'head' && numeric[data.column.index]) data.cell.styles.halign = 'right'
          if (data.section === 'body' && data.cell.raw === PDF_EMPTY) data.cell.styles.textColor = PDF_FAINT
          if (statement && data.column.index === 0) data.cell.styles.textColor = PDF_MUTED
        },
        didDrawCell: (data: any) => {
          const { cell, section: part, row, column } = data
          if (statement) {
            if (part !== 'body') return
            const baseline = cell.y + cell.height / 2 + 2
            if (column.index === 0) {
              leaderEnds[row.index] = cell.x + textW(String(cell.raw)) * (8.5 / PDF_FONT_SIZE) + 5
            } else {
              const valueStart = cell.x + cell.width - doc.getTextWidth(String(cell.raw)) - 5
              const from = leaderEnds[row.index] ?? cell.x
              doc.setDrawColor(...PDF_FAINT); doc.setLineWidth(0.6)
              doc.setLineDashPattern([0.6, 2.4], 0)
              if (valueStart > from) doc.line(from, baseline, valueStart, baseline)
              doc.setLineDashPattern([], 0)
            }
            return
          }
          // Statement-style rules: a strong line over the column headings, a hairline
          // under them and between rows.
          if (part === 'head') {
            rule(cell.y, 0.9, PDF_NAVY, cell.x, cell.x + cell.width)
            rule(cell.y + cell.height, 0.5, PDF_NAVY, cell.x, cell.x + cell.width)
          } else if (!longList) {
            rule(cell.y + cell.height, 0.4, PDF_HAIR, cell.x, cell.x + cell.width)
          }
        },
      })

      const table = (doc as any).lastAutoTable
      // Close the table with a strong rule, as a printed statement does.
      if (!statement) rule(table.finalY, 0.9, PDF_NAVY)
      cursorY = table.finalY + 28
    })

    // ---- Running head (pages 2+) and folio (all pages), drawn once per page -----------
    const pages = doc.getNumberOfPages()
    for (let page = 1; page <= pages; page++) {
      doc.setPage(page)
      if (page > 1) {
        font('bold', 8.5, PDF_NAVY); doc.text(exportCompany.name, margin, 40)
        font('normal', 8, PDF_MUTED); textRight(opts.title, right, 40)
        rule(48, 0.5, PDF_NAVY)
      }
      rule(pageH - 36, 0.4, PDF_HAIR)
      font('normal', 7, PDF_MUTED)
      doc.text(`${exportCompany.name}  ·  Confidential, for internal use`, margin, pageH - 24)
      textRight(`Page ${page} of ${pages}`, right, pageH - 24)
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
