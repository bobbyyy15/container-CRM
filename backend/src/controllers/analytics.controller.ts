import { Request, Response } from 'express';
import { supabaseAdmin, supabaseDynamic } from '../config/supabase';

type DashboardRange = 'month' | 'quarter' | 'year' | 'all';
const RANGES: DashboardRange[] = ['month', 'quarter', 'year', 'all'];

/** How the Dashboard names the selected window and the one it is compared against. */
const RANGE_LABELS: Record<DashboardRange, { label: string; previousLabel: string }> = {
  month:   { label: 'This month',   previousLabel: 'the same days last month' },
  quarter: { label: 'This quarter', previousLabel: 'the same days last quarter' },
  year:    { label: 'This year',    previousLabel: 'the same days last year' },
  all:     { label: 'All time',     previousLabel: '' },
};

/** How many months of the configured monthly target the selected range covers. */
const TARGET_MONTHS: Record<DashboardRange, number | null> = { month: 1, quarter: 3, year: 12, all: null };

// A PIC id no row can have, so a non-admin without a PIC identity sees nothing
// instead of the unscoped table (PostgREST's eq(col, null) is not an IS NULL check).
const NO_PIC = '00000000-0000-0000-0000-000000000000';

/** YYYY-MM-DD in the server's local calendar. toISOString() would shift to UTC
 *  and can move a local midnight onto the previous day. */
const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const addMonths = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, 1);

type Window = { from: Date; to: Date }; // [from, to)

/**
 * The selected period runs from the start of the month/quarter/year up to and
 * including today. The comparison period covers the same number of days from the
 * start of the previous month/quarter/year, so a partial month is never measured
 * against a full one (Dec 1–6 vs Nov 1–6, not vs all of November).
 */
const windowsFor = (range: DashboardRange, now = new Date()): { current: Window; previous: Window } | null => {
  if (range === 'all') return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monthsBack = range === 'month' ? 1 : range === 'quarter' ? 3 : 12;
  const from = range === 'month'
    ? new Date(today.getFullYear(), today.getMonth(), 1)
    : range === 'quarter'
      ? new Date(today.getFullYear(), Math.floor(today.getMonth() / 3) * 3, 1)
      : new Date(today.getFullYear(), 0, 1);
  const to = addDays(today, 1);
  const elapsedDays = Math.round((to.getTime() - from.getTime()) / 86_400_000);
  const prevFrom = addMonths(from, -monthsBack);
  const prevTo = new Date(Math.min(addDays(prevFrom, elapsedDays).getTime(), from.getTime()));
  return { current: { from, to }, previous: { from: prevFrom, to: prevTo } };
};

const inWindow = (day: string, w: Window | null) => !w || (day >= ymd(w.from) && day < ymd(w.to));

/** % change, or null when there is nothing to compare against. */
const pctChange = (current: number, previous: number) =>
  previous > 0 ? ((current - previous) / previous) * 100 : null;

type SaleRow = {
  total_units: number;
  revenue: number | string;
  gross_profit: number | string;
  company_id: string | null;
  sale_date: string | null;
  created_at: string;
  container_categories: { name: string } | null;
  companies: { name: string } | null;
};

/** The day a sale counts on: its recorded sale date, or the day it was entered. */
const saleDay = (s: SaleRow) => String(s.sale_date ?? s.created_at).slice(0, 10);

const summarise = (sales: SaleRow[]) => {
  let total_units = 0;
  let total_revenue = 0;
  let total_gross_profit = 0;
  const companies = new Set<string>();
  for (const s of sales) {
    total_units += Number(s.total_units) || 0;
    total_revenue += Number(s.revenue) || 0;
    total_gross_profit += Number(s.gross_profit) || 0;
    if (s.company_id) companies.add(s.company_id);
  }
  return {
    total_units,
    total_revenue,
    total_gross_profit,
    active_clients: companies.size,
    profit_margin: total_revenue > 0 ? (total_gross_profit / total_revenue) * 100 : 0,
  };
};

export class AnalyticsController {

  static async getDashboardMetrics(req: Request, res: Response) {
    try {
      const isAdmin = req.auth?.profile.role === 'admin';
      const picId = req.auth?.profile.pic_id;
      const scopePic = isAdmin ? null : (picId ?? NO_PIC);
      // Typed loosely on purpose: a generic over PostgREST's builder types exceeds
      // TypeScript's instantiation depth. Results are narrowed where they are used.
      const scope = (q: any): any => (scopePic ? q.eq('pic_id', scopePic) : q);

      const requested = String(req.query.range ?? 'month') as DashboardRange;
      const range: DashboardRange = RANGES.includes(requested) ? requested : 'month';
      const windows = windowsFor(range);
      const current = windows?.current ?? null;

      // 1. Sales: one fetch of Won sales, then split by period in memory. Filtering
      //    happens on sale_date with created_at as the fallback, which PostgREST
      //    cannot express as a single range filter.
      const { data: salesData, error: salesErr } = await scope(
        supabaseAdmin
          .from('sales')
          .select('total_units, revenue, gross_profit, company_id, sale_date, created_at, container_categories(name), companies(name)')
          .eq('status', 'Won'),
      );
      if (salesErr) throw salesErr;
      const allSales = (salesData ?? []) as unknown as SaleRow[];

      const currentSales = allSales.filter(s => inWindow(saleDay(s), current));
      const metrics = summarise(currentSales);
      const previousMetrics = windows ? summarise(allSales.filter(s => inWindow(saleDay(s), windows.previous))) : null;

      // Active Clients keeps the Existing Accounts definition -- a purchase in the last
      // three months -- so this card and that screen never disagree. It is not a period
      // figure, so it has no comparison.
      const { count: activeAccounts, error: activeErr } = await scope(
        supabaseAdmin.from('customer_accounts_view').select('*', { count: 'exact', head: true }).eq('status', 'Active'),
      );
      if (activeErr) throw activeErr;
      metrics.active_clients = activeAccounts ?? 0;
      const changes = previousMetrics
        ? {
            total_units: pctChange(metrics.total_units, previousMetrics.total_units),
            total_revenue: pctChange(metrics.total_revenue, previousMetrics.total_revenue),
            total_gross_profit: pctChange(metrics.total_gross_profit, previousMetrics.total_gross_profit),
            active_clients: null,
            // Margin is already a percentage, so its change is in points, not percent.
            profit_margin: previousMetrics.total_revenue > 0 && metrics.total_revenue > 0
              ? metrics.profit_margin - previousMetrics.profit_margin
              : null,
          }
        : null;

      // 2. Charts built from the same sales. The profit chart is always the last six
      //    calendar months, in order (the old RPC aggregated them unordered).
      const today = new Date();
      const profitChartData = Array.from({ length: 6 }, (_, i) => {
        const start = addMonths(new Date(today.getFullYear(), today.getMonth(), 1), i - 5);
        const w = { from: start, to: addMonths(start, 1) };
        const monthSales = allSales.filter(s => inWindow(saleDay(s), w));
        const revenue = monthSales.reduce((n, s) => n + (Number(s.revenue) || 0), 0);
        const profit = monthSales.reduce((n, s) => n + (Number(s.gross_profit) || 0), 0);
        return { m: start.toLocaleString('en-US', { month: 'short' }), revenue, profit, cost: revenue - profit };
      });

      // Top clients by units in the selected period (ties broken by profit).
      const byCompany = new Map<string, { id: string; co: string; units: number; profit: number }>();
      for (const s of currentSales) {
        if (!s.company_id) continue;
        const row = byCompany.get(s.company_id) ?? { id: s.company_id, co: s.companies?.name || 'Unknown company', units: 0, profit: 0 };
        row.units += Number(s.total_units) || 0;
        row.profit += Number(s.gross_profit) || 0;
        byCompany.set(s.company_id, row);
      }
      const topClients = [...byCompany.values()]
        .sort((a, b) => b.units - a.units || b.profit - a.profit)
        .slice(0, 5);

      // 3. Pipeline. Stage counts are what is open right now; conversion is cohort
      //    based: of the records that entered a stage in the period, how many have
      //    moved on to the next stage. That cannot exceed 100%, unlike dividing one
      //    stage's open count by the next.
      const openCounts = await Promise.all([
        scope(supabaseAdmin.from('prospect_clients').select('id', { count: 'exact', head: true }).eq('lifecycle_status', 'active')),
        scope(supabaseAdmin.from('warm_leads').select('id', { count: 'exact', head: true }).eq('status', 'active')),
        scope(supabaseAdmin.from('inquiries').select('id', { count: 'exact', head: true }).not('status', 'in', '(Removed,Lost,Quotation Created,Converted to Sale)')),
        scope(supabaseAdmin.from('quotations').select('id', { count: 'exact', head: true }).not('status', 'in', '(Converted,Rejected)')),
      ]);
      const openError = openCounts.find(r => r.error)?.error;
      if (openError) throw openError;

      const cohort = async (table: string, childEmbed: string) => {
        const created = (q: any) => current
          ? q.gte('created_at', current.from.toISOString()).lt('created_at', current.to.toISOString())
          : q;
        const [entered, advanced] = await Promise.all([
          created(scope(supabaseDynamic.from(table).select('id', { count: 'exact', head: true }) as any)),
          created(scope(supabaseDynamic.from(table).select(`id, ${childEmbed}!inner(id)`, { count: 'exact', head: true }) as any)),
        ]);
        if (entered.error) throw entered.error;
        if (advanced.error) throw advanced.error;
        const n = entered.count ?? 0;
        return { entered: n, advanced: advanced.count ?? 0, rate: n > 0 ? ((advanced.count ?? 0) / n) * 100 : null };
      };

      const [prospectToWarm, warmToInquiry, inquiryToQuote, quoteToSale] = await Promise.all([
        cohort('prospect_clients', 'warm_leads!source_prospect_id'),
        cohort('warm_leads', 'inquiries!source_warm_lead_id'),
        cohort('inquiries', 'quotations!inquiry_id'),
        cohort('quotations', 'sales!quotation_id'),
      ]);

      // 4. Inquiry status and the PIC / loss-reason tables still come from the RPC.
      const { data: rpcCharts, error: chartError } = await supabaseAdmin.rpc('get_dashboard_charts', {
        p_pic_id: scopePic,
      });
      if (chartError) throw chartError;

      // 5. Month-to-date outreach actuals + the configured targets, so the Outreach
      //    Dashboard can show real "X of Y" progress instead of hardcoded numbers.
      //    Summed here rather than derived from PIC_DATA because that array is capped
      //    at the top 5 PICs and would undercount a larger team.
      const monthStartStr = ymd(new Date(today.getFullYear(), today.getMonth(), 1));
      const [{ data: activityRows, error: activityErr }, { data: targetsRow }] = await Promise.all([
        scope(
          supabaseAdmin
            .from('daily_activity')
            .select('emails_completed, calls_completed, texts_completed, email_replies, text_replies, calls_answered, calls_unanswered')
            .gte('entry_date', monthStartStr),
        ),
        supabaseAdmin.from('daily_targets').select('*').eq('id', true).single(),
      ]);
      if (activityErr) throw activityErr;

      const outreach = ((activityRows || []) as any[]).reduce((acc: Record<string, number>, row: any) => ({
        emails:         acc.emails         + (row.emails_completed || 0),
        calls:          acc.calls          + (row.calls_completed  || 0),
        texts:          acc.texts          + (row.texts_completed  || 0),
        email_replies:  acc.email_replies  + (row.email_replies    || 0),
        text_replies:   acc.text_replies   + (row.text_replies     || 0),
        calls_answered:   acc.calls_answered   + (row.calls_answered   || 0),
        calls_unanswered: acc.calls_unanswered + (row.calls_unanswered || 0),
      }), { emails: 0, calls: 0, texts: 0, email_replies: 0, text_replies: 0, calls_answered: 0, calls_unanswered: 0 });

      const monthlyTarget = Number((targetsRow as any)?.monthly_gross_profit_target) || 0;

      res.json({
        success: true,
        data: {
          range: {
            key: range,
            label: RANGE_LABELS[range].label,
            previousLabel: RANGE_LABELS[range].previousLabel,
            start: windows ? ymd(windows.current.from) : null,
            // The configured target is monthly, so a longer range is measured against the
            // same target multiplied out. All time has no meaningful target.
            profitTarget: TARGET_MONTHS[range] && monthlyTarget > 0 ? monthlyTarget * TARGET_MONTHS[range]! : 0,
            targetMonths: TARGET_MONTHS[range],
          },
          previous: previousMetrics,
          period: windows
            ? { from: ymd(windows.current.from), to: ymd(addDays(windows.current.to, -1)),
                previous_from: ymd(windows.previous.from), previous_to: ymd(addDays(windows.previous.to, -1)) }
            : null,
          outreach,
          targets: targetsRow || {},
          metrics,
          changes,
          funnel: {
            prospects: openCounts[0].count || 0,
            warm_leads: openCounts[1].count || 0,
            inquiries: openCounts[2].count || 0,
            quotations: openCounts[3].count || 0,
            sales: currentSales.length,
          },
          conversion: {
            prospect_to_warm_lead: prospectToWarm,
            warm_lead_to_inquiry: warmToInquiry,
            inquiry_to_quotation: inquiryToQuote,
            quotation_to_sale: quoteToSale,
          },
          charts: { ...((rpcCharts as Record<string, unknown> | null) || {}), profitChartData },
          topClients,
        },
      });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }
}
