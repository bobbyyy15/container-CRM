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


// A plain, printed-report palette: black text, greys for structure, no brand colour.
type Rgb = [number, number, number]
const PDF_INK: Rgb = [17, 17, 17]
const PDF_MUTED: Rgb = [102, 102, 102]
const PDF_RULE: Rgb = [51, 51, 51]
const PDF_BORDER: Rgb = [214, 214, 214]
const PDF_HEAD_FILL: Rgb = [242, 242, 242]
const PDF_STRIPE: Rgb = [250, 250, 250]

const PDF_FONT_SIZE = 7.5
const PDF_CELL_PAD = 4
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
    const margin = 36
    const headerH = 90

    const totalRecords = sections.reduce((n, s) => n + s.rows.length, 0)
    const generated = new Date().toLocaleString(undefined, {
      year: 'numeric', month: 'short', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    })

    const drawPageFurniture = () => {
      // Masthead: company name on the left, the report title under it, details on the right.
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...PDF_MUTED)
      doc.text(exportCompany.name.toUpperCase(), margin, margin + 6)

      doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(...PDF_INK)
      doc.text(opts.title, margin, margin + 26)

      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...PDF_MUTED)
      const meta = [opts.scope, `Generated ${generated}`, `${totalRecords.toLocaleString()} record${totalRecords === 1 ? '' : 's'}`]
        .filter(Boolean) as string[]
      meta.forEach((line, i) => doc.text(line, pageW - margin - doc.getTextWidth(line), margin + 6 + i * 11))

      doc.setDrawColor(...PDF_RULE); doc.setLineWidth(0.75)
      doc.line(margin, margin + 40, pageW - margin, margin + 40)

      // Footer
      const page = doc.getNumberOfPages()
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...PDF_MUTED)
      const contact = [exportCompany.address, exportCompany.phone, exportCompany.email, exportCompany.website]
        .map(v => v.trim()).filter(Boolean).join(' · ')
      doc.text(`${exportCompany.name}${contact ? ` · ${contact}` : ' · Container CRM'}`, margin, pageH - 20)
      const pageLabel = `Page ${page}`
      doc.text(pageLabel, pageW - margin - doc.getTextWidth(pageLabel), pageH - 20)
    }

    let cursorY = headerH

    sections.forEach((section, index) => {
      const headers = Object.keys(section.rows[0]).filter(k => !isInternalKey(k))

      // Each column is at least as wide as its header's longest word and its typical value,
      // so headers never break mid-word ("Co / mp / any"). Free text past a cap wraps. If
      // the columns still don't fit the page, the table continues on further pages, with
      // the first column repeated so every row can still be identified.
      // The PDF's built-in font has no peso sign, so it is spelled out.
      const body = section.rows.map(row => headers.map(h => {
        const v = row[h]
        return v === null || v === undefined || v === '' ? '—' : String(v).replace(/₱\s?/g, 'PHP ')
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
      const usable = pageW - margin * 2
      const overflow = widths.reduce((s, w) => s + w, 0) > usable
      const columnStyles = Object.fromEntries(widths.map((w, i) => [i, { minCellWidth: w }]))

      if (section.title) {
        // Keep a heading with its table rather than stranded at a page foot.
        if (cursorY > pageH - 120) { doc.addPage(); cursorY = headerH }
        doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...PDF_INK)
        doc.text(section.title, margin, cursorY)
        cursorY += 10
      } else if (index > 0) {
        cursorY += 6
      }

      autoTable(doc, {
        startY: cursorY,
        margin: { left: margin, right: margin, top: headerH, bottom: 34 },
        head: [labels],
        body,
        theme: 'grid',
        columnStyles,
        horizontalPageBreak: overflow,
        horizontalPageBreakRepeat: overflow ? 0 : undefined,
        styles: {
          font: 'helvetica', fontSize: PDF_FONT_SIZE, cellPadding: PDF_CELL_PAD,
          lineColor: PDF_BORDER, lineWidth: 0.4,
          textColor: PDF_INK, overflow: 'linebreak', valign: 'top',
        },
        headStyles: {
          fillColor: PDF_HEAD_FILL, textColor: PDF_INK,
          fontStyle: 'bold', valign: 'bottom',
        },
        alternateRowStyles: { fillColor: PDF_STRIPE },
        // Redrawn per page so the masthead and footer repeat.
        didDrawPage: drawPageFurniture,
      })

      cursorY = (doc as any).lastAutoTable.finalY + 18
    })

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
